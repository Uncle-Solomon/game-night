import type { Award, HistoryItem, Player } from "./types";

const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** End-of-game awards. Each player gets at most two, so the fun is spread around. */
export function computeAwards(players: Player[]): Award[] {
  const won = new Map<string, number>();
  const awards: Award[] = [];

  const give = (id: string, title: string, score: (p: Player) => number | null, detail: (value: number, p: Player) => string) => {
    const ranked = players
      .map((p) => ({ p, v: score(p) }))
      .filter((x): x is { p: Player; v: number } => x.v != null)
      .sort((a, b) => b.v - a.v || a.p.joinedAt - b.p.joinedAt);
    const pick = ranked.find((x) => (won.get(x.p.id) ?? 0) < 2);
    if (!pick) return;
    won.set(pick.p.id, (won.get(pick.p.id) ?? 0) + 1);
    awards.push({ id, title, detail: detail(pick.v, pick.p), playerId: pick.p.id, name: pick.p.name, avatar: pick.p.avatar });
  };

  const right = (p: Player, cats?: string[]) => p.history.filter((h) => h.ok && (!cats || cats.includes(h.cat)));
  const times = (list: HistoryItem[]) => list.flatMap((h) => (h.ms != null ? [h.ms] : []));
  const seconds = (ms: number) => (ms / 1000).toFixed(1);

  give("fastest", "Fastest Fingers", (p) => (right(p).length >= 3 ? -average(times(right(p))) : null), (v) => `Correct in ${seconds(-v)} seconds on average`);
  give("streak", "On Fire", (p) => (p.best >= 3 ? p.best : null), (v) => `${v} correct answers in a row`);
  give("bible", "Bible Scholar", (p) => right(p, ["bible"]).length || null, (v) => `${v} right in the Bible Challenge`);
  give("maths", "Human Calculator", (p) => right(p, ["quick-maths"]).length || null, (v) => `${v} right in Quick Mathematics`);
  give("comeback", "Comeback King", (p) => (p.worstRank - p.rank >= 2 ? p.worstRank - p.rank : null), (v, p) => `Climbed ${v} places to finish ${p.rank === 1 ? "first" : `number ${p.rank}`}`);
  give("wrong", "Confidently Wrong", (p) => {
    const wrong = p.history.filter((h) => !h.ok && h.ms != null && h.c != null);
    return wrong.length >= 3 ? -average(times(wrong)) : null;
  }, (v) => `Wrong in just ${seconds(-v)} seconds on average`);
  give("buzzer", "Professional Guesser", (p) => p.history.filter((h) => h.ok && h.late).length || null, (v) => `${v} correct ${v === 1 ? "answer" : "answers"} in the last two seconds`);
  give("var", "Chief Complainer", (p) => (p.vars >= 2 ? p.vars : null), (v) => `Asked for ${v} VAR checks`);
  give("loud", "Loudest in the Room", (p) => (p.shouts >= 5 ? p.shouts : null), (v) => `${v} reactions sent to the TV`);
  return awards;
}
