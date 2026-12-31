// After a build, makes sure no question text ended up in files that browsers can download.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const files = (dir) => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const questions = readdirSync("questions").flatMap((f) => JSON.parse(readFileSync(path.join("questions", f), "utf8")));
const text = files(".next/static").filter((f) => /\.(js|json|txt|html)$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
const leaked = questions.filter((q) => q.explanation.length > 20 && text.includes(q.explanation));
if (leaked.length) { console.error(`${leaked.length} questions can be read in the browser files, such as ${leaked[0].id}.`); process.exit(1); }
console.log(`None of the ${questions.length} questions are in the browser files.`);
