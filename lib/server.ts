/** Address of the game server. */
export const GAME_SERVER = (process.env.NEXT_PUBLIC_GAME_SERVER ?? "http://localhost:8787").replace(/\/$/, "");

export async function createRoom(input: { passcode?: string; avoid?: string[] }): Promise<{ pin: string; hostKey: string }> {
  let res: Response;
  try {
    res = await fetch(`${GAME_SERVER}/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  } catch {
    throw Object.assign(new Error("Can't reach the game server. Check your connection and try again."), { code: "network" });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.message ?? "The game couldn't be created. Try again."), { code: body.error });
  return body;
}

export async function findRoom(pin: string): Promise<{ exists: boolean }> {
  const res = await fetch(`${GAME_SERVER}/rooms/${pin}`);
  return res.json();
}
