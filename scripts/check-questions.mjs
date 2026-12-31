// Checks every question in /questions. Run with: npm run questions:check
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "questions");
const problems = [];
const seenIds = new Set();
const seenText = new Map();
const totals = {};
const answerSpots = [0, 0, 0, 0];

const plain = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\p{Extended_Pictographic} ]/gu, "").replace(/\s+/g, " ").trim();
/** Reads "₦9,000", "62.5%", "120 km/h" or "1% cheaper" as a number. */
const toNumber = (s) => {
  const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) * (/cheaper/.test(s) ? -1 : 1) : NaN;
};

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const list = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
  const category = file.replace(/\.json$/, "");
  for (const q of list) {
    const bad = (why) => problems.push(`${file} ${q.id ?? "?"}: ${why}`);
    if (q.category !== category) bad(`category should be "${category}"`);
    if (seenIds.has(q.id)) bad("this id is used twice");
    seenIds.add(q.id);
    for (const key of ["id", "category", "round", "difficulty", "type", "question", "options", "answer", "explanation", "time", "points"])
      if (q[key] === undefined || q[key] === "") bad(`"${key}" is missing`);
    if (![1, 2, 3].includes(q.round)) bad("round must be 1, 2 or 3");
    if (!Array.isArray(q.options) || ![2, 4].includes(q.options.length)) bad("needs two or four answers");
    else {
      if (new Set(q.options.map(plain)).size !== q.options.length) bad("two answers are the same");
      if (!(q.answer >= 0 && q.answer < q.options.length)) bad("answer points outside the list");
      if (q.options.some((o) => o.length > 80)) bad("an answer is longer than 80 characters");
      if (q.options.length === 4) answerSpots[q.answer]++;
    }
    if (q.question.length > 260) bad("the question is longer than 260 characters");
    if (q.explanation.length > 400) bad("the explanation is longer than 400 characters");
    if (q.time < 5 || q.time > 90) bad("time must be 5 to 90 seconds");
    if (q.category === "bible" && !q.reference) bad("Bible questions need a reference");
    if (q.type === "whoami" && q.clues?.length !== 3) bad("needs three clues");
    const key = plain([q.question, q.media ?? "", ...(q.clues ?? [])].join(" "));
    if (seenText.has(key)) bad(`same question as ${seenText.get(key)}`);
    seenText.set(key, q.id);
    if (q.check) {
      // Sums are worked out here, not trusted.
      const want = Function(`"use strict"; return (${q.check})`)();
      const got = toNumber(q.options[q.answer]);
      if (Math.abs(want - got) > 1e-6) bad(`the sum gives ${want}, but the answer says ${got}`);
      q.options.forEach((o, i) => { if (i !== q.answer && Math.abs(toNumber(o) - want) < 1e-6 && toNumber(o) !== 0) bad(`"${o}" is also right`); });
    } else if (q.category === "quick-maths") bad("maths questions need a check");
    const t = (totals[category] ??= [0, 0, 0]);
    t[q.round - 1]++;
  }
}
for (const [category, t] of Object.entries(totals))
  if (category !== "championship" && t.some((n) => n < 10)) problems.push(`${category}: only ${t.join("/")} questions in rounds 1/2/3. Each needs 10.`);

const total = Object.values(totals).flat().reduce((a, b) => a + b, 0);
console.log(Object.entries(totals).map(([c, t]) => `${c.padEnd(18)} ${t.join(" / ")}`).join("\n"));
console.log(`\n${total} questions. Correct answers sit at A/B/C/D: ${answerSpots.join("/")}.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Every question passed.");
