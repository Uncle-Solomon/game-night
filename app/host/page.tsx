"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createRoom } from "@/lib/server";
import { load, save } from "@/lib/storage";

export default function HostStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [passcode, setPasscode] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => setLast(load<string | null>("lastHosted", null)), []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const { pin, hostKey } = await createRoom({ passcode: passcode ?? undefined, avoid: load<string[]>("played", []) });
      save(`host:${pin}`, hostKey);
      save("lastHosted", pin);
      router.push(`/host/${pin}`);
    } catch (err) {
      const { message, code } = err as Error & { code?: string };
      if (code === "passcode") {
        setProblem(passcode == null ? "" : message);
        setPasscode(passcode ?? "");
      } else setProblem(message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-12">
      <h1 className="display text-5xl">Host a game</h1>
      <p className="mt-4 text-lg text-muted">You get a PIN, a QR code for the TV, and a remote control for your phone.</p>
      <form onSubmit={create} className="mt-8">
        {passcode != null && (
          <div className="mb-4">
            <label htmlFor="code" className="text-sm font-semibold">Host passcode</label>
            <input id="code" type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} className="mt-2 h-14 w-full rounded-2xl bg-white px-5 text-lg" />
          </div>
        )}
        <button disabled={busy} className="h-16 w-full rounded-3xl bg-ink text-xl font-semibold text-white disabled:opacity-60">{busy ? "Setting up your game" : "Create a new game"}</button>
        <p role="alert" className="mt-3 min-h-6 text-sm font-medium text-zobo">{problem}</p>
      </form>
      {last && <Link href={`/host/${last}`} className="py-3 font-semibold text-adire">Go back to game {last}</Link>}
      <Link href="/" className="py-3 font-semibold text-adire">Join a game instead</Link>
    </main>
  );
}
