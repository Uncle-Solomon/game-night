import type { Round } from "./types";

export const ROUND_POINTS: Record<Round, number> = { 1: 1000, 2: 1500, 3: 2000 };
/** Up to this share of the base points is added for a fast answer. */
export const SPEED_SHARE = 0.5;
/** Answers inside this window all earn the full speed bonus, so a slow phone is not punished. */
export const SPEED_GRACE_MS = 400;
export const STREAK_STEP = 100;
export const STREAK_CAP = 500;

const round10 = (n: number) => Math.round(n / 10) * 10;

export function speedBonus(base: number, ms: number, limitMs: number): number {
  const used = Math.min(Math.max(ms - SPEED_GRACE_MS, 0) / Math.max(limitMs - SPEED_GRACE_MS, 1), 1);
  return round10(base * SPEED_SHARE * (1 - used));
}

/** `streak` counts the answer being scored. */
export const streakBonus = (streak: number) => Math.min(Math.max(streak - 1, 0) * STREAK_STEP, STREAK_CAP);

export interface ScoreInput {
  correct: boolean;
  base: number;
  ms: number;
  limitMs: number;
  /** Streak including this answer. */
  streak: number;
  /** "Double or Nothing" was armed. */
  armed: boolean;
  /** Second-chance attempts are worth half. */
  second?: boolean;
}

export function scoreAnswer(i: ScoreInput) {
  if (!i.correct) return { base: 0, speed: 0, streakBonus: 0, gained: i.armed ? -i.base : 0 };
  const share = i.second ? 0.5 : 1;
  const base = round10(i.base * share);
  const speed = speedBonus(base, i.ms, i.limitMs);
  const bonus = streakBonus(i.streak);
  const total = base + speed + bonus;
  return { base, speed, streakBonus: bonus, gained: i.armed ? total * 2 : total };
}
