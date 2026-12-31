// Plays a whole game with many simulated phones over real connections, and checks that nothing goes wrong.
//   npm run test:load                      100 phones against the local server
//   npm run test:load -- 60 https://...    60 phones against a deployed server
import WebSocket from "ws";

const phones = Number(process.argv[2] ?? 100);
const server = (process.argv[3] ?? "http://localhost:8787").replace(/\/$/, "");
const rounds = Number(process.argv[4] ?? 6);
const fail = [];
const check = (ok, what) => { if (!ok) fail.push(what); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)] ?? 0;

const res = await fetch(`${server}/rooms`, { method: "POST", headers: { "content-type": "application/json", origin: process.env.ORIGIN ?? "http://localhost:3000" }, body: "{}" });
const { pin, hostKey, message } = await res.json();
if (!pin) throw new Error(message ?? `The server answered ${res.status}`);

const open = (hello, onMessage) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${server.replace(/^http/, "ws")}/ws/${pin}`, { origin: process.env.ORIGIN ?? "http://localhost:3000" });
  ws.on("open", () => { ws.send(JSON.stringify(hello)); resolve(ws); });
  ws.on("message", (d) => { const s = d.toString(); if (s !== "pong") onMessage(JSON.parse(s), ws, s.length); });
  ws.on("error", reject);
});

let host, hostView, finished;
const over = new Promise((r) => (finished = r));
host = await open({ t: "hello", role: "host", key: hostKey }, (m) => {
  if (m.t === "view") hostView = m.v;
  if (m.t === "players") hostView = { ...hostView, players: m.players, playerCount: m.playerCount };
  if (m.t === "error") fail.push(`host: ${m.message}`);
  if (m.t === "view" && m.v.phase === "finished") finished();
});

const stats = { answers: 0, duplicates: 0, dropped: 0, rejoined: 0, bytes: 0, leaks: 0 };
const opened = new Map();
const delays = [];
const players = [];

async function phone(i) {
  const p = { i, token: null, view: null, asked: new Set(), ws: null };
  players.push(p);
  const listen = (m, ws, size) => {
    stats.bytes += size;
    if (m.t === "welcome") p.token = m.token;
    if (m.t === "needJoin") ws.send(JSON.stringify({ t: "join", name: `Phone ${i}`, avatar: i % 16, group: i % 2 }));
    if (m.t !== "view") return;
    p.view = m.v;
    const q = m.v.question;
    // The answer must never reach a phone before the reveal.
    if (q && m.v.phase !== "reveal" && ("answer" in q || "explanation" in q)) stats.leaks++;
    if (m.v.phase === "question" && q && !p.asked.has(q.id)) {
      p.asked.add(q.id);
      const now = performance.now();
      if (!opened.has(q.id)) opened.set(q.id, now);
      delays.push(now - opened.get(q.id));
      if (!m.v.me.eligible) return;
      const c = Math.floor(Math.random() * q.options.length);
      setTimeout(() => {
        const text = JSON.stringify({ t: "answer", q: q.id, c });
        p.ws.send(text);
        stats.answers++;
        // An impatient guest taps again.
        if (i % 3 === 0) { p.ws.send(JSON.stringify({ t: "answer", q: q.id, c: (c + 1) % q.options.length })); stats.duplicates++; }
      }, 100 + Math.random() * 1800);
    }
    if (m.v.phase === "vote" && m.v.me.vote == null) ws.send(JSON.stringify({ t: "vote", c: i % 3 }));
    // One in ten phones loses its connection now and then.
    if (m.v.phase === "reveal" && i % 10 === 0 && Math.random() < 0.3 && !p.away) {
      p.away = true;
      const score = m.v.me.score;
      stats.dropped++;
      ws.terminate();
      setTimeout(async () => {
        p.ws = await open({ t: "hello", role: "player", token: p.token }, listen);
        await wait(400);
        check(p.view?.me.score >= score || p.view?.voided, `phone ${i} came back with a lower score`);
        stats.rejoined++;
        p.away = false;
      }, 300);
    }
  };
  p.ws = await open({ t: "hello", role: "player" }, listen);
}

console.log(`Game ${pin}: ${phones} phones joining ${server}`);
for (let i = 0; i < phones; i += 10) { await Promise.all(Array.from({ length: Math.min(10, phones - i) }, (_, k) => phone(i + k))); await wait(60); }
await wait(800);
check(hostView.playerCount === phones, `${hostView.playerCount} of ${phones} phones joined`);
host.send(JSON.stringify({ t: "host", cmd: { c: "settings", patch: { questionsPerRound: rounds, autoAdvance: true, timerScale: 0.5 } } }));
await wait(200);
host.send(JSON.stringify({ t: "host", cmd: { c: "start" } }));
const began = Date.now();
const late = setTimeout(() => { fail.push("the game never finished"); finished(); }, 25 * 60_000);
await over;
clearTimeout(late);
await wait(1000);

const results = new Map(hostView.players.map((p) => [p.name, p]));
check(results.size === phones, "some players are missing from the final results");
for (const p of players) {
  const r = results.get(`Phone ${p.i}`);
  check(r && p.view?.me.score === r.score, `phone ${p.i} shows ${p.view?.me.score}, the server says ${r?.score}`);
}
check(stats.leaks === 0, `${stats.leaks} early answers reached phones`);
check(delays.length > 0 && percentile(delays, 0.99) < 1500, "questions reached some phones more than 1.5 seconds late");
console.log({ minutes: +((Date.now() - began) / 60000).toFixed(1), questions: opened.size, ...stats, megabytesSent: +(stats.bytes / 1e6).toFixed(1),
  questionSpreadMs: { median: Math.round(percentile(delays, 0.5)), p99: Math.round(percentile(delays, 0.99)) }, winner: `${hostView.players[0].name}, ${hostView.players[0].score}` });
if (fail.length) { console.error(`\nFAILED\n- ${[...new Set(fail)].slice(0, 20).join("\n- ")}`); process.exit(1); }
console.log("Everything matched.");
process.exit(0);
