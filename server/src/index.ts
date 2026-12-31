import { DurableObject } from "cloudflare:workers";
import { validateQuestion } from "../../shared/validate";
import type { Question } from "../../shared/types";
import { GameRoom } from "./room";

export { GameRoom };

export interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  LIMITER: DurableObjectNamespace<CreateLimiter>;
  /** Where the question bank is served, e.g. https://your-app.vercel.app/api/bank */
  BANK_URL: string;
  BANK_KEY: string;
  /** Optional. Comma-separated sites allowed to use this server. "*." matches subdomains. */
  ALLOWED_ORIGINS?: string;
  /** Optional. When set, creating a game needs this passcode. */
  HOST_PASSCODE?: string;
}

/** Stops one connection from creating endless games on your free allowance. */
export class CreateLimiter extends DurableObject<Env> {
  private hits: number[] = [];
  async allow(max: number, windowMs: number): Promise<boolean> {
    const now = Date.now();
    this.hits = this.hits.filter((t) => now - t < windowMs);
    if (this.hits.length >= max) return false;
    this.hits.push(now);
    return true;
  }
}

let bankCache: { at: number; bank: Question[] } | null = null;

async function loadBank(env: Env): Promise<Question[]> {
  if (bankCache && Date.now() - bankCache.at < 60_000) return bankCache.bank;
  const res = await fetch(env.BANK_URL, { headers: { "x-bank-key": env.BANK_KEY } });
  if (!res.ok) throw new Error(`The question bank answered ${res.status}`);
  const bank = ((await res.json()) as Question[]).filter((q) => validateQuestion(q) === null);
  if (bank.length < 50) throw new Error("The question bank is nearly empty");
  bankCache = { at: Date.now(), bank };
  return bank;
}

function originAllowed(origin: string | null, env: Env): boolean {
  if (!env.ALLOWED_ORIGINS) return true;
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  return env.ALLOWED_ORIGINS.split(",").map((o) => o.trim().replace(/^https?:\/\//, "")).some((o) =>
    o.startsWith("*.") ? host.endsWith(o.slice(1)) : host === o);
}

function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % Math.max(b.length, 1));
  return diff === 0;
}

const randomPin = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get("origin");
    const ok = originAllowed(origin, env);
    const cors: Record<string, string> = {
      "access-control-allow-origin": ok ? (origin ?? "*") : "null",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type",
      vary: "origin",
    };
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...cors, "cache-control": "no-store" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (url.pathname === "/" || url.pathname === "/health") return json({ ok: true, service: "big-brain-owambe-server" });
    if (!ok) return json({ error: "This site is not allowed to use this game server." }, 403);

    if (url.pathname === "/rooms" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { passcode?: unknown; avoid?: unknown };
      if (env.HOST_PASSCODE && !sameText(String(body.passcode ?? ""), env.HOST_PASSCODE)) return json({ error: "passcode", message: "That host passcode isn't right." }, 401);
      const ip = req.headers.get("cf-connecting-ip") ?? "local";
      if (!(await env.LIMITER.get(env.LIMITER.idFromName(ip)).allow(30, 3_600_000))) return json({ error: "busy", message: "Too many games created. Try again in an hour." }, 429);
      const avoid = Array.isArray(body.avoid) ? body.avoid.filter((x): x is string => typeof x === "string").slice(0, 1000) : [];
      let bank: Question[];
      try {
        bank = await loadBank(env);
      } catch (e) {
        console.error("bank", e);
        return json({ error: "bank", message: "The questions couldn't be loaded. Try again in a moment." }, 502);
      }
      for (let i = 0; i < 8; i++) {
        const pin = randomPin();
        const hostKey = await env.ROOMS.get(env.ROOMS.idFromName(pin)).create(pin, bank, avoid);
        if (hostKey) return json({ pin, hostKey });
      }
      return json({ error: "busy", message: "Couldn't find a free PIN. Try again." }, 503);
    }

    const match = url.pathname.match(/^\/(rooms|ws)\/(\d{6})$/);
    if (match) {
      const room = env.ROOMS.get(env.ROOMS.idFromName(match[2]));
      if (match[1] === "rooms") return json(await room.info());
      if (req.headers.get("upgrade") !== "websocket") return json({ error: "Expected a WebSocket" }, 426);
      return room.fetch(req);
    }
    return json({ error: "Not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
