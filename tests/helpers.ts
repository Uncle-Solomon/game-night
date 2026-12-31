import { CATEGORIES } from "../shared/categories";
import { Game } from "../shared/engine";
import type { Question, Round } from "../shared/types";

/** A small made-up bank: ten questions per category per round. The right answer always starts "Right". */
export const fakeBank = (): Question[] =>
  CATEGORIES.flatMap((c) =>
    ([1, 2, 3] as Round[]).flatMap((round) =>
      Array.from({ length: 10 }, (_, i): Question => ({
        id: `${c.id}-${round}-${i}`, category: c.id, round, difficulty: "medium", type: "choice", question: `Question ${c.id} ${round} ${i}?`,
        options: ["Right", "Wrong one", "Wrong two", "Wrong three"], answer: 0, explanation: "Because.", time: 20, points: 1000,
      })),
    ),
  );

/** Repeatable random numbers. */
export const seeded = (seed = 1) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

export const T0 = 1_000_000;

export const newGame = (seed = 1, avoid: string[] = []) => Game.create("123456", fakeBank(), T0, avoid, seeded(seed));

export function join(g: Game, name: string, now = T0) {
  const r = g.addPlayer({ name, avatar: 1, group: null, id: name.toLowerCase(), token: `t-${name}` }, now);
  if (!r.ok) throw new Error(r.message);
  return r.player;
}

/** Runs timers, and presses Next on screens that wait for the host, until `until` says stop. */
export function play(g: Game, now: number, until: (g: Game) => boolean, eachOpen?: (g: Game, now: number) => void): number {
  let opened = "";
  for (let i = 0; i < 5000 && !until(g); i++) {
    const key = `${g.s.pos.s}/${g.s.pos.q}`;
    if (g.s.phase === "question" && eachOpen && opened !== key) {
      opened = key;
      eachOpen(g, now);
      if (until(g)) return now;
    }
    const wake = g.nextWake();
    if (wake != null) {
      now = Math.max(now, wake);
      g.tick(now);
    } else g.host({ c: "next" }, now);
  }
  return now;
}
