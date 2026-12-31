"use client";

import confetti from "canvas-confetti";
import { AnimatePresence, LayoutGroup, motion, MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Crown, Flame, Maximize, Pause, Volume2, VolumeX, Zap } from "lucide-react";
import { categoryById, CATEGORIES, ROUND_NAMES, SHOUTS } from "@/shared/categories";
import type { PublicPlayer, TvView } from "@/shared/types";
import { load, save } from "@/lib/storage";
import { sound, type Loop } from "@/lib/sound";
import { msLeft, useClock, useRoom, type Room, type Shout } from "@/lib/useRoom";
import { Avatar } from "./Avatar";
import { ANSWER, CategoryIcon, fmt, GROUP_COLORS, Notice, ordinal, QR, RollingNumber } from "./shared";

type R = Room<TvView>;
const isDark = (v: TvView) => v.phase === "podium" || (v.round === 3 && !["lobby", "awards", "finished"].includes(v.phase));

export function TvApp({ pin }: { pin: string }) {
  const [shouts, setShouts] = useState<Shout[]>([]);
  const [ready, setReady] = useState(false);
  const onShout = useCallback((s: Shout) => {
    sound.play("shout");
    setShouts((list) => [...list.slice(-24), s]);
    setTimeout(() => setShouts((list) => list.filter((x) => x.key !== s.key)), 3600);
  }, []);
  const room = useRoom<TvView>(pin, { hello: () => ({ t: "hello", role: "tv" }), onShout });
  const { view: v, status } = room;

  if (status === "missing") return <Notice title="No game here">There is no game with the PIN {pin}. Create one from the host page.</Notice>;
  if (status === "closed") return <Notice title="That's all, folks">The host has closed this game.</Notice>;

  return (
    <MotionConfig reducedMotion="user">
      <div className={`tv relative h-dvh w-screen overflow-hidden transition-colors duration-700 ${v && isDark(v) ? "bg-night text-white" : "bg-ground text-ink"}`}>
        <div className="absolute top-1/2 left-1/2 h-[56.25rem] w-[100rem] -translate-x-1/2 -translate-y-1/2">
          {v && <Show v={v} room={room} pin={pin} />}
          <Shouting list={shouts} />
        </div>
        {v?.paused && <Overlay><Pause className="size-24" aria-hidden /><div className="display mt-6 text-8xl">Paused</div></Overlay>}
        {status === "reconnecting" && <div role="status" className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-ink px-6 py-3 text-xl font-semibold text-white">Reconnecting</div>}
        {!ready && <Curtain pin={pin} onStart={() => setReady(true)} />}
        {v && ready && <Controls hostMuted={v.tvMuted} />}
      </div>
    </MotionConfig>
  );
}

const Overlay = ({ children }: { children: React.ReactNode }) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-night/85 text-white">{children}</motion.div>
);

/** Browsers block sound until someone clicks, so the show begins with a button. */
function Curtain({ pin, onStart }: { pin: string; onStart: () => void }) {
  const start = () => {
    sound.unlock();
    sound.play("fanfare");
    if (window.top === window) document.documentElement.requestFullscreen?.().catch(() => {});
    onStart();
  };
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-ground text-ink">
      <motion.div className="flex -space-x-6" aria-hidden initial="a" animate="b" transition={{ staggerChildren: 0.08 }}>
        {[2, 1, 0, 5, 7, 10, 14].map((id) => (
          <motion.div key={id} variants={{ a: { y: 80, opacity: 0 }, b: { y: 0, opacity: 1 } }} transition={{ type: "spring", bounce: 0.5 }}><Avatar id={id} className="size-32 ring-8 ring-ground" /></motion.div>
        ))}
      </motion.div>
      <h1 className="display mt-10 text-[8.5rem]">Big Brain Owambe</h1>
      <button autoFocus onClick={start} className="mt-12 rounded-full bg-ink px-14 py-7 text-4xl font-semibold tracking-tight text-white">Open the show</button>
      <p className="num mt-6 text-2xl text-muted">Game {pin}. This turns on sound and fills the screen.</p>
    </div>
  );
}

function Controls({ hostMuted }: { hostMuted: boolean }) {
  const [vol, setVol] = useState({ fx: 0.8, music: 0.45, muted: false });
  const [seen, setSeen] = useState(true);
  useEffect(() => setVol(load("volume", { fx: 0.8, music: 0.45, muted: false })), []);
  useEffect(() => {
    sound.set({ ...vol, muted: vol.muted || hostMuted });
    save("volume", vol);
  }, [vol, hostMuted]);
  useEffect(() => {
    let t = setTimeout(() => setSeen(false), 4000);
    const show = () => { setSeen(true); clearTimeout(t); t = setTimeout(() => setSeen(false), 3000); };
    window.addEventListener("pointermove", show);
    window.addEventListener("keydown", show);
    return () => { clearTimeout(t); window.removeEventListener("pointermove", show); window.removeEventListener("keydown", show); };
  }, []);
  const muted = vol.muted || hostMuted;
  return (
    <div className={`absolute top-6 right-6 z-40 flex items-center gap-5 rounded-full bg-white px-6 py-3 text-lg font-medium text-ink shadow-lg transition-opacity duration-300 focus-within:opacity-100 ${seen ? "opacity-100" : "opacity-0"}`}>
      <button aria-label={muted ? "Turn sound on" : "Mute"} onClick={() => setVol((x) => ({ ...x, muted: !x.muted }))} className="p-1">{muted ? <VolumeX className="size-7" /> : <Volume2 className="size-7" />}</button>
      {(["fx", "music"] as const).map((k) => (
        <label key={k} className="flex items-center gap-3">{k === "fx" ? "Effects" : "Music"}
          <input type="range" min={0} max={1} step={0.05} value={vol[k]} onChange={(e) => setVol((x) => ({ ...x, [k]: +e.target.value }))} className="w-28 accent-ink" /></label>
      ))}
      <button aria-label="Fill the screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} className="p-1"><Maximize className="size-6" /></button>
    </div>
  );
}

function Shouting({ list }: { list: Shout[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      <AnimatePresence>
        {list.map((s) => {
          const x = 4 + ((s.key * 37) % 84);
          const text = SHOUTS[s.s];
          return (
            <motion.div key={s.key} className="absolute bottom-0 flex flex-col items-center gap-2" style={{ left: `${x}%` }}
              initial={{ y: 120, opacity: 0, scale: 0.6, rotate: (s.key % 5) * 4 - 8 }} animate={{ y: "-34rem", opacity: [0, 1, 1, 0], scale: 1 }} transition={{ duration: 3.4, ease: "easeOut" }}>
              <div className={s.s < 4 ? "text-7xl" : "rounded-3xl bg-gold px-6 py-3 text-3xl font-bold tracking-tight text-ink"}>{text}</div>
              <div className="flex items-center gap-2 rounded-full bg-ink py-1 pr-4 pl-1 text-lg font-semibold text-white"><Avatar id={s.avatar} className="size-8" />{s.name}</div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────── what is on stage ─────────────────────────

function Show({ v, room, pin }: { v: TvView; room: R; pin: string }) {
  useSoundtrack(v);
  const q = v.question;
  const board = v.boardVisible && !["leaderboard", "roundEnd", "podium", "awards", "finished", "lobby"].includes(v.phase);
  const key = board ? "board" : v.phase === "read" || v.phase === "question" || v.phase === "reveal" ? `q-${q?.id}` : `${v.phase}-${v.round}-${v.segment?.index ?? 0}-${v.segment?.category ?? ""}-${v.gameNumber}`;
  return (
    <AnimatePresence mode="wait">
      <motion.div key={key} className="absolute inset-0 flex flex-col px-18 pt-14" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.35 }}>
        {board ? <Leaderboard v={v} title="The scores so far" /> : <Scene v={v} room={room} pin={pin} />}
      </motion.div>
    </AnimatePresence>
  );
}

function Scene({ v, room, pin }: { v: TvView; room: R; pin: string }) {
  switch (v.phase) {
    case "lobby": return <Lobby v={v} pin={pin} />;
    case "roundIntro": return <RoundIntro v={v} room={room} />;
    case "vote": return <Vote v={v} room={room} />;
    case "category": return <CategoryReveal v={v} />;
    case "read":
    case "question":
    case "reveal": return v.question && <Question v={v} room={room} />;
    case "leaderboard": return <Leaderboard v={v} />;
    case "roundEnd": return <RoundEnd v={v} />;
    case "podium": return <Podium v={v} room={room} />;
    case "awards": return <Awards v={v} />;
    case "finished": return <Finished v={v} />;
  }
}

/** Plays the right sounds as the show moves along. */
function useSoundtrack(v: TvView) {
  const before = useRef<{ phase: string; q?: string; count: number; voided: boolean }>({ phase: "", count: v.playerCount, voided: false });
  useEffect(() => {
    const b = before.current;
    const moved = b.phase !== v.phase || b.q !== v.question?.id;
    if (v.phase === "lobby" && v.playerCount > b.count) sound.play("join");
    if (moved && b.phase) {
      if (v.phase === "roundIntro") sound.play(v.round === 3 ? "champion" : "fanfare");
      if (v.phase === "category" || v.phase === "vote") sound.play("whoosh");
      if (v.phase === "read") sound.play("pop");
      if (v.phase === "question") sound.play("open");
      if (v.phase === "reveal") sound.play((v.question?.counts?.[v.question.answer!] ?? 0) > 0 ? "correct" : "wrong");
      if (v.phase === "leaderboard" || v.phase === "roundEnd") { sound.play("board"); setTimeout(() => sound.play("climb"), 1300); }
      if (v.phase === "awards") sound.play("fanfare");
    }
    if (v.voided && !b.voided) sound.play("void");
    before.current = { phase: v.phase, q: v.question?.id, count: v.playerCount, voided: v.voided };
  }, [v.phase, v.question?.id, v.question?.answer, v.question?.counts, v.playerCount, v.round, v.voided]);

  const loop: Loop = v.paused ? null : v.phase === "question" ? (v.round === 3 ? "final" : "question") : ["lobby", "awards", "finished", "vote"].includes(v.phase) ? "lobby" : null;
  useEffect(() => sound.setLoop(loop), [loop]);
  useEffect(() => () => sound.setLoop(null), []);
}

const soft = (v: TvView) => (isDark(v) ? "text-mist" : "text-muted");

function Lobby({ v, pin }: { v: TvView; pin: string }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const n = v.players.length;
  const [cols, face, text] = n <= 9 ? ["grid-cols-3", "size-23", "text-2xl"] : n <= 16 ? ["grid-cols-4", "size-18", "text-xl"] : n <= 28 ? ["grid-cols-7", "size-16", "text-[1.05rem]"] : ["grid-cols-9", "size-12", "text-[0.92rem]"];
  const crowded = n > 16;
  // Newest first, so everyone sees themselves arrive.
  const recent = [...v.players].reverse().slice(0, 54);
  return (
    <div className="flex h-full gap-22 pt-4 pb-16">
      <div className="flex w-[31rem] flex-none flex-col">
        <div className="size-[31rem] rounded-[2.5rem] bg-white p-10">{origin && <QR text={`${origin}/play/${pin}`} className="size-full" />}</div>
        <div className="mt-8 text-[1.6rem] font-medium text-muted">Scan, or enter this PIN</div>
        <div className="display num mt-2 text-[6.75rem]">{pin.slice(0, 3)} {pin.slice(3)}</div>
        <div className="mt-3 text-[1.6rem] font-medium text-muted">at {origin.replace(/^https?:\/\//, "")}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className={`display ${crowded ? "text-[6rem]" : "text-[7.6rem] leading-[0.92]"}`}>Big Brain Owambe</h1>
        <p className="num mt-6 text-[2.1rem] font-medium tracking-tight text-muted">
          {n === 0 ? "Get your phone out. First one in gets bragging rights." : `${n} ${n === 1 ? "player" : "players"} in. ${v.locked ? "The doors are closed." : "Room for more."}${n > 54 ? " Showing the latest 54." : ""}`}
        </p>
        <ul className={`mt-auto grid ${cols} ${crowded ? "gap-x-3 gap-y-3.5" : "gap-x-4 gap-y-6"}`}>
          <AnimatePresence>
            {recent.map((p) => (
              <motion.li key={p.id} layout initial={{ scale: 0, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: "spring", bounce: 0.45 }} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
                <span className="relative"><Avatar id={p.avatar} className={`${face} ${p.connected ? "" : "opacity-40"}`} />
                  {p.group != null && <span className="absolute right-0 bottom-0 size-[28%] rounded-full border-[0.2rem] border-ground" style={{ background: GROUP_COLORS[p.group] }} />}</span>
                <span className={`${text} w-full leading-[1.12] font-semibold tracking-tight ${crowded ? "line-clamp-2 min-h-[2.2em]" : "truncate"}`}>{p.name}</span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {v.groupMode !== "none" && n > 0 && (
          <div className="mt-8 flex gap-8 text-xl font-semibold">{v.groups.map((g) => <span key={g.id} className="num flex items-center gap-2.5"><span className="size-4 rounded-full" style={{ background: GROUP_COLORS[g.id] }} />{g.name} {g.members}</span>)}</div>
        )}
      </div>
    </div>
  );
}

function RoundIntro({ v, room }: { v: TvView; room: R }) {
  const left = Math.ceil((msLeft(v, useClock(room, true, 200)) ?? 0) / 1000);
  useEffect(() => { if (v.round === 3 && left <= 3 && left > 0) sound.play("tock"); }, [left, v.round]);
  return (
    <div className="flex h-full flex-col justify-center pb-14">
      <motion.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 }} className={`text-5xl font-semibold tracking-tight ${soft(v)}`}>Round {v.round}</motion.div>
      <motion.h1 initial={{ opacity: 0, x: -80 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3, type: "spring", bounce: 0.25 }} className={`display mt-4 ${v.round === 3 ? "text-[11rem]" : "text-[12rem]"}`}>{ROUND_NAMES[v.round].name}</motion.h1>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }} className={`num mt-8 text-4xl font-medium tracking-tight ${soft(v)}`}>{fmt([1000, 1500, 2000][v.round - 1])} points a question. {ROUND_NAMES[v.round].line}</motion.p>
      {v.round === 3 && <div className="display num absolute right-18 bottom-14 text-[13rem] text-gold">{left > 0 ? left : ""}</div>}
    </div>
  );
}

function Vote({ v, room }: { v: TvView; room: R }) {
  const left = Math.ceil((msLeft(v, useClock(room, !v.paused, 200)) ?? 0) / 1000);
  const total = Math.max(v.voteCounts?.reduce((a, b) => a + b, 0) ?? 0, 1);
  return (
    <>
      <div className="flex items-end justify-between"><div><div className={`text-3xl font-semibold ${soft(v)}`}>You choose the next category</div><h1 className="display mt-3 text-[6.5rem]">Vote now</h1></div>
        <div className="display num text-[8rem]">{left}</div></div>
      <div className="mt-12 grid flex-1 grid-cols-3 gap-6 pb-16">
        {v.voteOptions?.map((id, i) => {
          const n = v.voteCounts?.[i] ?? 0;
          return (
            <motion.div key={id} initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1 * i, type: "spring", bounce: 0.3 }}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[2.5rem] p-10 ${isDark(v) ? "bg-coal" : "bg-white"}`}>
              <div className="absolute inset-x-0 bottom-0 bg-gold transition-[height] duration-500" style={{ height: `${(n / total) * 100}%`, opacity: isDark(v) ? 0.25 : 0.35 }} />
              <CategoryIcon id={id} className="relative size-24" />
              <div className="relative"><div className="display num text-8xl">{n}</div><div className="title mt-4 text-4xl leading-tight">{categoryById(id).name}</div></div>
            </motion.div>
          );
        })}
      </div>
    </>
  );
}

function CategoryReveal({ v }: { v: TvView }) {
  const kind = v.segment!.kind;
  const [spin, setSpin] = useState(kind === "mystery" ? 0 : -1);
  useEffect(() => {
    if (spin < 0) return;
    // Slows down like a wheel, then lands.
    const t = setTimeout(() => { sound.play(spin > 20 ? "fanfare" : "tick"); setSpin(spin > 20 ? -1 : spin + 1); }, 60 + spin * 13);
    return () => clearTimeout(t);
  }, [spin]);
  const cat = spin >= 0 ? CATEGORIES[(spin * 5) % CATEGORIES.length] : categoryById(v.segment!.category);
  const special = { lightning: "Lightning Round", comeback: "Comeback Challenge", tiebreak: "Sudden Death" }[kind as string];
  const over = kind === "mystery" ? "Mystery Category" : kind === "finale" ? "The final questions" : v.voteResult ? "You voted for" : special ? "" : "Next up";
  const line = kind === "lightning" ? "Quick ones. Eight seconds each, for half points." : kind === "comeback" ? "One question for the bottom half, worth up to 3,000 points." : kind === "tiebreak" ? "Tied for first. One wrong answer and you're out." : kind === "finale" ? "Every question counts double." : cat.blurb;
  const playing = v.eligible ? v.players.filter((p) => v.eligible!.includes(p.id)) : [];
  return (
    <div className="flex h-full items-center gap-20 pb-14">
      <motion.div key={cat.id} initial={{ scale: spin >= 0 ? 0.92 : 0.5, rotate: spin >= 0 ? 0 : -14 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.45 }}
        className={`flex size-[25rem] flex-none items-center justify-center rounded-[4rem] ${special || kind === "finale" ? "bg-gold text-ink" : isDark(v) ? "bg-coal" : "bg-white"}`}>
        {kind === "lightning" ? <Zap className="size-52" strokeWidth={1.5} /> : kind === "tiebreak" ? <Crown className="size-52" strokeWidth={1.5} /> : kind === "comeback" ? <ArrowUp className="size-52" strokeWidth={1.5} /> : <CategoryIcon id={cat.id} className="size-52" />}
      </motion.div>
      <div className="min-w-0">
        {over && <div className={`text-4xl font-semibold tracking-tight ${soft(v)}`}>{over}</div>}
        <h1 className="display mt-3 text-[7rem] leading-[0.95]">{special ?? cat.name}</h1>
        {spin < 0 && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className={`mt-6 text-[2.4rem] leading-tight font-medium tracking-tight ${soft(v)}`}>{line}</motion.p>}
        {playing.length > 0 && <div className="mt-10 flex flex-wrap gap-4">{playing.slice(0, 14).map((p) => <span key={p.id} className="flex items-center gap-3 rounded-full bg-coal py-2 pr-6 pl-2 text-2xl font-semibold"><Avatar id={p.avatar} className="size-12" />{p.name}</span>)}{playing.length > 14 && <span className="self-center text-2xl text-mist">and {playing.length - 14} more</span>}</div>}
      </div>
    </div>
  );
}

function Question({ v, room }: { v: TvView; room: R }) {
  const q = v.question!;
  const dark = isDark(v);
  const open = v.phase === "question";
  const done = v.phase === "reveal";
  const now = useClock(room, !v.paused && !done);
  const left = msLeft(v, now) ?? 0;
  const secs = Math.ceil(left / 1000);
  useEffect(() => { if (open && !v.paused && secs <= 5 && secs > 0) sound.play(secs <= 3 ? "tock" : "tick"); }, [secs, open, v.paused]);
  const card = dark ? "bg-coal" : "bg-white";
  const kind = v.segment!.kind;
  const total = Math.max(q.counts?.reduce((a, b) => a + b, 0) ?? 0, 1);
  // Later clues keep their place on screen before they appear, so nothing jumps.
  const clueShown = (i: number) => i === 0 || done || (open && now - (q.openedAt ?? now) > (i * q.time * 1000) / 5);
  const size = q.media && q.type !== "flag" ? "text-5xl" : q.clues ? "text-5xl" : q.question.length > 150 ? "text-[2.9rem]" : q.question.length > 85 ? "text-[3.6rem]" : "text-[4.4rem]";
  return (
    <>
      <div className="flex items-center justify-between text-[1.6rem] font-medium tracking-tight">
        <div className="flex gap-3.5"><span className="font-bold">Round {v.round}</span><span className={soft(v)}>{ROUND_NAMES[v.round].name}</span></div>
        <div className={soft(v)}>{kind === "lightning" ? "Lightning Round" : kind === "comeback" ? "Comeback Challenge" : kind === "tiebreak" ? "Sudden Death" : categoryById(v.segment!.category).name}</div>
        <div className="num flex items-center gap-4">{q.double && <span className="rounded-full bg-gold px-4 py-1 text-xl font-bold text-ink">Double points</span>}{kind !== "comeback" && kind !== "tiebreak" && <span><span className="font-semibold">{q.number}</span><span className={soft(v)}> of {q.total}</span></span>}</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-7 py-6">
        <div className="flex items-center gap-14">
          {q.type === "flag" && (
            // eslint-disable-next-line @next/next/no-img-element
            <motion.img src={q.media} alt="A national flag" initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="h-68 rounded-3xl ring-1 ring-black/10" />
          )}
          <div className="min-w-0">
            {q.type === "emoji" && <motion.div initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5 }} className="mb-6 text-[9rem] leading-none">{q.media}</motion.div>}
            <h1 className={`title max-w-[84rem] leading-[1.12] text-balance ${size}`}>{q.question}</h1>
            {q.clues && <ol className="mt-6 space-y-3 text-[2.6rem] leading-tight font-medium tracking-tight">{q.clues.map((c, i) => <motion.li key={c} aria-hidden={!clueShown(i)} initial={false} animate={clueShown(i) ? { opacity: 1, x: 0 } : { opacity: 0, x: -30 }}>{c}</motion.li>)}</ol>}
          </div>
        </div>
        {done && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className={`max-w-[84rem] text-[2rem] leading-snug font-medium tracking-tight ${soft(v)}`}>
            {v.voided ? <span className="font-bold text-zobo">Voided. That question doesn't count, and everyone's points are back to where they were.</span> : q.explanation}
          </motion.div>
        )}
      </div>

      <div className={`grid grid-cols-2 gap-5 ${v.phase === "read" ? "invisible" : ""}`}>
        {(q.options ?? ["", "", "", ""]).map((o, i) => {
          const right = done && i === q.answer;
          const n = q.counts?.[i] ?? 0;
          return (
            <motion.div key={i} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: done && !right ? 0.55 : 1, scale: right ? 1.02 : 1 }} transition={{ delay: done ? 0 : i * 0.06, type: "spring", bounce: 0.25 }}
              className={`relative flex min-h-32 items-center gap-7 overflow-hidden rounded-[1.75rem] px-8 py-5 text-[2.15rem] leading-tight font-medium tracking-tight ${right ? "bg-palm text-white" : card}`}>
              {done && !right && <div className="absolute inset-y-0 left-0" style={{ width: `${(n / total) * 100}%`, background: ANSWER[i].hex, opacity: 0.22 }} />}
              <span className={`relative flex size-17 flex-none items-center justify-center rounded-[1.25rem] text-4xl font-bold ${right ? "bg-white text-palm" : `${ANSWER[i].bg} ${ANSWER[i].text}`}`}>{right ? <Check className="size-10" strokeWidth={3.5} /> : ANSWER[i].letter}</span>
              <span className="relative flex-1">{o}</span>
              {done && <span className="num relative text-[2.6rem] font-bold tracking-tighter">{n}</span>}
            </motion.div>
          );
        })}
      </div>

      <div className="flex h-36 items-center justify-between">
        <div className="num text-3xl font-medium tracking-tight">
          {done ? <Outcome v={v} /> : v.phase === "read" ? <span className={soft(v)}>Read it. Answers in a moment.</span> : <><span className="font-bold">{v.answered}</span><span className={soft(v)}> of {v.expected} locked in</span></>}
        </div>
        {open && <motion.div key={secs <= 5 ? secs : "n"} initial={secs <= 5 ? { scale: 1.35 } : false} animate={{ scale: 1 }} className="flex items-baseline gap-3"><span className={`text-[6.5rem] leading-none font-bold tracking-tighter ${secs <= 5 ? (dark ? "text-gold" : "text-zobo") : ""}`}>{secs}</span><span className={`text-3xl font-medium ${soft(v)}`}>{secs === 1 ? "second" : "seconds"}</span></motion.div>}
        {done && v.varCount > 0 && !v.voided && (
          <div className="flex items-center gap-4 rounded-full bg-gold px-7 py-3 text-2xl font-bold text-ink">VAR check: {v.varCount} {v.varCount === 1 ? "player" : "players"} not happy</div>
        )}
      </div>
      {!done && <div className={`absolute inset-x-0 bottom-0 h-3.5 ${dark ? "bg-coal" : "bg-line"}`}><div className={`h-full ${secs <= 5 && open ? (dark ? "bg-gold" : "bg-zobo") : dark ? "bg-white" : "bg-ink"}`} style={{ width: `${open ? (left / (q.time * 1000)) * 100 : 100}%` }} /></div>}
      {v.varShown && <VarPanel v={v} />}
    </>
  );
}

function Outcome({ v }: { v: TvView }) {
  const q = v.question!;
  const right = q.counts?.[q.answer!] ?? 0;
  const text = v.answered === 0 ? "Nobody answered." : right === 0 ? "Nobody got it. Not one of you." : right === v.answered ? (right === 1 ? "The one answer was right." : "Everybody who answered got it.") : `${right} of ${v.answered} got it right.`;
  return <span className="font-semibold">{text}</span>;
}

function VarPanel({ v }: { v: TvView }) {
  const q = v.question!;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-10 flex items-center justify-center bg-night/80 px-40">
      <motion.div initial={{ scale: 0.85 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.35 }} className="w-full rounded-[3rem] bg-white p-16 text-ink">
        <div className="display text-6xl">VAR check</div>
        <div className="title mt-8 text-4xl">The answer is {q.options![q.answer!]}</div>
        <p className="mt-5 text-3xl leading-snug font-medium text-muted">{q.explanation}</p>
        <p className="mt-8 text-2xl font-semibold">{q.reference ? `Source: ${q.reference}` : "The host has the final say."}</p>
      </motion.div>
    </motion.div>
  );
}

/** Places gained since the last leaderboard. */
const climbed = (p: PublicPlayer) => (p.prevRank ? p.prevRank - p.rank : 0);

function Row({ p, v, i, big }: { p: PublicPlayer; v: TvView; i: number; big?: boolean }) {
  const dark = isDark(v);
  const moved = climbed(p);
  const hot = moved >= 2 && moved === Math.max(...v.players.slice(0, 7).map(climbed));
  return (
    <motion.li layout transition={{ type: "spring", bounce: 0.2, duration: 0.9 }} className={`flex items-center gap-7 rounded-[1.6rem] px-8 ${big ? "py-3.5" : "py-2.5"} ${hot ? "bg-gold text-ink" : dark ? "bg-coal" : "bg-white"}`}>
      <span className="num w-14 text-[2.4rem] font-bold tracking-tighter">{i + 1}</span>
      <Avatar id={p.avatar} className={big ? "size-17" : "size-14"} mood={moved < -1 ? "sad" : "happy"} />
      <span className="min-w-0 flex-1 truncate text-[2.1rem] font-semibold tracking-tight">{p.name}</span>
      {p.streak >= 3 && !big && <span className="num flex items-center gap-2 text-2xl font-semibold"><Flame className="size-7" />{p.streak} in a row</span>}
      {moved !== 0 && p.score > 0 && <span className={`num flex w-16 items-center gap-1 text-2xl font-semibold ${hot ? "" : soft(v)}`}>{moved > 0 ? <ArrowUp className="size-6" /> : <ArrowDown className="size-6" />}{Math.abs(moved)}</span>}
      <span className="num w-48 text-right text-[2.5rem] font-bold tracking-tighter"><RollingNumber value={p.score} /></span>
    </motion.li>
  );
}

const HEADLINES = {
  jump: (n: string) => `${n} is coming.`,
  close: (a: string, b: string) => `${a} can hear ${b} breathing.`,
  lead: (n: string) => `Somebody stop ${n}.`,
};

function Leaderboard({ v, title }: { v: TvView; title?: string }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSettled(true), 1100); return () => clearTimeout(t); }, []);
  const sides = v.groupMode !== "none" && v.groups.some((g) => g.members);
  // Everyone starts where they were last time, then slides to where they are now.
  const rows = useMemo(() => {
    const top = v.players.slice(0, sides ? 6 : 7);
    return settled ? top : [...top].sort((a, b) => a.prevRank - b.prevRank || a.rank - b.rank);
  }, [v.players, settled, sides]);
  const line = title ?? headline(v.players);
  return (
    <>
      <div className="flex items-center justify-between text-[1.6rem] font-medium"><div className="flex gap-3.5"><span className="font-bold">Round {v.round}</span><span className={soft(v)}>{ROUND_NAMES[v.round].name}</span></div><span className={`num ${soft(v)}`}>{v.playerCount} players</span></div>
      <h1 className={`display mt-8 truncate pb-2 ${line.length > 34 ? "text-[3.7rem]" : "text-[5rem]"}`}>{line}</h1>
      <LayoutGroup><ol className="mt-7 flex flex-col gap-3">{rows.map((p, i) => <Row key={p.id} p={p} v={v} i={i} />)}</ol></LayoutGroup>
      <Groups v={v} />
    </>
  );
}

function headline(players: PublicPlayer[]): string {
  const [a, b] = players;
  if (!a) return "The scores";
  const jumper = players.slice(0, 6).reduce((m, p) => (climbed(p) > climbed(m) ? p : m), a);
  if (climbed(jumper) >= 3) return HEADLINES.jump(jumper.name);
  if (b && b.score > 0 && a.score - b.score < 400) return HEADLINES.close(a.name, b.name);
  return a.score > 0 ? HEADLINES.lead(a.name) : "Nobody has scored yet.";
}

function Groups({ v }: { v: TvView }) {
  if (v.groupMode === "none" || !v.groups.some((g) => g.members)) return null;
  const max = Math.max(...v.groups.map((g) => g.score), 1);
  return (
    <div className="absolute inset-x-18 bottom-9 flex gap-8">
      {v.groups.map((g) => (
        <div key={g.id} className="flex-1"><div className="num flex justify-between text-2xl font-semibold tracking-tight"><span>{g.name}</span><span>{fmt(g.score)} <span className={`font-medium ${soft(v)}`}>average</span></span></div>
          <div className={`mt-2 h-3 overflow-hidden rounded-full ${isDark(v) ? "bg-coal" : "bg-line"}`}><motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${(g.score / max) * 100}%` }} transition={{ duration: 1, delay: 0.4 }} style={{ background: GROUP_COLORS[g.id] }} /></div></div>
      ))}
    </div>
  );
}

function RoundEnd({ v }: { v: TvView }) {
  const w = v.roundWinner;
  return (
    <div className="flex h-full items-center gap-20 pb-20">
      <div className="w-[38rem] flex-none">
        <div className={`text-3xl font-semibold ${soft(v)}`}>Winner of round {v.round}</div>
        {w ? <><motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5, delay: 0.3 }} className="mt-6 w-fit"><Avatar id={w.avatar} className="size-64" /></motion.div>
          <h1 className="display mt-8 text-[4.6rem] break-words">{w.name}</h1><p className={`num mt-4 text-3xl font-medium ${soft(v)}`}>{fmt(w.score)} points this round</p></> : <h1 className="display mt-6 text-7xl">Nobody scored</h1>}
      </div>
      <div className="min-w-0 flex-1"><div className={`mb-5 text-3xl font-semibold ${soft(v)}`}>Overall</div><ol className="flex flex-col gap-3">{v.players.slice(0, 5).map((p, i) => <Row key={p.id} p={p} v={v} i={i} big />)}</ol></div>
      <Groups v={v} />
    </div>
  );
}

function Podium({ v, room }: { v: TvView; room: R }) {
  const t = useClock(room, true, 200) - v.since;
  const [first, second, third] = v.players;
  const stage = t > 8500 ? 3 : t > 4500 ? 2 : t > 1500 ? 1 : 0;
  const drum = t > 5200;
  useEffect(() => { if (stage === 1 || stage === 2) sound.play("fanfare"); if (stage === 3) { sound.play("champion"); celebrate(); } }, [stage]);
  useEffect(() => { if (drum && stage < 3) sound.play("drumroll"); /* once */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drum]);
  useEffect(() => () => { confetti.reset(); }, []);
  const steps = [{ p: second, at: 2, h: "h-[17rem]", n: 2, bg: "bg-coal text-white" }, { p: first, at: 3, h: "h-[25rem]", n: 1, bg: "bg-gold text-ink" }, { p: third, at: 1, h: "h-[11rem]", n: 3, bg: "bg-coal text-white" }];
  return (
    <div data-podium className="flex h-full flex-col">
      <h1 className="display text-center text-[5.5rem]">{stage < 3 ? (drum ? "And the champion is" : "The podium") : `${first?.name ?? ""} wins it`}</h1>
      <div className="mt-auto flex items-end justify-center gap-6">
        {steps.map(({ p, at, h, n, bg }) => (
          <div key={n} className="flex w-[25rem] flex-col items-center">
            {p && stage >= at && (
              <motion.div initial={{ y: 200, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.45 }} className="flex flex-col items-center">
                {n === 1 && <Crown className="mb-1 size-16 text-gold" />}
                <Avatar id={p.avatar} className={n === 1 ? "size-44" : "size-32"} />
                <div className="title mt-4 max-w-[24rem] truncate text-4xl">{p.name}</div>
                <div className="num mt-1 mb-6 text-2xl font-medium text-mist">{fmt(p.score)} points</div>
              </motion.div>
            )}
            <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} className="w-full"><div className={`display flex w-full items-start justify-center rounded-t-[2rem] pt-8 text-[7rem] ${h} ${bg}`}>{n}</div></motion.div>
          </div>
        ))}
      </div>
    </div>
  );
}

function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#0b7a4b", "#f7b500", "#c2185b", "#3730c8", "#ffffff"];
  const end = Date.now() + 6000;
  const stage = document.querySelector("[data-podium]");
  void confetti({ particleCount: 180, spread: 110, origin: { y: 0.6 }, colors, scalar: 1.4 });
  const rain = () => {
    void confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors, scalar: 1.3 });
    void confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors, scalar: 1.3 });
    if (Date.now() < end && stage?.isConnected) requestAnimationFrame(rain);
  };
  rain();
}

function Awards({ v }: { v: TvView }) {
  const list = v.awards ?? [];
  return (
    <>
      <h1 className="display text-[6rem]">The Owambe Awards</h1>
      <div className={`mt-10 grid flex-1 auto-rows-fr gap-5 pb-14 ${list.length > 6 ? "grid-cols-3" : "grid-cols-2"}`}>
        {list.map((a, i) => (
          <motion.div key={a.id} initial={{ opacity: 0, y: 60, rotate: i % 2 ? 2 : -2 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: 0.4 + i * 0.9, type: "spring", bounce: 0.35 }} onAnimationStart={() => { if (i) setTimeout(() => sound.play("board"), i * 900); }}
            className="flex min-h-0 items-center gap-7 rounded-[2.2rem] bg-white px-8">
            <Avatar id={a.avatar} className="size-24" />
            <div className="min-w-0"><div className="title text-[2.1rem] leading-tight">{a.title}</div><div className="mt-1 truncate text-2xl font-semibold text-adire">{a.name}</div><div className="mt-1 text-xl leading-snug text-muted">{a.detail}</div></div>
          </motion.div>
        ))}
        {!list.length && <p className="text-3xl text-muted">Not enough answers to hand out awards this time.</p>}
      </div>
    </>
  );
}

function Finished({ v }: { v: TvView }) {
  const rows = v.players.slice(0, 20);
  return (
    <div className="flex h-full gap-16 pb-14">
      <div className="w-[27rem] flex-none"><h1 className="display text-[5.4rem]">Good game, everyone</h1><p className="mt-8 text-3xl leading-snug font-medium text-muted">Same phones, new questions. The host can start another game right now.</p></div>
      <ol className={`grid min-w-0 flex-1 content-start gap-x-6 gap-y-3 ${rows.length > 10 ? "grid-flow-col grid-cols-2 grid-rows-10" : ""}`}>
        {rows.map((p, i) => <li key={p.id} className="flex min-w-0 items-center gap-3.5 rounded-2xl bg-white px-5 py-2.5 text-2xl font-semibold tracking-tight"><span className="num w-14 text-muted">{ordinal(i + 1)}</span><Avatar id={p.avatar} className="size-11" /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="num">{fmt(p.score)}</span></li>)}
      </ol>
    </div>
  );
}
