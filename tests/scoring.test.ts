import { describe, expect, it } from "vitest";
import { scoreAnswer, speedBonus, streakBonus } from "../shared/scoring";

const input = { correct: true, base: 1000, ms: 0, limitMs: 20_000, streak: 1, armed: false };

describe("scoring", () => {
  it("gives a wrong answer nothing", () => expect(scoreAnswer({ ...input, correct: false }).gained).toBe(0));
  it("adds half the points again for an instant answer", () => expect(scoreAnswer(input).gained).toBe(1500));
  it("gives only the base points at the buzzer", () => expect(scoreAnswer({ ...input, ms: 20_000 }).gained).toBe(1000));
  it("shrinks the speed bonus steadily", () => {
    const values = [0, 3000, 8000, 14_000, 20_000].map((ms) => speedBonus(1500, ms, 20_000));
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(values[0]).toBe(750);
    expect(values.at(-1)).toBe(0);
  });
  it("treats a slow phone fairly", () => expect(speedBonus(1000, 350, 20_000)).toBe(speedBonus(1000, 0, 20_000)));
  it("builds and caps the streak bonus", () => expect([0, 1, 2, 3, 6, 20].map(streakBonus)).toEqual([0, 0, 100, 200, 500, 500]));
  it("doubles everything when Double or Nothing pays off", () => expect(scoreAnswer({ ...input, streak: 3, armed: true }).gained).toBe((1500 + 200) * 2));
  it("takes the base points when Double or Nothing fails", () => expect(scoreAnswer({ ...input, correct: false, armed: true }).gained).toBe(-1000));
  it("halves a second-chance answer", () => expect(scoreAnswer({ ...input, second: true }).gained).toBe(750));
});
