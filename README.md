# Big Brain Owambe

A live party quiz show for a room full of people. The TV is the stage, every phone is a buzzer, and nobody installs anything.

- **Screens:** Next.js 16, TypeScript, Tailwind CSS and Motion, hosted on Vercel
- **Game server:** one Cloudflare Durable Object per game, which owns the clock, the answers and the scores
- **Questions:** 598, in `questions/*.json`

Running an event? Read [HOSTING_GUIDE.md](HOSTING_GUIDE.md) instead.

## The pages

| Page | What it is |
|---|---|
| `/` | Join with a PIN |
| `/host` | Create a game, then control it from `/host/PIN` |
| `/tv/PIN` | The big screen |
| `/play/PIN` | A player's phone |
| `/demo` | TV, phone and remote side by side, with simulated players |

## Run it on your computer

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local
cp server/.dev.vars.example server/.dev.vars
npm run dev
```

Open http://localhost:3000. The game server runs on port 8787. `BANK_KEY` must be the same in both files.

## How it fits together

```
 TV, phones, host remote ──── WebSocket ────► Cloudflare Worker ──► one GameRoom per PIN
        │                                                             (clock, scores, storage)
        └── pages from Vercel ◄── /api/bank ── fetched with a secret key when a game is created
```

- `shared/engine.ts` holds every rule of the game and knows nothing about networks, which is why it can be tested on its own.
- `server/src/room.ts` connects the engine to WebSockets, timers and storage.
- `components/TvApp.tsx`, `PlayApp.tsx` and `HostApp.tsx` draw what the server sends them. They decide nothing.

**Fair play.** Phones and the TV never receive the correct answer, or even the options, before the server says so. Answer times come from the server's clock. Only the first answer counts. `npm run check:leak` proves that no question text ends up in files a browser can download.

**Dropped connections.** Each phone keeps a private token, so it returns to the same player and score. The room saves every change, so it also survives a server restart.

## Storage

There is no separate database to set up. Each room has its own private SQLite database, and creates this table by itself:

```sql
CREATE TABLE docs (k TEXT PRIMARY KEY, v TEXT NOT NULL);
```

| Key | Holds |
|---|---|
| `state` | Phase, timers, settings, the question plan |
| `p:<id>` | One player: name, score, streak, power-ups, answer history |
| `bank` | The questions available to this game |
| `hostKey` | The secret that controls the game |

A room deletes itself 24 hours after it was last used.

## Change the questions

Edit the files in `questions/`. Each question looks like this:

```json
{
  "id": "bible-r1-01",
  "category": "bible",
  "round": 1,
  "difficulty": "easy",
  "type": "choice",
  "question": "Who built the ark?",
  "options": ["Moses", "Noah", "Abraham", "Jonah"],
  "answer": 1,
  "explanation": "It took his family and the animals through the flood.",
  "time": 15,
  "points": 1000,
  "reference": "Genesis 6:13–22"
}
```

`answer` counts from 0. `type` is `choice`, `truefalse`, `emoji` (put the emojis in `media`), `flag` (an image path in `media`) or `whoami` (three `clues`). A sum can have a `check`, such as `"17*6"`, which the checker works out for itself.

Then run:

```bash
npm run questions:check
```

Push to `main` and Vercel publishes the change. New games pick it up within a minute, and the game server doesn't need updating. To add a category, create the file, then list it in `lib/bank.ts` and `shared/categories.ts`.

For one-off questions about your own family, use **Questions → Add your own** on the host page. They last for that game only.

## Tests

```bash
npm test                  # scoring and game rules
npm run questions:check   # every question, with sums recalculated
npm run typecheck
npm run build && npm run check:leak
npm run test:load         # a full game with 100 phones, needs `npm run dev`
npm run test:load -- 60 https://your-server.workers.dev    # the same against a live server
```

For a live server with `ALLOWED_ORIGINS` set, add `ORIGIN=https://your-app.vercel.app` in front of the last command.

## Deploy

**Vercel (screens and questions).** Import this repository. Add two environment variables, then deploy:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_GAME_SERVER` | The Worker's address |
| `BANK_KEY` | A long random secret: `openssl rand -hex 32` |

**Cloudflare (game server).**

```bash
npx wrangler login
npx wrangler secret put BANK_KEY -c server/wrangler.jsonc    # same value as on Vercel
npm run deploy:server
```

`BANK_URL` and `ALLOWED_ORIGINS` are in `server/wrangler.jsonc`. Change them if the site moves to another address. To make hosts type a passcode before creating a game, set one with `npx wrangler secret put HOST_PASSCODE -c server/wrangler.jsonc`.

You only need to redeploy the game server when something in `server/` or `shared/` changes.

## Cost

Both free plans are enough. A game with 50 phones uses a tiny part of Cloudflare's 100,000 free requests a day. Vercel's free plan is for non-commercial use, so charging for tickets would need a paid plan.

## Keep this repository private

It contains every question with its answer.
