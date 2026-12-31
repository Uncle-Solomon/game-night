"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Eye, Flame, Pause, Trophy, WifiOff, X } from "lucide-react";
import { categoryById, ROUND_NAMES, SHOUTS } from "@/shared/categories";
import { FUNNY_NAMES } from "@/shared/names";
import type { ClientMessage, PlayView } from "@/shared/types";
import { forget, load, save } from "@/lib/storage";
import { msLeft, useClock, useRoom, type JoinInfo, type Room } from "@/lib/useRoom";
import { Avatar, AVATAR_LABELS } from "./Avatar";
import { ANSWER, CategoryIcon, fmt, Notice, ordinal, RollingNumber } from "./shared";

type Send = (m: ClientMessage) => boolean;
type R = Room<PlayView>;

export function PlayApp({ pin }: { pin: string }) {
  const room = useRoom<PlayView>(pin, {
    hello: () => ({ t: "hello", role: "player", token: load<string | undefined>(`player:${pin}`, undefined) }),
    onWelcome: (token) => save(`player:${pin}`, token),
  });
  const { view, status, join, error, send } = room;
  useAwake(!!view);

  if (status === "missing") return <Notice title="No game here" action={<HomeLink />}>There is no game with the PIN {pin}. It may have ended.</Notice>;
  if (status === "closed") return <Notice title="That's all, folks" action={<HomeLink />}>The host has closed this game. Thanks for playing.</Notice>;
  if (status === "kicked") return <Notice title="You've been removed" action={<HomeLink />}>The host took you out of this game. If that was a mistake, have a word with them.</Notice>;

  return (
    <MotionConfig reducedMotion="user">
      {status === "reconnecting" && (
        <div role="status" className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink py-2.5 text-sm font-semibold text-white">
          <WifiOff className="size-4" aria-hidden /> Reconnecting. Your score is safe.
        </div>
      )}
      {view ? <Stage v={view} send={send} room={room} /> : join ? <Join pin={pin} info={join} send={send} error={error} /> : <Notice title="Connecting">Finding game {pin}.</Notice>}
    </MotionConfig>
  );
}

const HomeLink = () => <Link href="/" className="inline-flex h-14 items-center rounded-2xl bg-ink px-6 text-lg font-semibold text-white">Join another game</Link>;

/** Stops the phone from going to sleep between questions, where the browser allows it. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const ask = () => {
      if (document.visibilityState === "visible" && !done) navigator.wakeLock.request("screen").then((l) => { if (done) void l.release(); else lock = l; }).catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [on]);
}

const buzz = (pattern: number | number[]) => { try { navigator.vibrate?.(pattern); } catch { /* not supported */ } };

// ───────────────────────── joining ─────────────────────────

function Join({ pin, info, send, error }: { pin: string; info: JoinInfo; send: Send; error: { message: string; at: number } | null }) {
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(0);
  const [group, setGroup] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const me = load<{ name?: string; avatar?: number }>("me", {});
    setName(me.name ?? "");
    setAvatar(me.avatar ?? Math.floor(Math.random() * AVATAR_LABELS.length));
  }, []);
  useEffect(() => setBusy(false), [error]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    save("me", { name: name.trim(), avatar });
    setBusy(send({ t: "join", name, avatar, group }));
  }

  if (info.locked) return <Notice title="The doors are closed">The host has locked game {pin}. Ask them to let you in, and this page will need a refresh.</Notice>;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-8">
      <h1 className="display text-[2.5rem]">Who are you?</h1>
      <p className="mt-2 text-[17px] text-muted">Pick a face, and a name people can shout.</p>
      <form onSubmit={submit} className="flex flex-1 flex-col">
        <div role="radiogroup" aria-label="Avatar" className="mt-4 grid grid-cols-4 gap-1.5">
          {AVATAR_LABELS.map((label, i) => (
            <button key={i} type="button" role="radio" aria-checked={avatar === i} aria-label={label} onClick={() => setAvatar(i)}
              className={`mx-auto aspect-square w-full max-w-[66px] rounded-full border-[3px] p-1 transition ${avatar === i ? "scale-105 border-ink" : "border-transparent"}`}>
              <Avatar id={i} className="size-full" />
            </button>
          ))}
        </div>
        <label htmlFor="nick" className="mt-4 text-[15px] font-semibold">Nickname</label>
        <input id="nick" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="off" placeholder="Your name"
          className="mt-2 h-15 w-full rounded-[18px] bg-white px-5 text-xl font-semibold tracking-tight placeholder:font-medium placeholder:text-mist" />
        <button type="button" onClick={() => setName(FUNNY_NAMES[Math.floor(Math.random() * FUNNY_NAMES.length)])} className="mt-1 min-h-11 self-start font-semibold text-adire">Give me a funny one</button>
        {info.groupMode !== "none" && (
          <fieldset className="mt-3">
            <legend className="text-[15px] font-semibold">{info.groupMode === "countries" ? "Who are you playing for?" : "Your team"}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...info.groups.map((g) => ({ id: g.id as number | null, name: g.name })), { id: null, name: info.groupMode === "countries" ? "Just me" : "Any team" }].map((g) => (
                <button key={g.name} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}
                  className={`h-12 rounded-2xl px-5 font-semibold ${group === g.id ? "bg-ink text-white" : "bg-white"}`}>{g.name}</button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="sticky bottom-0 mt-auto -mx-6 bg-ground px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p role="alert" className="text-sm font-medium text-zobo empty:hidden">{error?.message}</p>
          <button disabled={busy || !name.trim()} className="mt-1 h-16 w-full rounded-[22px] bg-ink text-xl font-semibold text-white disabled:bg-mist">I'm in</button>
          <p className="num mt-2 text-center text-sm text-muted">No account, no app. Game {pin}</p>
        </div>
      </form>
    </main>
  );
}

// ───────────────────────── the game ─────────────────────────

function Stage({ v, send, room }: { v: PlayView; send: Send; room: R }) {
  const dark = v.round === 3 && !["lobby", "podium", "awards", "finished"].includes(v.phase);
  const last = v.me.last;
  const result = v.phase === "reveal" && last?.eligible && !v.voided;
  const tone = result ? (last!.correct ? "bg-palm text-white" : "bg-zobo text-white") : dark ? "bg-night text-white" : "bg-ground text-ink";
  const key = v.phase === "read" || v.phase === "question" ? `q-${v.question?.id}` : `${v.phase}-${v.question?.id ?? v.segment?.index ?? ""}-${v.round}`;

  useEffect(() => {
    if (v.phase === "question" && v.me.eligible) buzz(30);
    if (v.phase === "reveal" && last?.eligible) buzz(last.correct ? [40, 40, 40] : 180);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase, v.question?.id]);

  return (
    <div className={`min-h-dvh transition-colors duration-300 ${tone}`}>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.25 }}
            className="flex flex-1 flex-col px-5 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <Screen v={v} send={send} room={room} dark={dark} />
          </motion.div>
        </AnimatePresence>
      </main>
      {v.paused && (
        <div role="status" className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-night/90 text-white">
          <Pause className="size-14" aria-hidden /><p className="title text-3xl">Paused</p><p className="text-mist">The host will be right back.</p>
        </div>
      )}
    </div>
  );
}

function Screen({ v, send, room, dark }: { v: PlayView; send: Send; room: R; dark: boolean }) {
  switch (v.phase) {
    case "lobby": return <Lobby v={v} send={send} />;
    case "roundIntro": return <Big over={`Round ${v.round}`} title={ROUND_NAMES[v.round].name} line={ROUND_NAMES[v.round].line} v={v} send={send} dark={dark} />;
    case "vote": return <Vote v={v} send={send} room={room} dark={dark} />;
    case "category": return <CategoryScreen v={v} send={send} dark={dark} />;
    case "read":
    case "question": return v.me.eligible ? <QuestionScreen v={v} send={send} room={room} dark={dark} /> : <Watching v={v} send={send} />;
    case "reveal": return <Result v={v} send={send} />;
    case "leaderboard":
    case "roundEnd": return <Standing v={v} send={send} dark={dark} />;
    case "podium": return <Big over="It's over" title="Look at the TV" line="The podium is coming up." v={v} send={send} dark={dark} quiet />;
    default: return <Finished v={v} send={send} />;
  }
}

function MeBar({ v, dark }: { v: PlayView; dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar id={v.me.avatar} className="size-11" />
      <div className="min-w-0 flex-1"><div className="truncate font-semibold tracking-tight">{v.me.name}</div>
        {v.phase !== "lobby" && <div className={`num text-sm ${dark ? "text-mist" : "text-muted"}`}>{fmt(v.me.score)} points</div>}</div>
      {v.phase !== "lobby" && v.me.score > 0 && <div className="num text-2xl font-bold tracking-tighter">{ordinal(v.me.rank)}</div>}
    </div>
  );
}

function Shouts({ send, dark = false, solid }: { send: Send; dark?: boolean; solid?: string }) {
  const [cool, setCool] = useState(false);
  const shout = (i: number) => {
    if (cool) return;
    send({ t: "shout", s: i });
    buzz(15);
    setCool(true);
    setTimeout(() => setCool(false), 900);
  };
  const face = solid ?? (dark ? "bg-coal text-white" : "bg-white text-ink");
  return (
    <div>
      <div className="text-[15px] font-semibold">Send it to the TV</div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {SHOUTS.map((s, i) => (
          <button key={s} onClick={() => shout(i)} disabled={cool} className={`h-13 rounded-2xl px-1 font-semibold transition active:scale-95 disabled:opacity-60 ${i < 4 ? "text-2xl" : "text-[13px] leading-tight"} ${face}`}>{s}</button>
        ))}
      </div>
    </div>
  );
}

function DoubleButton({ v, send, dark }: { v: PlayView; send: Send; dark: boolean }) {
  const { me } = v;
  if (!me.enabled.double || (!me.power.double && !me.armed.double)) return null;
  const on = me.armed.double;
  return (
    <button aria-pressed={on} onClick={() => { send({ t: "power", p: "double" }); buzz(20); }}
      className={`w-full rounded-3xl p-5 text-left transition active:scale-[0.98] ${on ? "bg-gold text-ink" : dark ? "bg-coal" : "bg-white"}`}>
      <div className="flex items-center justify-between text-lg font-semibold tracking-tight">Double or Nothing <span className="text-sm">{on ? "On" : "Off"}</span></div>
      <div className={`mt-1 text-[15px] leading-snug ${on ? "" : dark ? "text-mist" : "text-muted"}`}>{on ? "Your next question counts double. Get it wrong and you lose points." : "Use it once a round, before you see the question."}</div>
    </button>
  );
}

const Lobby = ({ v, send }: { v: PlayView; send: Send }) => (
  <>
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <button aria-label="Change avatar" onClick={() => send({ t: "avatar", avatar: (v.me.avatar + 1) % AVATAR_LABELS.length })} className="rounded-full transition active:scale-95">
        <motion.div key={v.me.avatar} initial={{ scale: 0.7, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }}><Avatar id={v.me.avatar} className="size-36" /></motion.div>
      </button>
      <h1 className="display mt-6 text-4xl">{v.me.name}</h1>
      <p className="mt-3 text-lg text-muted">You're in. Look for yourself on the TV.</p>
      {v.me.group != null && v.groups[v.me.group] && <p className="mt-3 rounded-full bg-white px-4 py-2 font-semibold">Playing for {v.groups[v.me.group].name}</p>}
      <p className="num mt-3 text-muted">{v.playerCount} {v.playerCount === 1 ? "player" : "players"} so far</p>
    </div>
    <Shouts send={send} />
  </>
);

function Big({ over, title, line, v, send, dark, quiet, children }: { over: string; title: string; line: string; v: PlayView; send: Send; dark: boolean; quiet?: boolean; children?: React.ReactNode }) {
  return (
    <>
      <MeBar v={v} dark={dark} />
      <div className="flex flex-1 flex-col justify-center py-8">
        <div className={`text-lg font-semibold ${dark ? "text-mist" : "text-muted"}`}>{over}</div>
        <h1 className="display mt-2 text-5xl">{title}</h1>
        <p className={`mt-4 text-lg ${dark ? "text-mist" : "text-muted"}`}>{line}</p>
        {children}
      </div>
      {!quiet && <DoubleButton v={v} send={send} dark={dark} />}
    </>
  );
}

function CategoryScreen({ v, send, dark }: { v: PlayView; send: Send; dark: boolean }) {
  const kind = v.segment?.kind;
  const cat = categoryById(v.segment?.category ?? "");
  const [over, line] =
    kind === "lightning" ? ["Lightning Round", "Eight seconds each. Trust your gut."]
    : kind === "comeback" ? ["Comeback Challenge", v.me.eligible ? "This one is for you. It's worth up to 3,000 points." : "This one is for the bottom half. Sit back and heckle."]
    : kind === "tiebreak" ? ["Sudden Death", v.me.eligible ? "You're tied for first. One wrong answer and you're out." : "First place is tied. Watch this."]
    : kind === "finale" ? ["Final questions", "Everything here counts double."]
    : kind === "mystery" ? ["Mystery Category", "Watch the TV to find out what it is."]
    : [v.voteResult ? "You voted for" : "Next category", cat.blurb];
  return (
    <Big over={over} title={kind === "mystery" ? "What could it be?" : kind === "comeback" || kind === "tiebreak" ? (v.me.eligible ? "Get ready" : "Take a seat") : cat.name} line={line} v={v} send={send} dark={dark} quiet={kind === "lightning" || kind === "comeback" || kind === "tiebreak"}>
      {kind !== "mystery" && kind !== "comeback" && kind !== "tiebreak" && <CategoryIcon id={cat.id} className="mt-8 size-16" />}
    </Big>
  );
}

function Vote({ v, send, room, dark }: { v: PlayView; send: Send; room: R; dark: boolean }) {
  const left = msLeft(v, useClock(room, !v.paused, 250));
  return (
    <>
      <MeBar v={v} dark={dark} />
      <h1 className="display mt-8 text-4xl">You choose</h1>
      <p className={`num mt-2 text-lg ${dark ? "text-mist" : "text-muted"}`}>Vote for the next category. {Math.ceil((left ?? 0) / 1000)} seconds left.</p>
      <div className="mt-6 flex flex-1 flex-col gap-3">
        {v.voteOptions?.map((id, i) => {
          const on = v.me.vote === i;
          return (
            <button key={id} aria-pressed={on} onClick={() => { send({ t: "vote", c: i }); buzz(20); }}
              className={`flex flex-1 items-center gap-5 rounded-[28px] px-6 text-left transition active:scale-[0.98] ${on ? "bg-gold text-ink" : dark ? "bg-coal" : "bg-white"}`}>
              <CategoryIcon id={id} className="size-10 shrink-0" />
              <span><span className="block text-xl font-semibold tracking-tight">{categoryById(id).name}</span><span className={`text-[15px] ${on ? "" : dark ? "text-mist" : "text-muted"}`}>{categoryById(id).blurb}</span></span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const Watching = ({ v, send }: { v: PlayView; send: Send }) => (
  <>
    <MeBar v={v} dark />
    <div className="flex flex-1 flex-col justify-center">
      <Eye className="size-12" aria-hidden />
      <h1 className="display mt-5 text-4xl">You're watching this one</h1>
      <p className="mt-3 text-lg text-mist">{v.segment?.kind === "tiebreak" ? "Only the tied players answer." : "The bottom half gets a chance to catch up."}</p>
    </div>
    <Shouts send={send} dark />
  </>
);

function QuestionScreen({ v, send, room, dark }: { v: PlayView; send: Send; room: R; dark: boolean }) {
  const q = v.question!;
  const { me } = v;
  const open = v.phase === "question";
  const now = useClock(room, !v.paused);
  const left = msLeft(v, now) ?? 0;
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = me.answer ?? picked;
  const over = open && left <= 0;
  const waiting = useRef(0);
  // If the server never confirmed the tap, let the player try again.
  useEffect(() => { if (me.answer != null || me.tried != null) setPicked(null); }, [me.answer, me.tried]);

  const pick = (i: number) => {
    if (!open || chosen != null || over || me.hidden?.includes(i) || me.tried === i) return;
    if (!send({ t: "answer", q: q.id, c: i })) return;
    setPicked(i);
    buzz(25);
    window.clearTimeout(waiting.current);
    waiting.current = window.setTimeout(() => setPicked(null), 2500);
  };
  const track = dark ? "bg-coal" : "bg-line";
  const soft = dark ? "text-mist" : "text-muted";
  // Later clues hold their place before they appear, so the answers never move under your thumb.
  const clueShown = (i: number) => i === 0 || (open && now - (q.openedAt ?? now) > (i * q.time * 1000) / 5);

  return (
    <>
      <div className="flex items-baseline justify-between px-1">
        <div className={`num font-medium ${soft}`}>{v.segment?.kind === "comeback" ? "Comeback Challenge" : v.segment?.kind === "tiebreak" ? "Sudden Death" : `${q.number} of ${q.total}`}{q.points > 0 && `, ${fmt(q.points)} points`}</div>
        <div className="num text-[2.5rem] leading-none font-bold tracking-tighter" aria-live="off">{open ? Math.ceil(left / 1000) : ""}</div>
      </div>
      <div className={`mt-3 h-1.5 overflow-hidden rounded-full ${track}`}>
        <div className={`h-full rounded-full ${left < 5000 && open ? "bg-zobo" : dark ? "bg-white" : "bg-ink"}`} style={{ width: `${open ? Math.min((left / (q.time * 1000)) * 100, 100) : 100}%` }} />
      </div>
      <div className="mt-5 px-1">
        {q.type === "emoji" && <div className="text-5xl leading-tight" aria-label="Emoji clue">{q.media}</div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {q.type === "flag" && <img src={q.media} alt="A national flag" className="h-28 rounded-xl ring-1 ring-line" />}
        <h1 className={`title leading-snug ${q.question.length > 130 ? "text-lg" : "text-[21px]"} ${q.type === "emoji" || q.type === "flag" ? "mt-3" : ""}`}>{q.question}</h1>
        {q.clues && <ol className={`mt-2 space-y-1 text-[17px] leading-snug ${soft}`}>{q.clues.map((c, i) => <li key={c} aria-hidden={!clueShown(i)} className={`transition-opacity duration-300 ${clueShown(i) ? "" : "opacity-0"}`}>{c}</li>)}</ol>}
      </div>
      {open ? (
        <div className="mt-5 grid min-h-72 flex-1 auto-rows-fr gap-2.5">
          {q.options!.map((o, i) => {
            const gone = me.hidden?.includes(i) || me.tried === i;
            const mine = chosen === i;
            return (
              <button key={i} onClick={() => pick(i)} disabled={gone || chosen != null || over} aria-pressed={mine}
                className={`flex items-center gap-5 rounded-[26px] px-6 py-3 text-left text-xl leading-snug font-semibold tracking-tight transition active:scale-[0.98] ${ANSWER[i].bg} ${ANSWER[i].text} ${gone ? "opacity-15" : chosen != null && !mine ? "opacity-30" : ""} ${mine ? "ring-4 ring-offset-2 " + (dark ? "ring-white ring-offset-night" : "ring-ink ring-offset-ground") : ""}`}>
                <span className="w-7 text-4xl font-bold">{ANSWER[i].letter}</span><span className={gone ? "line-through" : ""}>{o}</span>
              </button>
            );
          })}
        </div>
      ) : <div className={`flex flex-1 items-center justify-center text-lg font-medium ${soft}`}>Answers coming up</div>}
      <div className="mt-4 min-h-14">
        {open && me.answer != null ? <p role="status" className="flex h-14 items-center justify-center gap-2 text-lg font-semibold"><Check className="size-5" aria-hidden /> Locked in. No going back.</p>
          : me.tried != null ? <p role="status" className="flex h-14 items-center justify-center text-lg font-semibold">Wrong. One more try, for half points.</p>
          : open && q.options!.length === 4 && v.segment?.kind !== "lightning" && v.segment?.kind !== "tiebreak" && (
            <div className="flex gap-2.5">
              {me.enabled.fifty && <PowerButton dark={dark} on={!!me.hidden} disabled={!me.power.fifty} onClick={() => send({ t: "power", p: "fifty" })}>50/50</PowerButton>}
              {me.enabled.second && <PowerButton dark={dark} on={me.armed.second} disabled={!me.power.second} onClick={() => send({ t: "power", p: "second" })}>Second Chance</PowerButton>}
              {me.armed.double && <div className="flex flex-1 items-center justify-center rounded-2xl bg-gold px-3 text-center font-semibold text-ink">Double or Nothing</div>}
            </div>
          )}
      </div>
    </>
  );
}

const PowerButton = ({ children, on, disabled, dark, onClick }: { children: React.ReactNode; on: boolean; disabled: boolean; dark: boolean; onClick: () => void }) => (
  <button onClick={() => { onClick(); buzz(20); }} disabled={disabled} className={`h-14 flex-1 rounded-2xl font-semibold transition active:scale-95 disabled:opacity-40 ${on ? "bg-gold text-ink" : dark ? "bg-coal" : "bg-white"}`}>{children}</button>
);

const CHEERS = ["Correct!", "Big brain!", "Yes!", "Too good!", "Spot on!"];
const JEERS = ["Not this time", "So close", "Oh dear", "Unlucky", "Tough one"];

function Result({ v, send }: { v: PlayView; send: Send }) {
  const q = v.question!;
  const l = v.me.last;
  const pick = q.id.length + q.number + v.me.id.charCodeAt(0);
  if (!l?.eligible) return <><MeBar v={v} dark /><div className="flex flex-1 flex-col justify-center"><p className="text-mist">The answer was</p><h1 className="display mt-2 text-4xl">{q.options![q.answer!]}</h1><p className="mt-4 text-lg text-mist">{q.explanation}</p></div><Shouts send={send} dark /></>;
  if (v.voided) return <><MeBar v={v} dark={v.round === 3} /><div className="flex flex-1 flex-col justify-center"><h1 className="display text-5xl">Doesn't count</h1><p className="mt-4 text-lg">The host has voided that question. Everyone's points are back to where they were.</p></div></>;
  const up = l.rankBefore ? l.rankBefore - v.me.rank : 0;
  const deep = l.correct ? "bg-palm-deep text-white" : "bg-zobo-deep text-white";
  const rows: [string, number][] = [["Correct", l.base], ["Speed", l.speed], [`${v.me.streak} in a row`, l.streakBonus]];
  return (
    <>
      <div className="flex items-start justify-between gap-4 pt-4">
        <motion.h1 initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5 }} className="display text-[3.5rem]">{l.correct ? CHEERS[pick % CHEERS.length] : !l.answered ? "Too slow" : JEERS[pick % JEERS.length]}</motion.h1>
        {l.correct ? <Check className="mt-2 size-10 shrink-0" strokeWidth={3} aria-hidden /> : <X className="mt-2 size-10 shrink-0" strokeWidth={3} aria-hidden />}
      </div>
      {!l.correct && <p className="mt-4 text-xl font-semibold">The answer was "{q.options![q.answer!]}".</p>}
      <p className="mt-3 text-[17px] leading-snug">{q.explanation}</p>
      {v.segment?.kind !== "tiebreak" && l.gained !== 0 && <div className="num mt-7 text-6xl font-bold tracking-tighter">{l.gained > 0 ? "+" : "−"}<RollingNumber value={Math.abs(l.gained)} from={0} ms={700} /></div>}
      {l.correct && l.base > 0 && (
        <div className="num mt-4 text-lg font-medium">
          {rows.filter(([, n]) => n > 0).map(([k, n]) => <div key={k} className="flex justify-between border-t border-white/30 py-2"><span>{k}</span><span>{fmt(n)}</span></div>)}
          {l.doubled && <div className="flex justify-between border-t border-white/30 py-2"><span>Double or Nothing</span><span>× 2</span></div>}
        </div>
      )}
      {!l.correct && l.doubled && <p className="mt-2 text-lg font-medium">Double or Nothing went for nothing.</p>}
      <div className="mt-5 flex items-center justify-between rounded-[26px] bg-white px-6 py-4 text-ink">
        <div className="num text-4xl font-bold tracking-tighter">{ordinal(v.me.rank)}</div>
        <div className="num text-right text-[15px] leading-snug font-medium">
          <div>{up > 0 ? `Up ${up} ${up === 1 ? "place" : "places"}` : up < 0 ? `Down ${-up} ${up === -1 ? "place" : "places"}` : l.rankBefore ? "Holding steady" : "Off the mark"}</div>
          {v.me.ahead ? <div className="text-muted">{fmt(v.me.ahead.gap)} behind {v.me.ahead.name}</div> : <div className="text-muted">Nobody ahead of you</div>}
        </div>
      </div>
      <div className="mt-auto space-y-3 pt-5">
        <Shouts send={send} solid={deep} />
        <button onClick={() => send({ t: "var" })} disabled={v.me.varOn} className={`h-12 w-full rounded-2xl font-semibold ${deep} disabled:opacity-60`}>{v.me.varOn ? "VAR check requested" : "Dispute it: call for VAR"}</button>
      </div>
    </>
  );
}

function Standing({ v, send, dark }: { v: PlayView; send: Send; dark: boolean }) {
  const up = v.me.prevRank ? v.me.prevRank - v.me.rank : 0;
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Avatar id={v.me.avatar} className="size-24" mood={up < 0 ? "sad" : "happy"} />
        <div className="display num mt-5 text-7xl">{ordinal(v.me.rank)}</div>
        <p className={`num mt-3 text-lg ${dark ? "text-mist" : "text-muted"}`}>of {v.playerCount}, with {fmt(v.me.score)} points</p>
        {v.me.streak >= 2 && <p className="mt-4 flex items-center gap-2 rounded-full bg-gold px-4 py-2 font-semibold text-ink"><Flame className="size-5" aria-hidden /> {v.me.streak} in a row</p>}
        <p className="num mt-4 text-lg font-medium">{v.me.ahead ? `${fmt(v.me.ahead.gap)} behind ${v.me.ahead.name}` : "You're leading. Don't get comfortable."}</p>
      </div>
      <div className="space-y-4"><DoubleButton v={v} send={send} dark={dark} /><Shouts send={send} dark={dark} /></div>
    </>
  );
}

function Finished({ v, send }: { v: PlayView; send: Send }) {
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Avatar id={v.me.avatar} className="size-28" />
        <div className="display num mt-5 text-7xl">{ordinal(v.me.rank)}</div>
        <p className="num mt-3 text-lg text-muted">{v.me.name}, with {fmt(v.me.score)} points</p>
        {v.me.rank === 1 && <p className="mt-4 flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-lg font-semibold"><Trophy className="size-5" aria-hidden /> Champion</p>}
        {v.awards?.map((a) => (
          <div key={a.id} className="mt-3 w-full rounded-3xl bg-white p-5 text-left"><div className="title text-xl">{a.title}</div><div className="mt-1 text-muted">{a.detail}</div></div>
        ))}
        {v.phase === "finished" && <p className="mt-6 text-muted">Stay here. If the host starts another game, you're already in.</p>}
      </div>
      <Shouts send={send} />
    </>
  );
}

/** Used by the demo page. */
export const forgetPlayer = (pin: string) => forget(`player:${pin}`);
