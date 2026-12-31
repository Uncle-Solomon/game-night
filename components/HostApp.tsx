"use client";

import { MotionConfig } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, Lock, LockOpen, MonitorPlay, Pause, Pencil, Play, RefreshCw, Smartphone, Upload, UserX, Volume2, VolumeX, WifiOff } from "lucide-react";
import { categoryById, ROUND_NAMES } from "@/shared/categories";
import type { HostCommand, HostView, Question, Segment, Settings } from "@/shared/types";
import { load, save } from "@/lib/storage";
import { msLeft, useClock, useRoom, type Room } from "@/lib/useRoom";
import { Avatar } from "./Avatar";
import { ANSWER, CategoryIcon, fmt, Notice, QR } from "./shared";

type Do = (cmd: HostCommand) => void;
type Tab = "players" | "questions" | "settings";

const PHASE: Record<HostView["phase"], string> = {
  lobby: "Waiting for players", roundIntro: "Round intro", vote: "Players are voting", category: "Category intro", read: "Reading the question", question: "Answers are open",
  reveal: "Answer shown", leaderboard: "Leaderboard", roundEnd: "Round over", podium: "Podium", awards: "Awards", finished: "Game over",
};
const NEXT: Record<HostView["phase"], string> = {
  lobby: "Start the game", roundIntro: "Skip ahead", vote: "Close the vote", category: "Go to the question", read: "Open the answers", question: "Reveal the answer",
  reveal: "Next", leaderboard: "Next category", roundEnd: "Continue", podium: "Show the awards", awards: "Finish", finished: "",
};

export function HostApp({ pin }: { pin: string }) {
  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // A remote opened from the QR code carries its key after the #, which is never sent to a web server.
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get("key");
    if (fromLink) {
      save(`host:${pin}`, fromLink);
      history.replaceState(null, "", window.location.pathname);
    }
    setKey(fromLink ?? load<string | null>(`host:${pin}`, null));
  }, [pin]);
  if (key === undefined) return null;
  if (!key) return <Notice title="This isn't your game" action={<Link href="/host" className="font-semibold text-adire">Host a new game</Link>}>To control game {pin}, open the remote link from the device that created it.</Notice>;
  return <Host pin={pin} hostKey={key} />;
}

function Host({ pin, hostKey }: { pin: string; hostKey: string }) {
  const room = useRoom<HostView>(pin, { hello: () => ({ t: "hello", role: "host", key: hostKey }) });
  const { view: v, status, error, send } = room;
  const [tab, setTab] = useState<Tab>("players");
  const [note, setNote] = useState("");
  const run: Do = (cmd) => { if (!send({ t: "host", cmd })) setNote("You're offline. Trying to reconnect."); };
  useEffect(() => { if (error) setNote(error.message); }, [error]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 5000); return () => clearTimeout(t); }, [note]);
  useRememberPlayed(v);

  const link = <Link href="/host" className="font-semibold text-adire">Host a new game</Link>;
  if (status === "missing") return <Notice title="That game has ended" action={link}>Game {pin} no longer exists. Games are deleted a day after they were last used.</Notice>;
  if (status === "closed") return <Notice title="Game closed" action={link}>Everyone has been disconnected and the scores are gone.</Notice>;
  if (status === "badkey") return <Notice title="This isn't your game" action={link}>Another device created game {pin}. Open the remote link from there.</Notice>;
  if (!v) return <Notice title="Connecting">Opening game {pin}.</Notice>;

  return (
    <MotionConfig reducedMotion="user">
      {status === "reconnecting" && <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-ink py-2 text-sm font-semibold text-white"><WifiOff className="size-4" aria-hidden /> Reconnecting. The game carries on without you.</div>}
      <main className="mx-auto grid w-full max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:px-8 lg:py-10">
        <section className="flex flex-col gap-3 lg:sticky lg:top-10 lg:self-start" aria-label="Remote control">
          <header className="flex items-baseline justify-between px-1"><h1 className="title text-[1.7rem]">Host remote</h1><span className="num font-medium text-muted">{v.playerCount} playing</span></header>
          <Remote v={v} room={room} run={run} />
          {v.phase === "lobby" && <Screens pin={pin} hostKey={hostKey} />}
          <Danger v={v} run={run} />
        </section>
        <section className="min-w-0">
          <div role="tablist" aria-label="Host tools" className="flex gap-1 rounded-2xl bg-line p-1">
            {(["players", "questions", "settings"] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`h-11 flex-1 rounded-xl font-semibold capitalize transition ${tab === t ? "bg-white shadow-sm" : "text-muted"}`}>{t}</button>
            ))}
          </div>
          <div role="tabpanel" className="mt-4">
            {tab === "players" ? <Players v={v} run={run} /> : tab === "questions" ? <Questions v={v} run={run} say={setNote} /> : <SettingsPanel v={v} run={run} />}
          </div>
        </section>
      </main>
      {note && <div role="alert" className="fixed inset-x-4 bottom-5 z-40 mx-auto max-w-md rounded-2xl bg-ink px-5 py-4 text-center font-medium text-white shadow-xl">{note}</div>}
    </MotionConfig>
  );
}

/** Keeps a list of questions this host has already used, so the next game night gets new ones. */
function useRememberPlayed(v: HostView | null) {
  const done = v && ["podium", "awards", "finished"].includes(v.phase);
  const game = v?.gameNumber;
  useEffect(() => {
    if (!v || !done) return;
    const played = v.plan.flatMap((s, i) => (i < v.position.segment ? s.questions : i === v.position.segment ? s.questions.slice(0, v.position.question + 1) : [])).map((q) => q.id);
    save("played", [...new Set([...load<string[]>("played", []), ...played])].slice(-450));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, game]);
}

const card = "rounded-[1.6rem] bg-white p-5";
const pill = "flex h-14 items-center justify-center gap-2 rounded-[1.1rem] bg-white font-semibold transition active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100";

function Remote({ v, room, run }: { v: HostView; room: Room<HostView>; run: Do }) {
  const timed = v.deadline != null || v.paused;
  const left = msLeft(v, useClock(room, timed && !v.paused, 200));
  const q = v.question;
  const early = v.phase === "question" && v.answered < v.expected;
  const next: Do = () => run(v.phase === "question" ? { c: "reveal" } : { c: "next" });
  return (
    <>
      <div className={card}>
        <div className="flex justify-between text-[15px] font-medium text-muted">
          <span>{PHASE[v.phase]}</span>
          <span className="num">{v.phase === "lobby" ? `Game ${v.pin}` : ["podium", "awards", "finished"].includes(v.phase) ? "" : `Round ${v.round}${q ? `, ${q.number} of ${q.total}` : ""}`}</span>
        </div>
        {q ? (
          <>
            {q.media && q.type === "emoji" && <div className="mt-2 text-3xl">{q.media}</div>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {q.type === "flag" && <img src={q.media} alt="" className="mt-2 h-14 rounded-md ring-1 ring-line" />}
            <p className="mt-2 text-[19px] leading-snug font-semibold tracking-tight">{q.question}</p>
            {q.clues && <p className="mt-1 text-[15px] leading-snug text-muted">{q.clues.join(" ")}</p>}
            <p className="mt-3 flex items-center gap-3 text-[17px] font-medium"><span className={`flex size-8 flex-none items-center justify-center rounded-[10px] font-bold ${ANSWER[q.answer!].bg} ${ANSWER[q.answer!].text}`}>{ANSWER[q.answer!].letter}</span>{q.options![q.answer!]}</p>
            <p className="mt-2 text-sm leading-snug text-muted">{v.phase === "reveal" ? q.explanation : "Only you can see the answer, so keep this screen to yourself."}</p>
          </>
        ) : (
          <p className="mt-2 text-[19px] leading-snug font-semibold tracking-tight">{
            v.phase === "lobby" ? (v.playerCount ? "Start when everyone's in." : "Put the TV screen up, and let people scan the code.")
            : v.phase === "vote" ? v.voteOptions?.map((id, i) => `${categoryById(id).name} ${v.voteCounts?.[i] ?? 0}`).join(", ")
            : v.phase === "finished" ? `${v.players[0]?.name ?? "Nobody"} won with ${fmt(v.players[0]?.score ?? 0)} points.`
            : v.segment ? (v.segment.kind === "comeback" ? "Comeback Challenge" : v.segment.kind === "tiebreak" ? "Sudden Death" : v.segment.kind === "lightning" ? "Lightning Round" : v.segment.kind === "vote" && !v.voteResult ? "Audience vote" : categoryById(v.segment.category).name) : ROUND_NAMES[v.round].name}</p>
        )}
      </div>
      {v.phase !== "lobby" && v.phase !== "finished" && (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[1.4rem] bg-white px-5 py-3.5"><div className="num text-[2.1rem] leading-tight font-bold tracking-tighter">{left != null ? Math.ceil(left / 1000) : "–"}</div><div className="text-sm text-muted">{v.paused ? "seconds left, paused" : left != null ? "seconds left" : "waiting for you"}</div></div>
          <div className="rounded-[1.4rem] bg-white px-5 py-3.5"><div className="num text-[2.1rem] leading-tight font-bold tracking-tighter">{v.phase === "question" || v.phase === "reveal" || v.phase === "vote" ? v.answered : "–"}</div><div className="num text-sm text-muted">of {v.expected} {v.phase === "vote" ? "voted" : "answered"}</div></div>
        </div>
      )}
      {v.phase === "finished" ? (
        <>
          <button onClick={() => run({ c: "restart" })} className="flex h-17 items-center justify-center gap-2 rounded-[1.5rem] bg-ink text-xl font-semibold text-white"><RefreshCw className="size-5" aria-hidden /> New game, new questions</button>
          <button onClick={() => exportCsv(v)} className={pill}><Download className="size-5" aria-hidden /> Download the results</button>
        </>
      ) : (
        <button onClick={() => next({ c: "next" })} disabled={v.paused || (v.phase === "lobby" && !v.playerCount)} className="h-17 rounded-[1.5rem] bg-ink text-xl font-semibold tracking-tight text-white transition active:scale-[0.98] disabled:opacity-40">{NEXT[v.phase]}{early && v.answered > 0 ? " now" : ""}</button>
      )}
      {v.phase !== "lobby" && v.phase !== "finished" && (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            <button className={pill} disabled={!timed} onClick={() => run({ c: v.paused ? "resume" : "pause" })}>{v.paused ? <Play className="size-5" aria-hidden /> : <Pause className="size-5" aria-hidden />}{v.paused ? "Resume" : "Pause"}</button>
            <button className={pill} disabled={v.phase !== "question"} onClick={() => run({ c: "addTime", seconds: 10 })}>+10 sec</button>
            <button className={pill} disabled={v.phase !== "question" && v.phase !== "read"} onClick={() => run({ c: "skipQuestion" })}>Skip</button>
          </div>
          {v.phase === "reveal" && (
            <div className={`rounded-[1.4rem] p-4 ${v.varCount && !v.voided ? "bg-gold" : "bg-white"}`}>
              <p className="num font-semibold">{v.voided ? "This question doesn't count." : v.varCount ? `${v.varCount} ${v.varCount === 1 ? "player wants" : "players want"} a VAR check` : "Is someone arguing?"}</p>
              {!v.voided && <div className="mt-3 grid grid-cols-2 gap-2"><button className="h-12 rounded-xl bg-ink font-semibold text-white" onClick={() => run({ c: "showVar" })}>{v.varShown ? "Hide the check" : "Show the check"}</button><button className={`h-12 rounded-xl font-semibold ${v.varCount ? "bg-white" : "bg-ground"}`} onClick={() => run({ c: "void" })}>Void it</button></div>}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2.5">
            <button className={pill} onClick={() => run({ c: "toggleBoard" })}>{v.boardVisible ? "Hide scores" : "Scores"}</button>
            <Confirm className={pill} ask="Sure?" onYes={() => run({ c: "skipSegment" })}>Skip category</Confirm>
            <Confirm className={pill} ask="Sure?" onYes={() => run({ c: "skipRound" })}>Skip round</Confirm>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        <button className={pill} aria-pressed={v.locked} onClick={() => run({ c: "lock", on: !v.locked })}>{v.locked ? <Lock className="size-5" aria-hidden /> : <LockOpen className="size-5" aria-hidden />}{v.locked ? "Doors closed" : "Doors open"}</button>
        <button className={pill} aria-pressed={v.tvMuted} onClick={() => run({ c: "toggleMute" })}>{v.tvMuted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}{v.tvMuted ? "TV muted" : "TV sound on"}</button>
      </div>
    </>
  );
}

/** First tap asks, second tap does it. */
function Confirm({ children, ask, onYes, className }: { children: React.ReactNode; ask: string; onYes: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => { if (!asking) return; const t = setTimeout(() => setAsking(false), 3000); return () => clearTimeout(t); }, [asking]);
  return <button className={`${className} ${asking ? "!bg-zobo !text-white" : ""}`} onClick={() => { if (asking) onYes(); setAsking(!asking); }}>{asking ? ask : children}</button>;
}

function Screens({ pin, hostKey }: { pin: string; hostKey: string }) {
  const [origin, setOrigin] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <div className={`${card} space-y-3`}>
      <a href={`/tv/${pin}`} target="_blank" className="flex items-center gap-3 font-semibold text-adire"><MonitorPlay className="size-5" aria-hidden /> Open the TV screen <ExternalLink className="size-4" aria-hidden /></a>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-3 text-left font-semibold text-adire"><Smartphone className="size-5 flex-none" aria-hidden /> Use your phone as the remote</button>
      {open && origin && (
        <div className="flex items-center gap-4"><QR text={`${origin}/host/${pin}#key=${hostKey}`} className="size-32 flex-none" /><p className="text-sm leading-snug text-muted">Scan this with your own phone. Anyone who scans it can run the game, so don't show it on the TV.</p></div>
      )}
      <p className="text-sm text-muted">Players join at <span className="num font-medium text-ink">{origin.replace(/^https?:\/\//, "")}/play/{pin}</span></p>
    </div>
  );
}

function Danger({ v, run }: { v: HostView; run: Do }) {
  const cls = "h-11 rounded-xl px-3 font-semibold text-zobo";
  return (
    <div className="flex flex-wrap justify-between px-1">
      {v.phase !== "lobby" && v.phase !== "finished" && <Confirm className={cls} ask="Tap again to end" onYes={() => run({ c: "end" })}>End the game</Confirm>}
      {v.phase !== "lobby" && v.phase !== "finished" && <Confirm className={cls} ask="Tap again to reset" onYes={() => run({ c: "resetScores" })}>Reset scores</Confirm>}
      {(v.phase === "lobby" || v.phase === "finished") && <Confirm className={cls} ask="Tap again: this deletes the game" onYes={() => run({ c: "close" })}>Close this game</Confirm>}
    </div>
  );
}

function exportCsv(v: HostView) {
  // A leading = + - or @ would run as a formula when the file is opened in a spreadsheet.
  const cell = (x: unknown) => `"${String(x ?? "").replace(/^([=+\-@\t])/, "'$1").replace(/"/g, '""')}"`;
  const head = ["Rank", "Name", "Side", "Score", "Round 1", "Round 2", "Round 3", "Correct", "Answered", "Best streak", "Average seconds"];
  const rows = (v.results ?? []).map((r) => [r.rank, r.name, r.group, r.score, r.round1, r.round2, r.round3, r.correct, r.answered, r.bestStreak, r.averageSeconds]);
  const awards = (v.awards ?? []).map((a) => [a.title, a.name, a.detail]);
  const text = [head, ...rows, [], ["Award", "Winner", "Why"], ...awards].map((r) => r.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" }));
  a.download = `big-brain-owambe-${v.pin}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ───────────────────────── players ─────────────────────────

function Players({ v, run }: { v: HostView; run: Do }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const bots = v.players.filter((p) => p.bot).length;
  return (
    <div className="space-y-4">
      <div className={card}>
        {!v.players.length && <p className="text-muted">Nobody's here yet. People appear as they join.</p>}
        <ul className="divide-y divide-line">
          {v.players.map((p) => (
            <li key={p.id} className="flex min-h-15 items-center gap-3 py-2">
              {v.phase !== "lobby" && <span className="num w-7 text-muted">{p.rank}</span>}
              <Avatar id={p.avatar} className={`size-10 ${p.connected ? "" : "opacity-40"}`} />
              {editing === p.id ? (
                <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); run({ c: "rename", id: p.id, name }); setEditing(null); }}>
                  <input autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} aria-label={`New name for ${p.name}`} className="h-10 min-w-0 flex-1 rounded-lg bg-ground px-3 font-semibold" /><button className="font-semibold text-adire">Save</button>
                </form>
              ) : (
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold tracking-tight">{p.name}</span><span className="block truncate text-sm text-muted">{[p.bot && "Simulated", !p.connected && "Disconnected", p.group != null && v.groups[p.group]?.name].filter(Boolean).join(", ")}</span></span>
              )}
              {v.phase !== "lobby" && <span className="num font-semibold">{fmt(p.score)}</span>}
              {v.groupMode === "teams" && v.phase === "lobby" && (
                <select aria-label={`Team for ${p.name}`} value={p.group ?? ""} onChange={(e) => run({ c: "setGroup", id: p.id, group: +e.target.value })} className="h-10 max-w-28 rounded-lg bg-ground px-2 text-sm font-medium">{v.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              )}
              <button aria-label={`Rename ${p.name}`} className="p-2 text-muted" onClick={() => { setEditing(p.id); setName(p.name); }}><Pencil className="size-4.5" /></button>
              <Confirm className="rounded-lg p-2 text-sm font-semibold text-muted" ask="Remove?" onYes={() => run({ c: "kick", id: p.id })}><UserX className="size-4.5" aria-label={`Remove ${p.name}`} /></Confirm>
            </li>
          ))}
        </ul>
      </div>
      <div className={card}>
        <h2 className="title text-lg">Practise with simulated players</h2>
        <p className="mt-1 text-[15px] text-muted">They join, vote, answer and react like real people. Remove them before your guests arrive.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[5, 20, 50].map((n) => <button key={n} onClick={() => run({ c: "bots", n })} className="h-11 rounded-xl bg-ground px-4 font-semibold">Add {n}</button>)}
          {bots > 0 && <button onClick={() => run({ c: "removeBots" })} className="num h-11 rounded-xl px-4 font-semibold text-zobo">Remove all {bots}</button>}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── questions ─────────────────────────

const KIND: Partial<Record<Segment["kind"], string>> = { vote: "Audience vote", mystery: "Mystery", lightning: "Lightning Round", comeback: "Comeback Challenge", finale: "Final, double points", tiebreak: "Sudden Death" };

function Questions({ v, run, say }: { v: HostView; run: Do; say: (s: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [show, setShow] = useState(false);
  const inLobby = v.phase === "lobby";
  async function read(f: File | undefined) {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      run({ c: "import", questions: Array.isArray(data) ? data : data.questions });
    } catch {
      say("That file isn't valid JSON. Use the example as a starting point.");
    }
    if (file.current) file.current.value = "";
  }
  const example = () => {
    const a = document.createElement("a");
    const list = [
      { question: "Who is always last to arrive at family parties?", options: ["Uncle Femi", "Auntie Abena", "Cousin Kojo", "Grandma"], answer: 0, explanation: "He said he was on his way at 2 p.m.", round: 1, time: 15 },
      { question: "Our family WhatsApp group has more than 100 unread messages.", options: ["True", "False"], answer: 0, explanation: "It always does.", round: 2, time: 10 },
    ];
    a.href = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: "application/json" }));
    a.download = "house-questions-example.json";
    a.click();
  };
  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <p className="mr-auto text-[15px] text-muted">{v.bankSize} questions in the bank{v.customCount ? `, plus ${v.customCount} of yours` : ""}.</p>
        <button onClick={() => setShow(!show)} aria-pressed={show} className="h-11 rounded-xl bg-ground px-4 font-semibold">{show ? "Hide the answers" : "Show the answers"}</button>
        {inLobby && <Confirm className="h-11 rounded-xl bg-ground px-4 font-semibold" ask="Replace them all?" onYes={() => run({ c: "reshuffle" })}>Shuffle all</Confirm>}
        {inLobby && <button onClick={() => file.current?.click()} className="flex h-11 items-center gap-2 rounded-xl bg-ground px-4 font-semibold"><Upload className="size-4.5" aria-hidden /> Add your own</button>}
        {inLobby && <button onClick={example} className="h-11 px-2 font-semibold text-adire">Example file</button>}
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
      </div>
      {v.plan.map((s, si) => (
        <section key={si} className={card}>
          <div className="flex items-center gap-3">{s.category && <CategoryIcon id={s.category} className="size-6 flex-none" />}
            <h2 className="title min-w-0 flex-1 text-lg">{s.category ? categoryById(s.category).name : "The room decides"}</h2><span className="text-right text-sm font-medium text-muted">Round {s.round}{KIND[s.kind] ? `, ${KIND[s.kind]}` : ""}</span></div>
          {(s.choices ?? [{ category: s.category, questions: s.questions }]).map((c, ci) => (
            <div key={ci}>
              {s.choices && <h3 className="mt-4 font-semibold">If they pick {categoryById(c.category).name}</h3>}
              <ol className="mt-1 divide-y divide-line">
                {c.questions.map((q, qi) => (
                  <Item key={q.id} q={q} show={show} past={!inLobby && (si < v.position.segment || (si === v.position.segment && qi <= v.position.question))}
                    onSwap={() => run({ c: "swap", segment: si, question: qi, choice: s.choices ? ci : undefined })} onSave={(patch) => run({ c: "edit", id: q.id, patch })} />
                ))}
              </ol>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Item({ q, show, past, onSwap, onSave }: { q: Question; show: boolean; past: boolean; onSwap: () => void; onSave: (p: Pick<Question, "question" | "options" | "answer" | "explanation">) => void }) {
  const [edit, setEdit] = useState<Pick<Question, "question" | "options" | "answer" | "explanation"> | null>(null);
  if (edit) {
    const input = "w-full rounded-xl bg-ground px-3 py-2.5";
    return (
      <li className="space-y-2 py-4">
        <textarea aria-label="Question" rows={2} value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} className={`${input} font-semibold`} />
        {edit.options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="radio" name={`right-${q.id}`} aria-label={`Answer ${ANSWER[i].letter} is correct`} checked={edit.answer === i} onChange={() => setEdit({ ...edit, answer: i })} className="size-5 accent-palm" />
            <input aria-label={`Answer ${ANSWER[i].letter}`} value={o} onChange={(e) => setEdit({ ...edit, options: edit.options.map((x, j) => (j === i ? e.target.value : x)) })} className={input} />
          </div>
        ))}
        <textarea aria-label="Explanation" rows={2} value={edit.explanation} onChange={(e) => setEdit({ ...edit, explanation: e.target.value })} className={input} />
        <div className="flex gap-2"><button onClick={() => { onSave(edit); setEdit(null); }} className="h-11 rounded-xl bg-ink px-5 font-semibold text-white">Save</button><button onClick={() => setEdit(null)} className="h-11 px-3 font-semibold text-muted">Cancel</button></div>
      </li>
    );
  }
  return (
    <li className={`flex items-start gap-3 py-3 ${past ? "opacity-45" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium">{q.type === "emoji" ? q.media : q.type === "flag" ? "Flag question" : q.clues ? q.clues.join(" ") : q.question}</p>
        {show && <p className="mt-1 text-[15px] text-palm">{q.options[q.answer]}{q.reference && <span className="text-muted">, {q.reference}</span>}</p>}
      </div>
      {!past && <><button onClick={onSwap} aria-label="Swap for another question" className="p-2 text-muted"><RefreshCw className="size-4.5" /></button>
        <button onClick={() => setEdit({ question: q.question, options: [...q.options], answer: q.answer, explanation: q.explanation })} aria-label="Edit this question" className="p-2 text-muted"><Pencil className="size-4.5" /></button></>}
    </li>
  );
}

// ───────────────────────── settings ─────────────────────────

function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-3 text-left disabled:opacity-45">
      <span className="flex-1"><span className="block font-medium">{label}</span>{hint && <span className="block text-sm leading-snug text-muted">{hint}</span>}</span>
      <span className={`h-8 w-13 flex-none rounded-full p-1 transition ${on ? "bg-palm" : "bg-line"}`}><span className={`block size-6 rounded-full bg-white shadow transition ${on ? "translate-x-5" : ""}`} /></span>
    </button>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="py-3"><div className="font-medium">{label}</div>
      <div className="mt-2 flex flex-wrap gap-2">{options.map(([v, text]) => <button key={String(v)} aria-pressed={v === value} disabled={disabled} onClick={() => onChange(v)} className={`num h-11 min-w-11 rounded-xl px-4 font-semibold disabled:opacity-45 ${v === value ? "bg-ink text-white" : "bg-ground"}`}>{text}</button>)}</div></div>
  );
}

function SettingsPanel({ v, run }: { v: HostView; run: Do }) {
  const s = v.settings;
  const fixed = v.phase !== "lobby";
  const set = (patch: Partial<Settings>) => run({ c: "settings", patch });
  const [teams, setTeams] = useState(s.teamNames.join(", "));
  const minutes = useMemo(() => {
    const quick = s.lightning && s.questionsPerRound >= 4 ? Math.min(6, Math.floor(s.questionsPerRound / 2)) : 0;
    const normal = s.questionsPerRound * 3 - quick;
    const sections = Math.ceil(s.questionsPerRound / s.questionsPerCategory) * 3;
    return Math.round((normal * (17 * s.timerScale + 14) + quick * (8 * s.timerScale + 4) + sections * 14 + 240) / 60 / 5) * 5;
  }, [s]);
  return (
    <div className="space-y-4">
      {fixed && <p className={`${card} text-[15px] text-muted`}>The game is running, so only the timers, power-ups and pace can change.</p>}
      <div className={`${card} divide-y divide-line`}>
        <Choice label="Questions per round" value={s.questionsPerRound} disabled={fixed} options={[6, 9, 12, 15, 18].map((n) => [n, String(n)])} onChange={(n) => set({ questionsPerRound: n })} />
        <Choice label="Questions per category" value={s.questionsPerCategory} disabled={fixed} options={[2, 3, 4, 6].map((n) => [n, String(n)])} onChange={(n) => set({ questionsPerCategory: n })} />
        <Choice label="Difficulty" value={s.difficulty} disabled={fixed} options={[["easy", "Easy"], ["standard", "Standard"], ["hard", "Hard"]]} onChange={(d) => set({ difficulty: d })} />
        <Choice label="Time to answer" value={s.timerScale} options={[[0.75, "Quick"], [1, "Standard"], [1.5, "Relaxed"]]} onChange={(n) => set({ timerScale: n })} />
        <p className="num py-3 text-[15px] text-muted">About {minutes} minutes from start to podium, plus arguments.</p>
      </div>
      <div className={`${card} divide-y divide-line`}>
        <Toggle label="Run by itself" hint="Moves on after each answer and leaderboard without you tapping Next." on={s.autoAdvance} onChange={(b) => set({ autoAdvance: b })} />
        <Toggle label="Leaderboard after every category" on={s.leaderboards} onChange={(b) => set({ leaderboards: b })} />
        <Toggle label="Audience vote" hint="Players choose one category in rounds 2 and 3." disabled={fixed} on={s.audienceVote} onChange={(b) => set({ audienceVote: b })} />
        <Toggle label="Mystery Category" disabled={fixed} on={s.mystery} onChange={(b) => set({ mystery: b })} />
        <Toggle label="Lightning Round" hint="Six quick questions to finish round 2." disabled={fixed} on={s.lightning} onChange={(b) => set({ lightning: b })} />
        <Toggle label="Comeback Challenge" hint="The bottom half gets a bonus question before round 3." disabled={fixed} on={s.comeback} onChange={(b) => set({ comeback: b })} />
      </div>
      <div className={`${card} divide-y divide-line`}>
        <Toggle label="50/50" hint="Removes two wrong answers. Once a round." on={s.powerups.fifty} onChange={(b) => set({ powerups: { ...s.powerups, fifty: b } })} />
        <Toggle label="Double or Nothing" hint="Risk your points on the next question. Once a round." on={s.powerups.double} onChange={(b) => set({ powerups: { ...s.powerups, double: b } })} />
        <Toggle label="Second Chance" hint="One more try after a wrong answer, for half points. Once a game." on={s.powerups.second} onChange={(b) => set({ powerups: { ...s.powerups, second: b } })} />
      </div>
      <div className={card}>
        <Choice label="Sides" value={s.groupMode} disabled={fixed} options={[["none", "Everyone for themselves"], ["countries", "Nigeria v Ghana"], ["teams", "Teams"]]} onChange={(m) => set({ groupMode: m })} />
        {s.groupMode === "teams" && !fixed && (
          <form className="flex gap-2 pb-2" onSubmit={(e) => { e.preventDefault(); set({ teamNames: teams.split(",") }); }}>
            <input aria-label="Team names, separated by commas" value={teams} onChange={(e) => setTeams(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl bg-ground px-3" /><button className="h-11 rounded-xl bg-ink px-4 font-semibold text-white">Save</button>
          </form>
        )}
        <p className="text-sm text-muted">Sides are scored on their average, so a small side can still win. Individual scores count either way.</p>
      </div>
      <fieldset disabled={fixed} className={`${card} disabled:opacity-45`}>
        <legend className="sr-only">Categories</legend><div className="flex items-baseline justify-between"><h2 className="font-medium">Categories</h2><span className="num text-sm text-muted">{s.categories.length} of {v.categories.length} on</span></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {v.categories.map((id) => {
            const on = s.categories.includes(id);
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => set({ categories: on ? s.categories.filter((c) => c !== id) : [...s.categories, id] })} className={`flex min-h-12 items-center gap-3 rounded-xl px-4 text-left font-medium ${on ? "bg-ink text-white" : "bg-ground text-muted"}`}><CategoryIcon id={id} className="size-5 flex-none" />{categoryById(id).name}</button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
