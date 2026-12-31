import { createHash, timingSafeEqual } from "node:crypto";
import type { Question } from "@/shared/types";
import { BANK } from "@/lib/bank";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Hands the full question bank, answers included, to the game server and to nobody else. */
export async function GET(req: Request) {
  const key = process.env.BANK_KEY;
  const given = req.headers.get("x-bank-key") ?? "";
  if (!key || !timingSafeEqual(digest(given), digest(key))) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(BANK satisfies Question[], { headers: { "cache-control": "no-store" } });
}
