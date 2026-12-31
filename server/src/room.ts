import { DurableObject } from "cloudflare:workers";
import { Game, type GameState } from "../../shared/engine";
import type { ClientMessage, Player, Question, ServerMessage } from "../../shared/types";
import type { Env } from "./index";

/** What we remember about each connection. It survives the room being put to sleep. */
interface Socket {
  role: "new" | "tv" | "host" | "player";
  id: string | null;
}

/** A room is deleted this long after the last activity. */
const KEEP_MS = 24 * 3_600_000;
const MAX_MESSAGE = 400_000;

const secret = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * One GameRoom exists per game PIN. It owns the clock, checks every answer, keeps the scores
 * and saves everything, so a restart or a dropped connection never loses the game.
 */
export class GameRoom extends DurableObject<Env> {
  private game: Game | null = null;
  private hostKey = "";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSeen = 0;
  private alarmAt = 0;
  /** Messages per connection in the current second. */
  private rate = new WeakMap<WebSocket, { at: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.sql("CREATE TABLE IF NOT EXISTS docs (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
      this.load();
    });
  }

  private sql = (query: string, ...args: (string | number)[]) => this.ctx.storage.sql.exec(query, ...args);
  private put = (k: string, v: unknown) => this.sql("INSERT INTO docs (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v));

  private load() {
    const docs = new Map([...this.sql("SELECT k, v FROM docs")].map((r) => [r.k as string, r.v as string]));
    const state = docs.get("state");
    if (!state) return;
    const players = [...docs].filter(([k]) => k.startsWith("p:")).map(([, v]) => JSON.parse(v) as Player);
    const online = new Set(this.ctx.getWebSockets().map((ws) => this.info_(ws).id));
    for (const p of players) p.connected = p.bot != null || online.has(p.id);
    this.hostKey = JSON.parse(docs.get("hostKey") ?? '""');
    this.lastSeen = Date.now();
    this.game = new Game(JSON.parse(state) as GameState, new Map(players.map((p) => [p.id, p])), JSON.parse(docs.get("bank") ?? "[]") as Question[]);
    this.schedule();
  }

  // ───────────────────────── called by the Worker ─────────────────────────

  /** Returns the host key, or null when this PIN is already in use. */
  async create(pin: string, bank: Question[], avoid: string[]): Promise<string | null> {
    if (this.game) return null;
    const now = Date.now();
    this.hostKey = secret();
    this.game = Game.create(pin, bank, now, avoid);
    this.lastSeen = now;
    this.put("bank", bank);
    this.put("hostKey", this.hostKey);
    this.commit();
    return this.hostKey;
  }

  async info() {
    const g = this.game;
    return g ? { exists: true, phase: g.s.phase, locked: g.s.locked, players: g.players.size } : { exists: false };
  }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.remember(server, { role: "new", id: null });
    if (!this.game) {
      this.send(server, { t: "error", code: "missing", message: "There is no game with that PIN." });
      server.close(4004, "missing");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ───────────────────────── connections ─────────────────────────

  private info_ = (ws: WebSocket): Socket => (ws.deserializeAttachment() as Socket | null) ?? { role: "new", id: null };
  private remember = (ws: WebSocket, s: Socket) => ws.serializeAttachment(s);

  private send(ws: WebSocket, m: ServerMessage) {
    try {
      ws.send(JSON.stringify(m));
    } catch {
      // The connection is closing; webSocketClose tidies up.
    }
  }

  private tooFast(ws: WebSocket): boolean {
    const now = Date.now();
    const r = this.rate.get(ws);
    if (!r || now - r.at > 1000) {
      this.rate.set(ws, { at: now, n: 1 });
      return false;
    }
    return ++r.n > 12;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const g = this.game;
    if (!g || typeof raw !== "string" || raw.length > MAX_MESSAGE || this.tooFast(ws)) return;
    let m: ClientMessage;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const now = Date.now();
    this.lastSeen = now;
    const me = this.info_(ws);
    try {
      this.handle(ws, me, m, g, now);
    } catch (e) {
      this.send(ws, { t: "error", code: "failed", message: e instanceof Error ? e.message : "That didn't work." });
    }
    this.commit();
  }

  private handle(ws: WebSocket, me: Socket, m: ClientMessage, g: Game, now: number) {
    switch (m.t) {
      case "hello": {
        if (m.role === "host") {
          if (typeof m.key !== "string" || m.key !== this.hostKey) return this.send(ws, { t: "error", code: "key", message: "This host link isn't valid for this game." });
          this.remember(ws, { role: "host", id: null });
        } else if (m.role === "tv") {
          this.remember(ws, { role: "tv", id: null });
        } else {
          const p = typeof m.token === "string" ? [...g.players.values()].find((x) => x.bot == null && x.token === m.token) : undefined;
          if (!p) {
            if (m.token && g.s.banned.includes(m.token)) return this.send(ws, { t: "kicked" });
            this.remember(ws, { role: "player", id: null });
            return this.send(ws, { t: "needJoin", phase: g.s.phase, locked: g.s.locked, groupMode: g.s.settings.groupMode, groups: g.groups() });
          }
          this.remember(ws, { role: "player", id: p.id });
          g.setConnected(p.id, true, now);
          this.send(ws, { t: "welcome", token: p.token, id: p.id });
        }
        return this.sendView(ws, now);
      }
      case "join": {
        if (me.role !== "player" || me.id) return;
        const r = g.addPlayer({ name: m.name, avatar: m.avatar, group: m.group, id: secret().slice(0, 12), token: secret() }, now);
        if (!r.ok) return this.send(ws, { t: "error", code: r.code, message: r.message });
        this.remember(ws, { role: "player", id: r.player.id });
        this.send(ws, { t: "welcome", token: r.player.token, id: r.player.id });
        return this.sendView(ws, now);
      }
      case "host": {
        if (me.role !== "host") return;
        if (m.cmd?.c === "close") return void this.destroy();
        const problem = g.host(m.cmd, now);
        if (problem) this.send(ws, { t: "error", code: "host", message: problem });
        return;
      }
    }
    if (me.role !== "player" || !me.id) return;
    if (m.t === "answer") {
      const problem = g.answer(me.id, m.q, m.c, now);
      if (problem) this.sendView(ws, now);
    } else if (m.t === "vote") g.vote(me.id, m.c);
    else if (m.t === "power") g.power(me.id, m.p);
    else if (m.t === "shout") g.shout(me.id, m.s);
    else if (m.t === "var") g.callVar(me.id);
    else if (m.t === "avatar") g.setAvatar(me.id, m.avatar);
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.dropped(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      // Already closed.
    }
  }
  async webSocketError(ws: WebSocket) {
    this.dropped(ws);
  }

  private dropped(ws: WebSocket) {
    const { id } = this.info_(ws);
    if (!this.game || !id) return;
    const still = this.ctx.getWebSockets().some((w) => w !== ws && w.readyState === WebSocket.OPEN && this.info_(w).id === id);
    if (still) return;
    this.game.setConnected(id, false, Date.now());
    this.commit();
  }

  // ───────────────────────── telling people and saving ─────────────────────────

  private sendView(ws: WebSocket, now: number) {
    const { role, id } = this.info_(ws);
    if (role === "new") return;
    const v = this.game!.view(role, id, now);
    if (v) this.send(ws, { t: "view", v });
  }

  /** Saves what changed, tells whoever needs to know, and sets the next timer. */
  private commit() {
    const g = this.game;
    if (!g) return;
    const fx = g.takeEffects();
    const now = Date.now();
    for (const id of fx.removed) this.sql("DELETE FROM docs WHERE k = ?", `p:${id}`);
    for (const id of fx.dirty) {
      const p = g.players.get(id);
      if (p) this.put(`p:${id}`, p);
    }
    if (fx.core) this.put("state", g.s);

    const sockets = this.ctx.getWebSockets();
    const list = !fx.all && fx.lobby ? g.publicPlayers() : null;
    for (const ws of sockets) {
      const { role, id } = this.info_(ws);
      if (role === "new") continue;
      if (id && fx.removed.has(id)) {
        this.send(ws, { t: "kicked" });
        ws.close(4003, "removed");
        continue;
      }
      if (fx.all || (id && fx.players.has(id))) this.sendView(ws, now);
      else if (role !== "player") {
        // While a question runs, big screens only need the number of answers.
        if (list && g.s.phase === "vote") this.sendView(ws, now);
        else if (list && (fx.count && g.s.phase === "reveal")) this.sendView(ws, now);
        else if (list) this.send(ws, { t: "players", players: list, playerCount: list.length, now });
        if (fx.count) this.send(ws, { t: "count", ...g.counts(), now });
      }
      if (role === "tv") for (const s of fx.shouts.slice(0, 20)) this.send(ws, { t: "shout", ...s });
    }
    this.schedule();
  }

  private schedule() {
    const g = this.game;
    if (!g) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const wake = g.nextWake();
    if (wake != null) this.timer = setTimeout(() => this.wake(), Math.max(wake - Date.now(), 0));
    // The alarm is the safety net: it fires even if the room was restarted in between.
    const next = g.nextDeadline() ?? this.lastSeen + KEEP_MS;
    if (Math.abs(next - this.alarmAt) > 250 && !(g.nextDeadline() == null && this.alarmAt > Date.now() + KEEP_MS - 3_600_000)) {
      this.alarmAt = next;
      void this.ctx.storage.setAlarm(next);
    }
  }

  private wake() {
    if (!this.game) return;
    this.game.tick(Date.now());
    this.commit();
  }

  async alarm() {
    this.alarmAt = 0;
    if (!this.game) return;
    if (this.game.nextDeadline() == null && Date.now() - this.lastSeen >= KEEP_MS - 60_000) return this.destroy();
    this.wake();
  }

  private async destroy() {
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: "closed" });
      ws.close(4001, "closed");
    }
    if (this.timer) clearTimeout(this.timer);
    this.game = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.sql("CREATE TABLE IF NOT EXISTS docs (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  }
}
