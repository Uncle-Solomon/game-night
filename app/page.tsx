"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { findRoom } from "@/lib/server";

export default function Home() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (pin.length !== 6) return setProblem("The PIN has six digits.");
    setBusy(true);
    try {
      if ((await findRoom(pin)).exists) return router.push(`/play/${pin}`);
      setProblem("There's no game with that PIN. Check the TV and try again.");
    } catch {
      setProblem("Can't reach the game server. Check your connection.");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-16 pb-8">
      <div className="flex -space-x-3" aria-hidden>
        {[2, 1, 0, 5, 7].map((id) => <Avatar key={id} id={id} className="size-14 ring-4 ring-ground" />)}
      </div>
      <h1 className="display mt-7 text-6xl">Big Brain Owambe</h1>
      <p className="mt-4 text-lg text-muted">A live quiz for the whole room. Your phone is the buzzer.</p>

      <form onSubmit={join} className="mt-10">
        <label htmlFor="pin" className="text-sm font-semibold">Game PIN</label>
        <input
          id="pin" value={pin} inputMode="numeric" autoComplete="off" placeholder="000000" maxLength={7}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setProblem(""); }}
          className="num mt-2 h-20 w-full rounded-3xl bg-white px-6 text-4xl font-bold tracking-[0.12em] outline-offset-4 placeholder:text-line"
          aria-describedby="pin-problem"
        />
        <p id="pin-problem" role="alert" className="mt-2 min-h-6 text-sm font-medium text-zobo">{problem}</p>
        <button disabled={busy} className="mt-1 h-16 w-full rounded-3xl bg-ink text-xl font-semibold text-white disabled:opacity-60">{busy ? "Finding your game" : "Join the game"}</button>
      </form>

      <div className="mt-auto flex justify-between pt-12 font-semibold text-adire">
        <Link href="/host" className="py-3">Host a game</Link>
        <Link href="/demo" className="py-3">Try the demo</Link>
      </div>
    </main>
  );
}
