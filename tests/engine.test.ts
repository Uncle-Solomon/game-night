import { describe, expect, it } from "vitest";
import { Game } from "../shared/engine";
import type { PlayView } from "../shared/types";
import { fakeBank, join, newGame, play, seeded, T0 } from "./helpers";

const atQuestion = (g: Game) => g.s.phase === "question";
const right = (g: Game) => g.question!.answer;
const wrong = (g: Game) => (g.question!.answer + 1) % 4;
const planned = (g: Game) => g.s.segments.flatMap((s) => [...s.questions, ...(s.choices ?? []).flatMap((c) => c.questions)]).map((q) => q.id);

function started(names = ["Ada", "Kofi"], seed = 1) {
  const g = newGame(seed);
  names.forEach((n, i) => join(g, n, T0 + i));
  g.host({ c: "start" }, T0);
  return { g, now: play(g, T0, atQuestion) };
}

describe("the plan", () => {
  it("has three rounds of twelve and never repeats a question", () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = newGame(seed);
      const ids = planned(g);
      expect(new Set(ids).size).toBe(ids.length);
      for (const round of [1, 2, 3]) {
        const n = g.s.segments.filter((s) => s.round === round && s.kind !== "comeback").reduce((t, s) => t + (s.questions.length || s.choices![0].questions.length), 0);
        expect(n).toBe(12);
      }
    }
  });
  it("puts each special moment where it belongs", () => {
    const kinds = newGame(3).s.segments.map((s) => `${s.round}${s.kind}`);
    expect(kinds).toEqual(["1normal", "1normal", "1normal", "1normal", "2vote", "2mystery", "2lightning", "3comeback", "3vote", "3normal", "3normal", "3finale"]);
  });
  it("draws each round from its own part of the bank", () => {
    const g = newGame(4);
    for (const s of g.s.segments) if (s.round !== 3 || s.kind !== "comeback") for (const q of s.questions) expect(q.round).toBe(s.round);
  });
  it("gives a fresh set of questions when the game is restarted", () => {
    const g = newGame(5);
    join(g, "Ada");
    g.host({ c: "start" }, T0);
    const now = play(g, T0, (x) => x.s.phase === "finished");
    const played = new Set(g.s.used);
    expect(played.size).toBeGreaterThan(30);
    g.host({ c: "restart" }, now);
    expect(g.s.phase).toBe("lobby");
    expect(g.s.gameNumber).toBe(2);
    expect(planned(g).filter((id) => played.has(id))).toEqual([]);
    expect(g.players.get("ada")!.score).toBe(0);
  });
  it("skips questions from earlier game nights", () => {
    const old = planned(newGame(6));
    expect(planned(newGame(7, old)).filter((id) => old.includes(id))).toEqual([]);
  });
  it("copes with one category and odd sizes", () => {
    const g = newGame(8);
    g.host({ c: "settings", patch: { categories: ["bible"], questionsPerRound: 5, questionsPerCategory: 2 } }, T0);
    join(g, "Ada");
    g.host({ c: "start" }, T0);
    play(g, T0, (x) => x.s.phase === "finished");
    expect(g.s.phase).toBe("finished");
  });
});

describe("fair play", () => {
  it("never sends the answer to phones or the TV before the reveal", () => {
    const { g, now } = started();
    for (const v of [g.tvView(now), g.playView("ada", now)!]) {
      expect(v.question!.options).toHaveLength(4);
      expect(v.question).not.toHaveProperty("answer");
      expect(v.question).not.toHaveProperty("explanation");
      expect(JSON.stringify(v)).not.toContain('"plan"');
    }
    expect(g.hostView(now).question!.answer).toBe(right(g));
  });
  it("keeps the answers back while people are reading", () => {
    const g = newGame();
    join(g, "Ada");
    g.host({ c: "start" }, T0);
    const now = play(g, T0, (x) => x.s.phase === "read");
    expect(g.playView("ada", now)!.question!.options).toBeUndefined();
    expect(g.answer("ada", g.question!.id, 0, now)).toBe("closed");
  });
  it("counts only the first answer", () => {
    const { g, now } = started();
    expect(g.answer("ada", g.question!.id, wrong(g), now + 1000)).toBeNull();
    expect(g.answer("ada", g.question!.id, right(g), now + 1100)).toBe("duplicate");
    expect(g.players.get("ada")!.answer!.c).toBe(wrong(g));
  });
  it("refuses late answers, wrong questions and nonsense", () => {
    const { g, now } = started();
    const id = g.question!.id;
    expect(g.answer("ada", "other", 0, now)).toBe("closed");
    expect(g.answer("ada", id, 9, now)).toBe("invalid");
    expect(g.answer("ada", id, 1.5, now)).toBe("invalid");
    expect(g.answer("nobody", id, 1, now)).toBe("closed");
    expect(g.answer("ada", id, 1, now + 20_400)).toBe("closed");
    expect(g.answer("ada", id, 1, now + 20_200)).toBeNull();
    expect(g.players.get("ada")!.answer!.ms).toBe(20_000);
  });
  it("scores by the server's clock", () => {
    const { g, now } = started();
    g.answer("ada", g.question!.id, right(g), now + 10_200);
    g.tick(now + 20_300);
    expect(g.s.phase).toBe("reveal");
    expect(g.players.get("ada")!.score).toBe(1250);
    expect(g.players.get("kofi")!.score).toBe(0);
  });
  it("closes early once everyone connected has answered", () => {
    const { g, now } = started(["Ada", "Kofi", "Ama"]);
    g.setConnected("ama", false, now);
    g.answer("ada", g.question!.id, 0, now + 1000);
    expect(g.s.closing).toBe(false);
    g.answer("kofi", g.question!.id, 1, now + 2000);
    expect(g.s.closing).toBe(true);
    g.tick(now + 2700);
    expect(g.s.phase).toBe("reveal");
  });
});

describe("power-ups", () => {
  it("50/50 hides two wrong answers, once a round", () => {
    const { g, now } = started();
    g.power("ada", "fifty");
    const me = g.playView("ada", now)!.me;
    expect(me.hidden).toHaveLength(2);
    expect(me.hidden).not.toContain(right(g));
    expect(me.power.fifty).toBe(0);
    expect(g.answer("ada", g.question!.id, me.hidden![0], now)).toBe("invalid");
    expect(g.playView("kofi", now)!.me.hidden).toBeNull();
  });
  it("Double or Nothing must be chosen before the question is seen", () => {
    const g = newGame();
    join(g, "Ada");
    g.host({ c: "start" }, T0);
    let now = play(g, T0, (x) => x.s.phase === "category");
    g.power("ada", "double");
    expect(g.players.get("ada")!.armed.double).toBe(true);
    now = play(g, now, atQuestion);
    g.answer("ada", g.question!.id, right(g), now);
    now = play(g, now, (x) => x.s.phase === "reveal");
    expect(g.players.get("ada")!.score).toBe(3000);
    now = play(g, now, (x) => x.s.phase === "question");
    g.power("ada", "double");
    expect(g.players.get("ada")!.armed.double).toBe(false);
  });
  it("Double or Nothing never takes anyone below zero", () => {
    const g = newGame();
    join(g, "Ada");
    g.host({ c: "start" }, T0);
    const now = play(g, T0, (x) => x.s.phase === "category");
    g.power("ada", "double");
    play(g, now, (x) => x.s.phase === "reveal");
    expect(g.players.get("ada")!.score).toBe(0);
  });
  it("Second Chance allows one more try for half points", () => {
    const g = newGame();
    g.host({ c: "settings", patch: { powerups: { fifty: true, double: true, second: true } } }, T0);
    join(g, "Ada");
    join(g, "Kofi");
    g.host({ c: "start" }, T0);
    const now = play(g, T0, atQuestion);
    g.power("ada", "second");
    g.answer("ada", g.question!.id, wrong(g), now);
    expect(g.players.get("ada")!.answer).toBeNull();
    g.answer("ada", g.question!.id, right(g), now);
    play(g, now, (x) => x.s.phase === "reveal");
    expect(g.players.get("ada")!.score).toBe(750);
  });
});

describe("host controls", () => {
  it("pauses and resumes without costing anyone time", () => {
    const { g, now } = started();
    g.host({ c: "pause" }, now + 5000);
    expect(g.answer("ada", g.question!.id, right(g), now + 6000)).toBe("paused");
    g.tick(now + 60_000);
    expect(g.s.phase).toBe("question");
    g.host({ c: "resume" }, now + 100_000);
    g.answer("ada", g.question!.id, right(g), now + 105_200);
    expect(g.players.get("ada")!.answer!.ms).toBe(10_200);
  });
  it("voids a question and puts every score and streak back", () => {
    const { g, now } = started();
    g.answer("ada", g.question!.id, right(g), now);
    g.answer("kofi", g.question!.id, wrong(g), now);
    let t = play(g, now, (x) => x.s.phase === "reveal");
    expect(g.players.get("ada")!.score).toBe(1500);
    g.host({ c: "showVar" }, t);
    expect(g.s.varShown).toBe(true);
    expect(g.host({ c: "void" }, t)).toBeNull();
    expect(g.s.varShown).toBe(false);
    expect(g.players.get("ada")!.score).toBe(0);
    expect(g.players.get("ada")!.streak).toBe(0);
    expect(g.players.get("ada")!.history).toHaveLength(0);
    expect(g.host({ c: "void" }, t)).toBeTruthy();
    t = play(g, t, atQuestion);
    expect(g.s.voided).toBe(false);
  });
  it("adds time, skips questions, categories and rounds", () => {
    const { g, now } = started();
    const d = g.s.deadline!;
    g.host({ c: "addTime", seconds: 10 }, now);
    expect(g.s.deadline).toBe(d + 10_000);
    g.host({ c: "skipQuestion" }, now);
    expect(g.s.pos.q).toBe(1);
    g.host({ c: "skipSegment" }, now);
    expect(g.s.phase).toBe("leaderboard");
    g.host({ c: "skipRound" }, now);
    expect(g.s.phase).toBe("roundEnd");
    g.host({ c: "next" }, now);
    expect(g.round).toBe(2);
  });
  it("locks the lobby, removes players and cleans names", () => {
    const g = newGame();
    const p = join(g, "  Ada\u200b  Lovelace the Very Long Name ");
    expect(p.name).toBe("Ada Lovelace the Ver");
    expect(join(g, "Kofi").name).toBe("Kofi");
    const twin = g.addPlayer({ name: "kofi", avatar: 0, group: null, id: "k2", token: "x" }, T0);
    expect(twin.ok && twin.player.name).toBe("kofi 2");
    expect(g.addPlayer({ name: "sh_it", avatar: 0, group: null, id: "z", token: "z" }, T0).ok).toBe(false);
    g.host({ c: "lock", on: true }, T0);
    expect(g.addPlayer({ name: "Late", avatar: 0, group: null, id: "l", token: "l" }, T0)).toMatchObject({ ok: false, code: "locked" });
    g.host({ c: "kick", id: "kofi" }, T0);
    expect(g.players.has("kofi")).toBe(false);
    expect(g.s.banned).toContain("t-Kofi");
  });
  it("swaps and edits planned questions, and imports new ones", () => {
    const g = newGame();
    const before = g.s.segments[0].questions[0].id;
    expect(g.host({ c: "swap", segment: 0, question: 0 }, T0)).toBeNull();
    const now = g.s.segments[0].questions[0];
    expect(now.id).not.toBe(before);
    expect(g.host({ c: "edit", id: now.id, patch: { question: "New?", options: ["A", "B"], answer: 1, explanation: "" } }, T0)).toBeNull();
    expect(g.s.segments[0].questions[0]).toMatchObject({ question: "New?", answer: 1 });
    expect(() => g.host({ c: "edit", id: now.id, patch: { question: "New?", options: ["A", "A"], answer: 1, explanation: "" } }, T0)).toThrow(/same/);
    expect(g.host({ c: "import", questions: [{ question: "Who is late?", options: ["Uncle", "Auntie"], answer: 0 }] }, T0)).toBeNull();
    expect(g.s.settings.categories).toContain("house");
    expect(g.host({ c: "import", questions: [{ question: "Bad" }] }, T0)).toMatch(/Question 1/);
  });
});

describe("the show", () => {
  it("lets the bottom half play the Comeback Challenge", () => {
    const g = newGame();
    ["A", "B", "C", "D", "E"].forEach((n) => join(g, n));
    [5, 4, 3, 2, 1].forEach((n, i) => (g.players.get("abcde"[i])!.score = n * 1000));
    g.host({ c: "start" }, T0);
    const now = play(g, T0, (x) => x.segment?.kind === "comeback" && x.s.phase === "question");
    expect(g.s.eligible).toEqual(["d", "e"]);
    expect(g.answer("a", g.question!.id, right(g), now)).toBe("watching");
    expect(g.answer("e", g.question!.id, right(g), now)).toBeNull();
    expect((g.playView("a", now) as PlayView).me.eligible).toBe(false);
  });
  it("settles a tie for first place with sudden death", () => {
    const g = newGame();
    join(g, "Ada");
    join(g, "Kofi");
    join(g, "Ama");
    g.host({ c: "start" }, T0);
    let now = play(g, T0, (x) => x.round === 3 && x.s.phase === "roundEnd");
    g.players.get("ada")!.score = g.players.get("kofi")!.score = 9000;
    now = play(g, now, (x) => x.segment?.kind === "tiebreak" && x.s.phase === "question");
    expect(g.s.eligible!.sort()).toEqual(["ada", "kofi"]);
    // Both wrong: both stay in.
    now = play(g, now, (x) => x.s.pos.q === 1 && x.s.phase === "question");
    expect(g.s.eligible).toHaveLength(2);
    g.answer("kofi", g.question!.id, right(g), now + 500);
    g.answer("ada", g.question!.id, wrong(g), now + 100);
    play(g, now, (x) => x.s.phase === "podium");
    expect(g.s.champion).toBe("kofi");
    expect(g.sorted().map((p) => p.id)).toEqual(["kofi", "ada", "ama"]);
    expect(g.players.get("ada")!.score).toBe(9000);
    expect(g.sorted().map((p) => p.rank)).toEqual([1, 2, 3]);
  });
  it("keeps a player's score when they drop out and come back", () => {
    const { g, now } = started();
    g.answer("ada", g.question!.id, right(g), now);
    const t = play(g, now, (x) => x.s.phase === "reveal");
    g.setConnected("ada", false, t);
    expect(g.tvView(t).players.find((p) => p.id === "ada")!.connected).toBe(false);
    g.setConnected("ada", true, t);
    expect(g.playView("ada", t)!.me.score).toBe(1500);
  });
  it("survives being saved and loaded in the middle of a question", () => {
    const { g, now } = started();
    g.answer("ada", g.question!.id, right(g), now + 1000);
    const copy = new Game(JSON.parse(JSON.stringify(g.s)), new Map(JSON.parse(JSON.stringify([...g.players]))), fakeBank(), seeded(9));
    copy.tick(now + 20_300);
    expect(copy.s.phase).toBe("reveal");
    expect(copy.players.get("ada")!.score).toBeGreaterThan(1000);
  });
  it("plays whole games with simulated players", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = newGame(seed);
      g.host({ c: "bots", n: 50 }, T0);
      if (seed % 3 === 0) g.host({ c: "settings", patch: { groupMode: "teams", teamNames: ["Red", "Blue", "Gold"] } }, T0);
      if (seed % 2) g.host({ c: "settings", patch: { autoAdvance: true } }, T0);
      g.host({ c: "start" }, T0);
      const end = play(g, T0, (x) => x.s.phase === "finished");
      const v = g.tvView(end);
      expect(v.players).toHaveLength(50);
      expect(v.champion).toBe(v.players[0].id);
      expect(v.awards!.length).toBeGreaterThan(4);
      expect(g.hostView(end).results!.map((r) => r.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
      for (const p of g.players.values()) {
        expect(p.score).toBeGreaterThanOrEqual(0);
        expect(p.score).toBe(p.history.reduce((t, h) => t + h.pts, 0));
        expect(p.rounds.reduce((a, b) => a + b)).toBe(p.score);
      }
      if (seed % 2) {
        const minutes = (end - T0) / 60_000;
        expect(minutes).toBeGreaterThan(12);
        expect(minutes).toBeLessThan(45);
      }
    }
  });
});
