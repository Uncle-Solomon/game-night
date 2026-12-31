import type { Question } from "./types";

const TYPES = ["choice", "truefalse", "emoji", "flag", "whoami"];

/** Returns what is wrong with a question, or null when it is fine. */
export function validateQuestion(q: Question): string | null {
  const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (!text(q.id, 60)) return "it needs an id.";
  if (!text(q.category, 40)) return "it needs a category.";
  if (![1, 2, 3].includes(q.round)) return "round must be 1, 2 or 3.";
  if (!TYPES.includes(q.type)) return `unknown type "${q.type}".`;
  if (!text(q.question, 260)) return "the question is missing or longer than 260 characters.";
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) return "it needs two to four answers.";
  if (!q.options.every((o) => text(o, 80))) return "every answer needs text of up to 80 characters.";
  if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) return "two answers are the same.";
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) return "the correct answer must point at one of the answers.";
  if (typeof q.explanation !== "string" || q.explanation.length > 400) return "the explanation is longer than 400 characters.";
  if (!(q.time >= 5 && q.time <= 90)) return "the time limit must be 5 to 90 seconds.";
  if (q.clues && (!Array.isArray(q.clues) || q.clues.length > 4 || !q.clues.every((c) => text(c, 200)))) return "clues must be up to four short lines.";
  if (q.media != null && !text(q.media, 200)) return "the picture or emoji is not valid.";
  return null;
}
