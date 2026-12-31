"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { createRoom, GAME_SERVER } from "@/lib/server";
import { save } from "@/lib/storage";

/** Creates a game full of simulated players, and shows the TV, a phone and the host remote side by side. */
export default function Demo() {
  const [pin, setPin] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [problem, setProblem] = useState("");
  const socket = useRef<WebSocket | null>(null);

  async function start(players: number) {
    setState("busy");
    try {
      const { pin, hostKey } = await createRoom({});
      save(`host:${pin}`, hostKey);
      const ws = new WebSocket(`${GAME_SERVER.replace(/^http/, "ws")}/ws/${pin}`);
      socket.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ t: "hello", role: "host", key: hostKey }));
        ws.send(JSON.stringify({ t: "host", cmd: { c: "settings", patch: { autoAdvance: true } } }));
        ws.send(JSON.stringify({ t: "host", cmd: { c: "bots", n: players } }));
        setTimeout(() => ws.close(), 1500);
        setPin(pin);
      };
      ws.onerror = () => { setState("error"); setProblem("Can't reach the game server."); };
    } catch (e) {
      setState("error");
      setProblem((e as Error).message);
    }
  }

  if (!pin)
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
        <h1 className="display text-5xl">Try it on your own</h1>
        <p className="mt-4 text-lg text-muted">This starts a real game with simulated players. You'll see the TV, one player's phone and the host remote together, so you can run the whole evening before anyone arrives.</p>
        <div className="mt-8 grid gap-3">
          {[12, 50].map((n) => <button key={n} disabled={state === "busy"} onClick={() => start(n)} className={`h-16 rounded-3xl text-xl font-semibold disabled:opacity-60 ${n === 12 ? "bg-ink text-white" : "bg-white"}`}>Start with {n} players</button>)}
        </div>
        <p role="alert" className="mt-3 min-h-6 text-sm font-medium text-zobo">{problem}</p>
        <Link href="/" className="py-3 font-semibold text-adire">Back</Link>
      </main>
    );

  const frame = "w-full rounded-3xl border-0 bg-white shadow-sm ring-1 ring-line";
  return (
    <main className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_340px_340px]">
      <section><h2 className="mb-2 font-semibold">The TV</h2><iframe title="TV screen" src={`/tv/${pin}`} allow="autoplay; fullscreen" className={`${frame} aspect-video`} />
        <p className="mt-4 text-muted">Click "Open the show" on the TV, join on the phone, then press "Start the game" on the remote. The game then runs by itself.</p></section>
      <section><h2 className="mb-2 font-semibold">Your phone</h2><iframe title="Player's phone" src={`/play/${pin}`} className={`${frame} h-[740px]`} /></section>
      <section><h2 className="mb-2 font-semibold">Host remote</h2><iframe title="Host remote" src={`/host/${pin}`} className={`${frame} h-[740px]`} /></section>
    </main>
  );
}
