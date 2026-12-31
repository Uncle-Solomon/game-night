import { CATEGORIES } from "./categories";
import { cleanName, FUNNY_NAMES } from "./names";
import { ROUND_POINTS, scoreAnswer } from "./scoring";
import { computeAwards } from "./awards";
import { validateQuestion } from "./validate";
import type {
  BaseView, Group, HostCommand, HostView, LastResult, Phase, Player, PlayView, PublicPlayer, PublicQuestion,
  Question, ResultRow, Round, Segment, Settings, TvView, View,
} from "./types";

export const AVATAR_COUNT = 16;
export const MAX_PLAYERS = 200;
const COUNTRIES = ["Nigeria", "Ghana"];
/** Answers already on their way when time runs out still count, scored as last-moment answers. */
const LATE_GRACE_MS = 300;

/** How long each screen stays up when nobody touches anything. */
const DURATION = {
  roundIntro: 6000, vote: 12000, category: 5000, mystery: 7000, reveal: 9000, lightningReveal: 3500,
  leaderboard: 8000, roundEnd: 12000, podium: 20000, awards: 30000,
};

export const DEFAULT_SETTINGS: Settings = {
  categories: CATEGORIES.map((c) => c.id),
  questionsPerRound: 12,
  questionsPerCategory: 3,
  timerScale: 1,
  difficulty: "standard",
  powerups: { fifty: true, double: true, second: false },
  audienceVote: true,
  mystery: true,
  lightning: true,
  comeback: true,
  groupMode: "countries",
  teamNames: ["Team One", "Team Two"],
  autoAdvance: false,
  leaderboards: true,
};

/** Everything about a game that is not a player. Saved as one JSON document. */
export interface GameState {
  pin: string;
  createdAt: number;
  phase: Phase;
  since: number;
  deadline: number | null;
  paused: boolean;
  remaining: number | null;
  settings: Settings;
  segments: Segment[];
  pos: { s: number; q: number };
  openedAt: number | null;
  closing: boolean;
  gameNumber: number;
  used: string[];
  custom: Question[];
  edits: Record<string, Partial<Question>>;
  locked: boolean;
  banned: string[];
  board: boolean;
  tvMuted: boolean;
  eligible: string[] | null;
  voided: boolean;
  varShown: boolean;
  voteResult: string | null;
  roundWinner: TvView["roundWinner"];
  champion: string | null;
  tieTimes: Record<string, number>;
  tieRounds: number;
  finalOrder: string[] | null;
  /** Who plays the next sudden-death question. */
  nextTie: string[] | null;
}

/** What the last call changed, so the server knows whom to tell and what to save. */
export interface Effects {
  /** Send everyone a fresh view. */
  all: boolean;
  /** Only the answer count changed. */
  count: boolean;
  /** Someone joined, left or changed; the TV and host need the new list. */
  lobby: boolean;
  /** These players need a fresh view of their own. */
  players: Set<string>;
  core: boolean;
  dirty: Set<string>;
  removed: Set<string>;
  shouts: { s: number; name: string; avatar: number }[];
}

type BotAction = { at: number; id: string; kind: "answer" | "vote" | "shout"; c: number };

const clamp = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : fallback;

export class Game {
  fx: Effects = Game.noEffects();
  private bots: BotAction[] = [];

  constructor(
    public s: GameState,
    public players: Map<string, Player>,
    public bank: Question[],
    private rng: () => number = Math.random,
  ) {}

  static noEffects(): Effects {
    return { all: false, count: false, lobby: false, players: new Set(), core: false, dirty: new Set(), removed: new Set(), shouts: [] };
  }

  static create(pin: string, bank: Question[], now: number, avoid: string[] = [], rng: () => number = Math.random): Game {
    const known = new Set(bank.map((q) => q.id));
    const g = new Game(
      {
        pin, createdAt: now, phase: "lobby", since: now, deadline: null, paused: false, remaining: null,
        settings: structuredClone(DEFAULT_SETTINGS), segments: [], pos: { s: 0, q: 0 }, openedAt: null, closing: false,
        gameNumber: 1, used: avoid.filter((id) => known.has(id)), custom: [], edits: {}, locked: false, banned: [], board: false,
        tvMuted: false, eligible: null, voided: false, varShown: false, voteResult: null, roundWinner: null, champion: null,
        tieTimes: {}, tieRounds: 0, finalOrder: null, nextTie: null,
      },
      new Map(), bank, rng,
    );
    g.buildPlan();
    return g;
  }

  /** Returns the changes since the last call and starts a clean slate. */
  takeEffects(): Effects {
    const fx = this.fx;
    this.fx = Game.noEffects();
    return fx;
  }

  // ───────────────────────── planning ─────────────────────────

  private shuffle<T>(list: readonly T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** A playable copy: host edits applied, options in a random order. */
  private deal(q: Question): Question {
    const e = { ...q, ...this.s.edits[q.id] };
    if (e.type === "truefalse") return { ...e, options: [...e.options] };
    const order = this.shuffle(e.options.map((_, i) => i));
    return { ...e, options: order.map((i) => e.options[i]), answer: order.indexOf(e.answer) };
  }

  private allQuestions = () => [...this.bank, ...this.s.custom];

  /** Which part of the bank each round uses, for each difficulty setting. */
  private bankRound(round: Round): Round {
    return ({ easy: [1, 1, 2], standard: [1, 2, 3], hard: [2, 3, 3] } as const)[this.s.settings.difficulty][round - 1];
  }

  private draw(category: string, round: Round, n: number, taken: Set<string>, only?: (q: Question) => boolean): Question[] {
    const pool = this.allQuestions().filter((q) => q.category === category && (!only || only(q)));
    const want = this.bankRound(round);
    const fresh = pool.filter((q) => !taken.has(q.id));
    const picks = [
      ...this.shuffle(fresh.filter((q) => q.round === want)),
      ...this.shuffle(fresh.filter((q) => q.round !== want)).sort((a, b) => Math.abs(a.round - want) - Math.abs(b.round - want)),
    ].slice(0, n);
    picks.forEach((q) => taken.add(q.id));
    return picks.map((q) => this.deal(q));
  }

  buildPlan() {
    const { settings: st } = this.s;
    const has = (id: string) => this.allQuestions().some((q) => q.category === id);
    let cats = st.categories.filter((id) => id !== "championship" && has(id));
    if (!cats.length) cats = CATEGORIES.map((c) => c.id).filter((id) => id !== "championship" && has(id));
    const taken = new Set(this.s.used);
    // When nearly everything has been played, start again rather than run dry.
    if (this.allQuestions().filter((q) => cats.includes(q.category) && !taken.has(q.id)).length < st.questionsPerRound * 3 + 20) {
      taken.clear();
      this.s.used = [];
    }

    let queue: string[] = [];
    let previous = "";
    const nextCategory = (skip: string[] = []): string => {
      for (let i = 0; i < 2; i++) {
        const k = queue.findIndex((c) => !skip.includes(c) && c !== previous);
        if (k >= 0) return (previous = queue.splice(k, 1)[0]);
        queue = this.shuffle(cats);
      }
      return (previous = cats[0]);
    };
    const chunks = (n: number) => {
      const out: number[] = [];
      for (let left = n; left > 0; left -= st.questionsPerCategory) out.push(Math.min(left, st.questionsPerCategory));
      return out;
    };
    const segments: Segment[] = [];
    const normal = (round: Round, n: number, kind: Segment["kind"] = "normal") => {
      const category = nextCategory();
      const questions = this.draw(category, round, n, taken);
      if (questions.length) segments.push({ round, kind, category, questions });
    };
    const vote = (round: Round, n: number) => {
      const choices: NonNullable<Segment["choices"]> = [];
      for (let i = 0; i < Math.min(3, cats.length); i++) {
        const category = nextCategory(choices.map((c) => c.category));
        if (choices.some((c) => c.category === category)) continue;
        const questions = this.draw(category, round, n, taken);
        if (questions.length) choices.push({ category, questions });
      }
      if (choices.length < 2) normal(round, n);
      else segments.push({ round, kind: "vote", category: "", questions: [], choices });
    };

    const n = st.questionsPerRound;
    for (const size of chunks(n)) normal(1, size);

    const quick = st.lightning && n >= 4 ? Math.min(6, Math.floor(n / 2)) : 0;
    chunks(n - quick).forEach((size, i) => {
      if (i === 0 && st.audienceVote) vote(2, size);
      else normal(2, size, i === 1 && st.mystery ? "mystery" : "normal");
    });
    if (quick) {
      const source = cats.includes("true-false") ? "true-false" : nextCategory();
      const questions = this.draw(source, 2, quick, taken);
      if (questions.length) segments.push({ round: 2, kind: "lightning", category: source, questions });
    }

    if (st.comeback) {
      const source = cats.includes("common-sense") ? "common-sense" : nextCategory();
      const questions = this.draw(source, 2, 1, taken);
      if (questions.length) segments.push({ round: 3, kind: "comeback", category: source, questions });
    }
    const last = Math.min(3, n);
    chunks(n - last).forEach((size, i) => (i === 0 && st.audienceVote ? vote(3, size) : normal(3, size)));
    const finale = st.categories.includes("championship") && has("championship") ? "championship" : nextCategory();
    const questions = this.draw(finale, 3, last, taken);
    if (questions.length) segments.push({ round: 3, kind: "finale", category: finale, questions });

    this.s.segments = segments;
    this.s.pos = { s: 0, q: 0 };
    this.fx.core = this.fx.all = true;
  }

  // ───────────────────────── reading the state ─────────────────────────

  get segment(): Segment | null {
    return this.s.segments[this.s.pos.s] ?? null;
  }
  get question(): Question | null {
    return this.segment?.questions[this.s.pos.q] ?? null;
  }
  get round(): Round {
    return this.segment?.round ?? 3;
  }

  private basePoints(seg: Segment | null = this.segment): number {
    if (!seg) return 0;
    if (seg.kind === "comeback") return 2000;
    if (seg.kind === "tiebreak") return 0;
    const base = ROUND_POINTS[seg.round];
    if (seg.kind === "lightning") return base / 2;
    if (seg.kind === "finale") return base * 2;
    return base;
  }

  private limitMs(q: Question | null = this.question, seg: Segment | null = this.segment): number {
    if (!q) return 0;
    const seconds = seg?.kind === "lightning" ? 8 : q.time;
    return Math.round(seconds * this.s.settings.timerScale) * 1000;
  }

  isEligible(p: Player): boolean {
    return !this.s.eligible || this.s.eligible.includes(p.id);
  }

  private expected(): Player[] {
    return [...this.players.values()].filter((p) => p.connected && this.isEligible(p));
  }
  private answeredCount(): number {
    return [...this.players.values()].filter((p) => p.answer && this.isEligible(p)).length;
  }

  /** Best first. Equal scores are ordered by who was faster on correct answers. */
  sorted(): Player[] {
    const order = this.s.finalOrder;
    const speed = (p: Player) => p.history.reduce((t, h) => (h.ok && h.ms != null ? t + h.ms : t), 0);
    return [...this.players.values()].sort((a, b) => {
      if (order) return order.indexOf(a.id) - order.indexOf(b.id);
      return b.score - a.score || speed(a) - speed(b) || a.joinedAt - b.joinedAt;
    });
  }

  private rankAll() {
    const list = this.sorted();
    list.forEach((p, i) => {
      p.rank = i > 0 && !this.s.finalOrder && list[i - 1].score === p.score ? list[i - 1].rank : i + 1;
      if (p.history.length >= 3) p.worstRank = Math.max(p.worstRank, p.rank);
    });
  }

  private saveRanks() {
    for (const p of this.players.values()) p.prevRank = p.rank;
  }

  private groupNames(): string[] {
    const { groupMode, teamNames } = this.s.settings;
    return groupMode === "countries" ? COUNTRIES : groupMode === "teams" ? teamNames : [];
  }

  groups(): Group[] {
    return this.groupNames().map((name, id) => {
      const members = [...this.players.values()].filter((p) => p.group === id);
      return { id, name, members: members.length, score: members.length ? Math.round(members.reduce((t, p) => t + p.score, 0) / members.length) : 0 };
    });
  }

  // ───────────────────────── moving through the show ─────────────────────────

  private go(phase: Phase, now: number, ms: number | null) {
    Object.assign(this.s, { phase, since: now, deadline: ms == null ? null : now + ms, paused: false, remaining: null, closing: false });
    this.fx.all = this.fx.core = true;
    this.bots = [];
  }

  /** Screens that wait for the host unless auto-advance is on. */
  private wait = (ms: number) => (this.s.settings.autoAdvance ? ms : null);

  start(now: number) {
    if (this.s.phase !== "lobby" || !this.s.segments.length) return;
    this.s.pos = { s: 0, q: 0 };
    for (const p of this.players.values()) p.power.second = this.s.settings.powerups.second ? 1 : 0;
    this.enterRound(now);
  }

  private enterRound(now: number) {
    const { powerups } = this.s.settings;
    for (const p of this.players.values()) {
      p.power.fifty = powerups.fifty ? 1 : 0;
      p.power.double = powerups.double ? 1 : 0;
      p.armed.double = false;
      this.fx.dirty.add(p.id);
    }
    this.s.roundWinner = null;
    this.go("roundIntro", now, DURATION.roundIntro);
  }

  private enterSegment(now: number) {
    const seg = this.segment;
    if (!seg) return this.finish(now);
    this.s.pos.q = 0;
    this.s.eligible = null;
    this.s.voteResult = null;
    if (seg.kind === "comeback") {
      const list = this.sorted();
      if (list.length < 4) return this.nextSegment(now);
      this.s.eligible = list.slice(Math.ceil(list.length / 2)).map((p) => p.id);
    }
    if (seg.kind === "vote") {
      for (const p of this.players.values()) p.vote = null;
      this.go("vote", now, DURATION.vote);
      this.planBots(now, "vote");
      return;
    }
    this.go("category", now, seg.kind === "mystery" ? DURATION.mystery : DURATION.category);
  }

  private closeVote(now: number) {
    const seg = this.segment!;
    const counts = this.voteCounts()!;
    const top = Math.max(...counts);
    const winners = seg.choices!.filter((_, i) => counts[i] === top);
    const win = winners[Math.floor(this.rng() * winners.length)];
    seg.category = win.category;
    seg.questions = win.questions;
    delete seg.choices;
    this.s.voteResult = win.category;
    this.go("category", now, DURATION.category);
  }

  private voteCounts(): number[] | null {
    const choices = this.segment?.choices;
    if (!choices) return null;
    const counts = choices.map(() => 0);
    for (const p of this.players.values()) if (p.vote != null && p.vote < counts.length) counts[p.vote]++;
    return counts;
  }

  private beginQuestion(now: number) {
    const q = this.question;
    if (!q) return this.endSegment(now);
    this.s.voided = this.s.varShown = this.s.board = false;
    this.s.openedAt = null;
    for (const p of this.players.values()) {
      p.answer = p.hidden = p.tried = p.last = null;
      p.varOn = false;
    }
    if (this.segment!.kind === "lightning") return this.openQuestion(now);
    const length = q.question.length + (q.clues?.[0]?.length ?? 0);
    this.go("read", now, Math.min(Math.max(1800 + length * 32, 2500), 6500));
  }

  private openQuestion(now: number) {
    const q = this.question!;
    if (!this.s.used.includes(q.id)) this.s.used.push(q.id);
    this.go("question", now, this.limitMs());
    this.s.openedAt = now;
    this.planBots(now, "answer");
  }

  private closeQuestion(now: number) {
    const seg = this.segment!;
    const q = this.question!;
    const limit = this.limitMs();
    this.runBots(Infinity);
    this.rankAll();
    const counted = seg.kind !== "tiebreak";
    const scored = [...this.players.values()].some((p) => p.score > 0);
    for (const p of this.players.values()) {
      const eligible = this.isEligible(p);
      const a = p.answer ?? (p.tried != null ? { c: p.tried, ms: limit } : null);
      const correct = !!a && eligible && a.c === q.answer;
      const keepsStreak = seg.kind === "comeback" || seg.kind === "tiebreak";
      const last: LastResult = {
        correct, answered: !!a, eligible, gained: 0, base: 0, speed: 0, streakBonus: 0, doubled: false,
        prevStreak: p.streak, prevBest: p.best, rankBefore: scored ? p.rank : 0, ms: a?.ms ?? null,
      };
      if (eligible && counted) {
        if (!keepsStreak) p.streak = correct ? p.streak + 1 : 0;
        p.best = Math.max(p.best, p.streak);
        const armed = p.armed.double && seg.kind !== "comeback" && seg.kind !== "lightning";
        const r = scoreAnswer({
          correct, base: this.basePoints(), ms: a?.ms ?? limit, limitMs: limit,
          streak: keepsStreak ? 0 : p.streak, armed, second: p.answer?.second,
        });
        // Nobody drops below zero.
        const gained = Math.max(r.gained, -p.score);
        Object.assign(last, { base: r.base, speed: r.speed, streakBonus: r.streakBonus, gained, doubled: armed });
        p.score += gained;
        p.rounds[seg.round - 1] += gained;
        if (armed) p.armed.double = false;
        p.history.push({
          q: q.id, cat: q.category, round: seg.round, ok: correct, c: a?.c ?? null, ms: a?.ms ?? null, pts: gained,
          late: !!a && limit - a.ms <= 2000,
        });
      }
      p.armed.second = false;
      p.last = last;
      this.fx.dirty.add(p.id);
    }
    if (seg.kind === "tiebreak") this.judgeTie(q);
    this.rankAll();
    const quick = seg.kind === "lightning" || seg.kind === "tiebreak";
    this.go("reveal", now, quick ? (seg.kind === "tiebreak" ? 6000 : DURATION.lightningReveal) : this.wait(DURATION.reveal));
    this.planBots(now, "shout");
  }

  private afterReveal(now: number) {
    if (this.s.pos.q + 1 < this.segment!.questions.length) {
      this.s.pos.q++;
      return this.beginQuestion(now);
    }
    this.endSegment(now);
  }

  private endSegment(now: number) {
    const seg = this.segment!;
    if (seg.kind === "tiebreak") return this.finish(now);
    const next = this.s.segments[this.s.pos.s + 1];
    const roundOver = !next || next.round !== seg.round;
    if (roundOver) return this.endRound(now);
    if (this.s.settings.leaderboards && this.players.size) return this.go("leaderboard", now, this.wait(DURATION.leaderboard));
    this.nextSegment(now);
  }

  private nextSegment(now: number) {
    this.saveRanks();
    this.s.board = false;
    this.s.eligible = null;
    const before = this.segment?.round;
    this.s.pos = { s: this.s.pos.s + 1, q: 0 };
    if (!this.segment) return this.finish(now);
    if (this.segment.round !== before) return this.enterRound(now);
    this.enterSegment(now);
  }

  private endRound(now: number) {
    const i = this.round - 1;
    const best = [...this.players.values()].sort((a, b) => b.rounds[i] - a.rounds[i])[0];
    this.s.roundWinner = best && best.rounds[i] > 0 ? { id: best.id, name: best.name, avatar: best.avatar, score: best.rounds[i] } : null;
    this.s.eligible = null;
    this.go("roundEnd", now, this.wait(DURATION.roundEnd));
  }

  /** After the last round: settle a tie for first place, then the podium. */
  private finish(now: number) {
    const list = this.sorted();
    const tied = list.filter((p) => p.score === list[0].score && p.score > 0);
    if (!this.s.champion && tied.length > 1 && this.s.tieRounds < 5) return this.addTiebreak(now, tied.map((p) => p.id));
    const first = this.s.champion ?? list[0]?.id ?? null;
    this.s.champion = first;
    this.s.finalOrder = [...list.filter((p) => p.id === first), ...list.filter((p) => p.id !== first)].map((p) => p.id);
    this.s.eligible = null;
    this.rankAll();
    for (const p of this.players.values()) this.fx.dirty.add(p.id);
    this.go("podium", now, this.wait(DURATION.podium));
  }

  private addTiebreak(now: number, ids: string[]) {
    const taken = new Set([...this.s.used, ...this.s.segments.flatMap((x) => x.questions.map((q) => q.id))]);
    const cats = this.shuffle(this.s.settings.categories.filter((c) => c !== "true-false"));
    for (const category of [...cats, ...CATEGORIES.map((c) => c.id)]) {
      const questions = this.draw(category, 3, 1, taken);
      if (!questions.length) continue;
      this.s.segments.push({ round: 3, kind: "tiebreak", category, questions });
      this.s.pos = { s: this.s.segments.length - 1, q: 0 };
      this.s.eligible = ids;
      this.s.tieRounds++;
      return this.go("category", now, DURATION.category);
    }
    this.s.tieRounds = 5;
    this.finish(now);
  }

  /** Sudden death: a wrong answer puts you out, unless everybody was wrong. */
  private judgeTie(q: Question) {
    const ids = this.s.eligible ?? [];
    const playing = ids.map((id) => this.players.get(id)).filter((p): p is Player => !!p);
    for (const p of playing) this.s.tieTimes[p.id] = (this.s.tieTimes[p.id] ?? 0) + (p.answer?.c === q.answer ? p.answer.ms : this.limitMs() * 2);
    const right = playing.filter((p) => p.answer?.c === q.answer);
    const alive = right.length ? right : playing;
    if (alive.length === 1) this.s.champion = alive[0].id;
    else if (this.s.tieRounds >= 5) this.s.champion = [...alive].sort((a, b) => this.s.tieTimes[a.id] - this.s.tieTimes[b.id])[0]?.id ?? null;
    if (!this.s.champion && alive.length) {
      // Line up the next sudden-death question for whoever is still standing.
      const taken = new Set([...this.s.used, ...this.s.segments.flatMap((x) => x.questions.map((x2) => x2.id))]);
      const next = this.draw(this.shuffle(this.s.settings.categories)[0], 3, 1, taken);
      if (next.length) {
        this.segment!.questions.push(...next);
        this.s.tieRounds++;
        this.s.nextTie = alive.map((p) => p.id);
      }
    }
  }

  /** Moves on from whatever is on screen. Used by the timer and by the host's Next button. */
  advance(now: number) {
    switch (this.s.phase) {
      case "roundIntro": return this.enterSegment(now);
      case "vote": return this.closeVote(now);
      case "category": return this.beginQuestion(now);
      case "read": return this.openQuestion(now);
      case "question": return this.closeQuestion(now);
      case "reveal":
        if (this.s.nextTie) {
          this.s.eligible = this.s.nextTie;
          this.s.nextTie = null;
        }
        return this.afterReveal(now);
      case "leaderboard": return this.nextSegment(now);
      case "roundEnd": return this.s.segments[this.s.pos.s + 1] ? this.nextSegment(now) : (this.saveRanks(), this.finish(now));
      case "podium": return this.go("awards", now, this.wait(DURATION.awards));
      case "awards": return this.go("finished", now, null);
    }
  }

  /** Runs timers that are due. Call it whenever nextWake() passes. */
  tick(now: number) {
    this.runBots(now);
    for (let i = 0; i < 5 && this.due() != null && now >= this.due()!; i++) this.advance(now);
  }

  private due(): number | null {
    if (this.s.paused || this.s.deadline == null) return null;
    return this.s.deadline + (this.s.phase === "question" && !this.s.closing ? LATE_GRACE_MS : 0);
  }

  nextWake(): number | null {
    const times = [this.due(), this.s.paused ? null : (this.bots[0]?.at ?? null)].filter((t): t is number => t != null);
    return times.length ? Math.min(...times) : null;
  }
  /** The next screen change, without simulated players. */
  nextDeadline = () => this.due();

  private closeEarlyIfDone(now: number) {
    if (this.s.phase !== "question" || this.s.closing || this.s.paused) return;
    const list = this.expected();
    if (!list.length || !list.every((p) => p.answer)) return;
    this.s.deadline = Math.min(this.s.deadline ?? Infinity, now + 700);
    this.s.closing = true;
    this.fx.core = this.fx.all = true;
  }

  // ───────────────────────── players ─────────────────────────

  addPlayer(input: { name: unknown; avatar: unknown; group: unknown; token: string; id: string; bot?: number }, now: number):
    { ok: true; player: Player } | { ok: false; code: string; message: string } {
    if (this.s.locked && input.bot == null) return { ok: false, code: "locked", message: "The host has locked this game." };
    if (this.s.phase === "podium" || this.s.phase === "awards") return { ok: false, code: "over", message: "This game has just finished. Hang on for the next one." };
    if (this.players.size >= MAX_PLAYERS) return { ok: false, code: "full", message: "This game is full." };
    const base = cleanName(input.name);
    if (!base) return { ok: false, code: "name", message: "Please pick a different name." };
    const name = this.uniqueName(base);
    const groups = this.groupNames().length;
    let group = typeof input.group === "number" && Number.isInteger(input.group) && input.group >= 0 && input.group < groups ? input.group : null;
    if (this.s.settings.groupMode === "teams" && group == null) {
      const sizes = this.groups();
      group = sizes.length ? sizes.reduce((a, b) => (b.members < a.members ? b : a)).id : null;
    }
    const { powerups } = this.s.settings;
    const player: Player = {
      id: input.id, token: input.token, name, avatar: Math.floor(clamp(input.avatar, 0, AVATAR_COUNT - 1, 0)), group, bot: input.bot,
      connected: true, joinedAt: now, score: 0, rounds: [0, 0, 0], streak: 0, best: 0, rank: 1, prevRank: 0, worstRank: 1,
      power: { fifty: powerups.fifty ? 1 : 0, double: powerups.double ? 1 : 0, second: powerups.second ? 1 : 0 },
      armed: { double: false, second: false }, hidden: null, tried: null, answer: null, vote: null, last: null, history: [],
      shouts: 0, vars: 0, varOn: false,
    };
    this.players.set(player.id, player);
    this.rankAll();
    player.worstRank = player.rank;
    this.fx.lobby = true;
    this.fx.players.add(player.id);
    this.fx.dirty.add(player.id);
    return { ok: true, player };
  }

  private uniqueName(name: string, self?: string): string {
    const taken = new Set([...this.players.values()].filter((p) => p.id !== self).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name.slice(0, 17)} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  setConnected(id: string, connected: boolean, now: number) {
    const p = this.players.get(id);
    if (!p || p.connected === connected) return;
    p.connected = connected;
    this.fx.lobby = true;
    this.fx.count = true;
    this.fx.dirty.add(id);
    if (!connected) this.closeEarlyIfDone(now);
  }

  answer(id: string, questionId: string, c: number, now: number): string | null {
    const p = this.players.get(id);
    const q = this.question;
    if (!p || !q || this.s.phase !== "question" || q.id !== questionId) return "closed";
    if (this.s.paused) return "paused";
    if (!this.isEligible(p)) return "watching";
    if (p.answer) return "duplicate";
    if (!Number.isInteger(c) || c < 0 || c >= q.options.length || p.hidden?.includes(c) || p.tried === c) return "invalid";
    const limit = this.limitMs();
    const used = limit - (this.s.closing ? 0 : this.s.deadline! - now);
    if (this.s.closing || used > limit + LATE_GRACE_MS) return "closed";
    const ms = Math.min(Math.max(used, 0), limit);
    this.fx.dirty.add(id);
    this.fx.players.add(id);
    if (p.armed.second && p.tried == null && c !== q.answer && q.options.length > 2) {
      p.tried = c;
      return null;
    }
    p.answer = { c, ms, ...(p.tried != null ? { second: true } : {}) };
    this.fx.count = true;
    this.closeEarlyIfDone(now);
    return null;
  }

  vote(id: string, c: number) {
    const p = this.players.get(id);
    const n = this.segment?.choices?.length ?? 0;
    if (!p || this.s.phase !== "vote" || !Number.isInteger(c) || c < 0 || c >= n) return;
    p.vote = c;
    this.fx.players.add(id);
    this.fx.lobby = this.fx.count = true;
  }

  power(id: string, kind: "fifty" | "double" | "second") {
    const p = this.players.get(id);
    if (!p || !this.s.settings.powerups[kind]) return;
    const { phase } = this.s;
    const seg = this.segment;
    this.fx.players.add(id);
    this.fx.dirty.add(id);
    if (kind === "double") {
      // It is only a gamble if you choose before seeing the question.
      if (["lobby", "read", "question", "podium", "awards", "finished"].includes(phase)) return;
      if (p.armed.double) {
        p.armed.double = false;
        p.power.double++;
      } else if (p.power.double > 0) {
        p.armed.double = true;
        p.power.double--;
      }
      return;
    }
    if (phase !== "question" || p.answer || !this.isEligible(p) || seg?.kind === "lightning" || seg?.kind === "tiebreak") return;
    const q = this.question!;
    if (q.options.length < 4) return;
    if (kind === "fifty" && p.power.fifty > 0 && !p.hidden) {
      const wrong = this.shuffle(q.options.map((_, i) => i).filter((i) => i !== q.answer && i !== p.tried));
      p.hidden = wrong.slice(0, 2);
      p.power.fifty--;
    }
    if (kind === "second" && p.power.second > 0 && !p.armed.second) {
      p.armed.second = true;
      p.power.second--;
    }
  }

  shout(id: string, s: number) {
    const p = this.players.get(id);
    if (!p || !Number.isInteger(s) || s < 0 || s > 7) return;
    p.shouts++;
    this.fx.shouts.push({ s, name: p.name, avatar: p.avatar });
  }

  callVar(id: string) {
    const p = this.players.get(id);
    if (!p || this.s.phase !== "reveal" || p.varOn) return;
    p.varOn = true;
    p.vars++;
    this.fx.players.add(id);
    this.fx.dirty.add(id);
    this.fx.lobby = this.fx.count = true;
  }

  setAvatar(id: string, avatar: number) {
    const p = this.players.get(id);
    if (!p || this.s.phase !== "lobby") return;
    p.avatar = Math.floor(clamp(avatar, 0, AVATAR_COUNT - 1, p.avatar));
    this.fx.players.add(id);
    this.fx.dirty.add(id);
    this.fx.lobby = true;
  }

  // ───────────────────────── host controls ─────────────────────────

  host(cmd: HostCommand, now: number): string | null {
    const s = this.s;
    this.fx.core = true;
    this.fx.all = true;
    switch (cmd.c) {
      case "start":
        if (!this.players.size) return "Wait for at least one player to join.";
        this.start(now);
        return null;
      case "next":
        if (s.phase === "lobby") return this.host({ c: "start" }, now);
        this.advance(now);
        return null;
      case "reveal":
        if (s.phase === "question") this.closeQuestion(now);
        return null;
      case "pause":
        if (s.deadline != null && !s.paused) Object.assign(s, { paused: true, remaining: Math.max(s.deadline - now, 0), deadline: null });
        return null;
      case "resume":
        if (s.paused) {
          const left = s.remaining ?? 0;
          Object.assign(s, { paused: false, deadline: now + left, remaining: null });
          if (s.phase === "question") {
            s.openedAt = now + left - this.limitMs();
            this.planBots(now, "answer");
          }
        }
        return null;
      case "addTime": {
        if (s.phase !== "question") return null;
        const extra = clamp(cmd.seconds, 1, 60, 10) * 1000;
        if (s.paused) s.remaining = (s.remaining ?? 0) + extra;
        else s.deadline = (s.deadline ?? now) + extra;
        s.closing = false;
        return null;
      }
      case "skipQuestion":
        if (s.phase === "read" || s.phase === "question") {
          for (const p of this.players.values()) p.answer = p.last = null;
          this.afterReveal(now);
        }
        return null;
      case "skipSegment":
        if (["lobby", "podium", "awards", "finished", "roundEnd"].includes(s.phase)) return null;
        this.endSegment(now);
        return null;
      case "skipRound":
        if (["lobby", "podium", "awards", "finished", "roundEnd"].includes(s.phase)) return null;
        while (s.segments[s.pos.s + 1]?.round === this.round) s.pos.s++;
        this.endRound(now);
        return null;
      case "void":
        return this.voidQuestion();
      case "showVar":
        if (s.phase === "reveal") s.varShown = !s.varShown;
        return null;
      case "toggleBoard":
        s.board = !s.board;
        return null;
      case "toggleMute":
        s.tvMuted = !s.tvMuted;
        return null;
      case "lock":
        s.locked = !!cmd.on;
        return null;
      case "kick": {
        const p = this.players.get(cmd.id);
        if (!p) return null;
        this.players.delete(p.id);
        s.banned.push(p.token);
        s.eligible = s.eligible?.filter((id) => id !== p.id) ?? null;
        this.fx.removed.add(p.id);
        this.rankAll();
        this.closeEarlyIfDone(now);
        return null;
      }
      case "rename": {
        const p = this.players.get(cmd.id);
        const name = cleanName(cmd.name);
        if (!p) return null;
        if (!name) return "That name can't be used.";
        p.name = this.uniqueName(name, p.id);
        this.fx.dirty.add(p.id);
        return null;
      }
      case "setGroup": {
        const p = this.players.get(cmd.id);
        if (p) {
          p.group = cmd.group != null && cmd.group >= 0 && cmd.group < this.groupNames().length ? cmd.group : null;
          this.fx.dirty.add(p.id);
        }
        return null;
      }
      case "bots": {
        const n = Math.floor(clamp(cmd.n, 1, 150, 10));
        const names = this.shuffle(FUNNY_NAMES);
        for (let i = 0; i < n; i++) {
          const count = this.groupNames().length;
          const id = `bot-${now.toString(36)}-${i}`;
          const r = this.addPlayer({
            id, token: id, name: names[i % names.length], avatar: Math.floor(this.rng() * AVATAR_COUNT),
            group: count ? Math.floor(this.rng() * count) : null, bot: 0.35 + this.rng() * 0.6,
          }, now);
          if (!r.ok) return r.message;
        }
        return null;
      }
      case "removeBots":
        for (const p of [...this.players.values()]) {
          if (p.bot == null) continue;
          this.players.delete(p.id);
          this.fx.removed.add(p.id);
        }
        this.rankAll();
        return null;
      case "resetScores":
        for (const p of this.players.values()) this.resetPlayer(p);
        this.rankAll();
        return null;
      case "end":
        if (s.phase === "lobby" || s.phase === "finished") return null;
        if (s.phase === "podium" || s.phase === "awards") return this.go("finished", now, null), null;
        s.tieRounds = 5;
        this.finish(now);
        return null;
      case "restart":
        for (const p of this.players.values()) this.resetPlayer(p);
        Object.assign(s, {
          gameNumber: s.gameNumber + 1, eligible: null, voided: false, varShown: false, voteResult: null, roundWinner: null,
          champion: null, tieTimes: {}, tieRounds: 0, finalOrder: null, nextTie: null, board: false, openedAt: null,
        });
        this.go("lobby", now, null);
        this.buildPlan();
        this.rankAll();
        return null;
      case "reshuffle":
        if (s.phase !== "lobby") return "Questions can only be reshuffled before the game starts.";
        this.buildPlan();
        return null;
      case "settings":
        return this.changeSettings(cmd.patch);
      case "swap":
        return this.swap(cmd.segment, cmd.question, cmd.choice);
      case "edit":
        return this.edit(cmd.id, cmd.patch);
      case "import":
        return this.importQuestions(cmd.questions);
      default:
        return null;
    }
  }

  private resetPlayer(p: Player) {
    Object.assign(p, {
      score: 0, rounds: [0, 0, 0], streak: 0, best: 0, rank: 1, prevRank: 0, worstRank: 1, last: null, history: [], answer: null,
      hidden: null, tried: null, vote: null, shouts: 0, vars: 0, varOn: false, armed: { double: false, second: false },
    });
    this.fx.dirty.add(p.id);
  }

  /** Takes back everything the current question did to the scores. */
  private voidQuestion(): string | null {
    if (this.s.phase !== "reveal" || this.s.voided) return "You can void a question right after its answer is shown.";
    const seg = this.segment!;
    if (seg.kind === "tiebreak") return "Sudden death can't be voided.";
    for (const p of this.players.values()) {
      const l = p.last;
      if (!l?.eligible) continue;
      p.score -= l.gained;
      p.rounds[seg.round - 1] -= l.gained;
      p.streak = l.prevStreak;
      p.best = l.prevBest;
      if (l.doubled) p.power.double++;
      p.history.pop();
      p.last = { ...l, gained: 0, base: 0, speed: 0, streakBonus: 0 };
      this.fx.dirty.add(p.id);
    }
    this.s.voided = true;
    this.s.varShown = false;
    this.rankAll();
    return null;
  }

  private changeSettings(patch: Partial<Settings>): string | null {
    const st = this.s.settings;
    const inLobby = this.s.phase === "lobby";
    const bool = (v: unknown, old: boolean) => (typeof v === "boolean" ? v : old);
    // These can change while a game is running.
    st.timerScale = clamp(patch.timerScale, 0.5, 2, st.timerScale);
    st.autoAdvance = bool(patch.autoAdvance, st.autoAdvance);
    st.leaderboards = bool(patch.leaderboards, st.leaderboards);
    if (patch.powerups) {
      for (const k of ["fifty", "double", "second"] as const) st.powerups[k] = bool(patch.powerups[k], st.powerups[k]);
      if (inLobby) for (const p of this.players.values()) p.power = { fifty: +st.powerups.fifty, double: +st.powerups.double, second: +st.powerups.second };
    }
    const lobbyOnly = Object.keys(patch).some((k) => !["timerScale", "autoAdvance", "leaderboards", "powerups"].includes(k));
    if (!lobbyOnly) return null;
    if (!inLobby) return "That setting can only be changed before the game starts.";
    if (Array.isArray(patch.categories)) {
      const known = new Set(this.allQuestions().map((q) => q.category));
      const next = [...new Set(patch.categories)].filter((c) => known.has(c));
      if (!next.some((c) => c !== "championship")) return "Pick at least one category.";
      st.categories = next;
    }
    st.questionsPerRound = Math.round(clamp(patch.questionsPerRound, 3, 20, st.questionsPerRound));
    st.questionsPerCategory = Math.round(clamp(patch.questionsPerCategory, 1, 6, st.questionsPerCategory));
    if (patch.difficulty && ["easy", "standard", "hard"].includes(patch.difficulty)) st.difficulty = patch.difficulty;
    st.audienceVote = bool(patch.audienceVote, st.audienceVote);
    st.mystery = bool(patch.mystery, st.mystery);
    st.lightning = bool(patch.lightning, st.lightning);
    st.comeback = bool(patch.comeback, st.comeback);
    if (Array.isArray(patch.teamNames)) {
      const names = patch.teamNames.map(cleanName).filter((n): n is string => !!n).slice(0, 6);
      if (names.length >= 2) st.teamNames = names;
    }
    if (patch.groupMode && ["none", "countries", "teams"].includes(patch.groupMode)) st.groupMode = patch.groupMode;
    if (patch.groupMode || patch.teamNames) {
      const count = this.groupNames().length;
      let i = 0;
      for (const p of this.players.values()) {
        if (patch.groupMode) p.group = null;
        if (count && st.groupMode === "teams") p.group = i++ % count;
        if (count && st.groupMode === "countries" && p.bot != null) p.group = i++ % count;
        this.fx.dirty.add(p.id);
      }
    }
    const reshapes = ["categories", "questionsPerRound", "questionsPerCategory", "difficulty", "audienceVote", "mystery", "lightning", "comeback"];
    if (Object.keys(patch).some((k) => reshapes.includes(k))) this.buildPlan();
    return null;
  }

  /** True when a planned question has already been on screen. */
  private isPast(si: number, qi: number): boolean {
    if (this.s.phase === "lobby") return false;
    const { s, q } = this.s.pos;
    return si < s || (si === s && (qi < q || (qi === q && ["read", "question", "reveal"].includes(this.s.phase))));
  }

  private swap(si: number, qi: number, choice?: number): string | null {
    const seg = this.s.segments[si];
    const holder = choice == null ? seg : seg?.choices?.[choice];
    const old = holder?.questions[qi];
    if (!seg || !holder || !old) return "That question isn't in the plan.";
    if (this.isPast(si, qi)) return "That question has already been played.";
    const taken = new Set([...this.s.used, ...this.s.segments.flatMap((x) => [...x.questions, ...(x.choices ?? []).flatMap((c) => c.questions)]).map((q) => q.id)]);
    const [next] = this.draw(holder.category, seg.kind === "lightning" || seg.kind === "comeback" ? 2 : seg.round, 1, taken);
    if (!next) return "There are no unused questions left in that category.";
    holder.questions[qi] = next;
    return null;
  }

  private edit(id: string, patch: Pick<Question, "question" | "options" | "answer" | "explanation">): string | null {
    let found = false;
    for (const seg of this.s.segments) {
      for (const list of [seg.questions, ...(seg.choices ?? []).map((c) => c.questions)]) {
        list.forEach((q, i) => {
          if (q.id !== id) return;
          const next = { ...q, question: patch.question, options: patch.options, answer: patch.answer, explanation: patch.explanation };
          delete next.check;
          const problem = validateQuestion(next);
          if (problem) throw new Error(problem);
          list[i] = next;
          found = true;
          this.s.edits[id] = { question: next.question, options: next.options, answer: next.answer, explanation: next.explanation, check: undefined };
        });
      }
    }
    return found ? null : "That question isn't in the plan.";
  }

  private importQuestions(raw: unknown[]): string | null {
    if (this.s.phase !== "lobby") return "Add questions before the game starts.";
    if (!Array.isArray(raw) || !raw.length) return "That file has no questions in it.";
    if (raw.length + this.s.custom.length > 300) return "You can add up to 300 questions to one game.";
    const added: Question[] = [];
    for (const [i, item] of raw.entries()) {
      const r = (item ?? {}) as Partial<Question>;
      const round = r.round === 2 || r.round === 3 ? r.round : 1;
      const q = {
        ...r, id: `house-${this.s.custom.length + i + 1}`, category: "house", round, difficulty: r.difficulty ?? "medium",
        type: r.options?.length === 2 ? "truefalse" : "choice", time: clamp(r.time, 5, 90, 20), points: ROUND_POINTS[round as Round],
        explanation: r.explanation ?? "",
      } as Question;
      const problem = validateQuestion(q);
      if (problem) return `Question ${i + 1}: ${problem}`;
      added.push(q);
    }
    this.s.custom.push(...added);
    if (!this.s.settings.categories.includes("house")) this.s.settings.categories.push("house");
    this.buildPlan();
    return null;
  }

  // ───────────────────────── simulated players ─────────────────────────

  private planBots(now: number, kind: BotAction["kind"]) {
    const bots = [...this.players.values()].filter((p) => p.bot != null);
    const actions: BotAction[] = [];
    if (kind === "answer") {
      const q = this.question!;
      const left = (this.s.deadline ?? now) - now;
      const hardness = [1, 0.85, 0.7][this.round - 1];
      for (const p of bots) {
        if (p.answer || !this.isEligible(p) || this.rng() < 0.03) continue;
        const right = this.rng() < p.bot! * hardness;
        const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer);
        actions.push({ id: p.id, kind, at: now + left * (0.1 + this.rng() * 0.75), c: right ? q.answer : wrong[Math.floor(this.rng() * wrong.length)] });
      }
    } else if (kind === "vote") {
      const n = this.segment?.choices?.length ?? 0;
      for (const p of bots) actions.push({ id: p.id, kind, at: now + 1000 + this.rng() * 8000, c: Math.floor(this.rng() * n) });
    } else {
      for (const p of bots) if (this.rng() < 0.12) actions.push({ id: p.id, kind, at: now + 600 + this.rng() * 4000, c: Math.floor(this.rng() * 8) });
    }
    this.bots = actions.sort((a, b) => a.at - b.at);
  }

  private runBots(now: number) {
    if (this.s.paused) return;
    while (this.bots.length && this.bots[0].at <= now) {
      const a = this.bots.shift()!;
      if (a.kind === "vote") this.vote(a.id, a.c);
      else if (a.kind === "shout") this.shout(a.id, a.c);
      else if (this.s.phase === "question" && this.question) this.answer(a.id, this.question.id, a.c, Math.min(a.at, this.s.deadline ?? a.at));
    }
  }

  // ───────────────────────── what each screen may see ─────────────────────────

  publicPlayer = (p: Player): PublicPlayer => ({
    id: p.id, name: p.name, avatar: p.avatar, group: p.group, score: p.score, rank: p.rank, prevRank: p.prevRank,
    streak: p.streak, connected: p.connected, bot: p.bot != null,
  });

  publicPlayers = () => this.sorted().map(this.publicPlayer);

  counts = () => ({ answered: this.s.phase === "vote" ? [...this.players.values()].filter((p) => p.vote != null).length : this.answeredCount(), expected: this.expected().length });

  /** Never includes the answer before the reveal unless `forHost` is set. */
  private publicQuestion(forHost: boolean): PublicQuestion | null {
    const q = this.question;
    const seg = this.segment;
    const { phase } = this.s;
    if (!q || !seg || !["read", "question", "reveal"].includes(phase)) return null;
    const counted = (x: Segment) => x.round === seg.round && !["comeback", "tiebreak"].includes(x.kind);
    const size = (x: Segment) => x.questions.length || (x.choices?.[0]?.questions.length ?? 0);
    const alone = seg.kind === "comeback" || seg.kind === "tiebreak";
    const before = this.s.segments.slice(0, this.s.pos.s).filter(counted).reduce((t, x) => t + size(x), 0);
    const out: PublicQuestion = {
      id: q.id, type: q.type, question: q.question, media: q.media, clues: q.clues,
      number: (alone ? 0 : before) + this.s.pos.q + 1,
      total: alone ? seg.questions.length : this.s.segments.filter(counted).reduce((t, x) => t + size(x), 0),
      time: this.limitMs() / 1000, points: this.basePoints(), double: seg.kind === "finale", openedAt: this.s.openedAt,
    };
    if (phase !== "read" || forHost) out.options = q.options;
    if (phase === "reveal" || forHost) {
      out.answer = q.answer;
      out.explanation = q.explanation;
      out.reference = q.reference;
    }
    if (phase === "reveal") {
      out.counts = q.options.map(() => 0);
      for (const p of this.players.values()) if (p.answer && this.isEligible(p)) out.counts[p.answer.c]++;
    }
    return out;
  }

  private base(now: number, forHost: boolean): BaseView {
    const s = this.s;
    const seg = this.segment;
    const playing = !["lobby", "podium", "awards", "finished"].includes(s.phase);
    const sameRound = s.segments.filter((x) => x.round === seg?.round && x.kind !== "tiebreak");
    return {
      pin: s.pin, now, phase: s.phase, paused: s.paused, deadline: s.deadline, remaining: s.remaining, since: s.since,
      round: this.round, locked: s.locked,
      segment: playing && seg ? { kind: s.voteResult ? "vote" : seg.kind, category: seg.category, index: sameRound.indexOf(seg) + 1, total: sameRound.length } : null,
      voteOptions: s.phase === "vote" ? (seg?.choices?.map((c) => c.category) ?? null) : null,
      voteCounts: s.phase === "vote" ? this.voteCounts() : null,
      voteResult: s.voteResult, question: this.publicQuestion(forHost), ...this.counts(), playerCount: this.players.size,
      groupMode: s.settings.groupMode, groups: this.groups(), voided: s.voided, gameNumber: s.gameNumber,
      autoAdvance: s.settings.autoAdvance, tvMuted: s.tvMuted,
    };
  }

  private showsAwards = () => this.s.phase === "awards" || this.s.phase === "finished";

  tvView(now: number, forHost = false): TvView {
    const s = this.s;
    return {
      ...this.base(now, forHost), role: "tv", players: this.publicPlayers(), boardVisible: s.board, eligible: s.eligible,
      roundWinner: s.roundWinner, champion: s.champion, awards: this.showsAwards() ? computeAwards([...this.players.values()]) : null,
      varCount: [...this.players.values()].filter((p) => p.varOn).length, varShown: s.varShown,
    };
  }

  hostView(now: number): HostView {
    const s = this.s;
    return {
      ...this.tvView(now, true), role: "host", settings: s.settings, plan: s.segments, position: { segment: s.pos.s, question: s.pos.q },
      categories: [...new Set(this.allQuestions().map((q) => q.category))], bankSize: this.bank.length, customCount: s.custom.length,
      results: ["podium", "awards", "finished"].includes(s.phase) ? this.results() : null,
    };
  }

  playView(id: string, now: number): PlayView | null {
    const p = this.players.get(id);
    if (!p) return null;
    const list = this.sorted();
    const i = list.indexOf(p);
    const above = i > 0 ? list[i - 1] : null;
    return {
      ...this.base(now, false), role: "player",
      me: {
        id: p.id, name: p.name, avatar: p.avatar, group: p.group, score: p.score, rank: p.rank, prevRank: p.prevRank, streak: p.streak,
        power: p.power, armed: p.armed, enabled: this.s.settings.powerups, hidden: p.hidden, tried: p.tried, answer: p.answer?.c ?? null,
        vote: p.vote, last: p.last, eligible: this.isEligible(p), varOn: p.varOn,
        ahead: above ? { name: above.name, gap: above.score - p.score } : null,
      },
      awards: this.showsAwards() ? computeAwards([...this.players.values()]).filter((a) => a.playerId === id) : null,
      top: list.slice(0, 5).map(this.publicPlayer),
    };
  }

  view(role: "tv" | "host" | "player", id: string | null, now: number): View | null {
    return role === "tv" ? this.tvView(now) : role === "host" ? this.hostView(now) : id ? this.playView(id, now) : null;
  }

  results(): ResultRow[] {
    const names = this.groupNames();
    return this.sorted().map((p, i) => {
      const right = p.history.filter((h) => h.ok && h.ms != null);
      return {
        rank: i + 1, name: p.name, group: p.group != null ? (names[p.group] ?? "") : "", score: p.score,
        round1: p.rounds[0], round2: p.rounds[1], round3: p.rounds[2], correct: right.length,
        answered: p.history.filter((h) => h.c != null).length, bestStreak: p.best,
        averageSeconds: right.length ? Math.round(right.reduce((t, h) => t + h.ms!, 0) / right.length / 100) / 10 : null,
      };
    });
  }
}
