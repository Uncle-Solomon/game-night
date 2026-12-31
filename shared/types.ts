/** Types shared by the game server and the screens. */

export type Round = 1 | 2 | 3;
export type QuestionType = "choice" | "truefalse" | "emoji" | "flag" | "whoami";
export type Difficulty = "easy" | "medium" | "hard" | "expert";

/** One entry of the question bank (questions/*.json). */
export interface Question {
  id: string;
  category: string;
  round: Round;
  difficulty: Difficulty;
  type: QuestionType;
  question: string;
  options: string[];
  /** Index into `options`. */
  answer: number;
  explanation: string;
  /** Seconds. */
  time: number;
  points: number;
  reference?: string;
  /** Emoji for "emoji" questions, an image path for "flag" questions. */
  media?: string;
  /** "Who am I?" clues, shown one after another. */
  clues?: string[];
  /** Arithmetic expression that must equal the correct option. Checked by tests. */
  check?: string;
}

export interface Category {
  id: string;
  name: string;
  blurb: string;
  /** lucide icon name */
  icon: string;
}

export type Phase =
  | "lobby"
  | "roundIntro"
  | "vote"
  | "category"
  | "read"
  | "question"
  | "reveal"
  | "leaderboard"
  | "roundEnd"
  | "podium"
  | "awards"
  | "finished";

export type SegmentKind = "normal" | "vote" | "mystery" | "lightning" | "comeback" | "finale" | "tiebreak";

export interface Segment {
  round: Round;
  kind: SegmentKind;
  category: string;
  questions: Question[];
  /** Only for "vote" segments that have not been decided yet. */
  choices?: { category: string; questions: Question[] }[];
}

export type GroupMode = "none" | "countries" | "teams";

export interface Settings {
  categories: string[];
  questionsPerRound: number;
  questionsPerCategory: number;
  /** Multiplies every question timer. */
  timerScale: number;
  difficulty: "easy" | "standard" | "hard";
  powerups: { fifty: boolean; double: boolean; second: boolean };
  audienceVote: boolean;
  mystery: boolean;
  lightning: boolean;
  comeback: boolean;
  groupMode: GroupMode;
  teamNames: string[];
  autoAdvance: boolean;
  leaderboards: boolean;
}

export interface LastResult {
  correct: boolean;
  answered: boolean;
  /** false when this question was not for this player (comeback, sudden death). */
  eligible: boolean;
  gained: number;
  base: number;
  speed: number;
  streakBonus: number;
  doubled: boolean;
  prevStreak: number;
  prevBest: number;
  /** Rank before this question. 0 when nobody had scored yet. */
  rankBefore: number;
  ms: number | null;
}

export interface Answer {
  c: number;
  ms: number;
  /** Second-chance attempt: worth half. */
  second?: boolean;
}

export interface HistoryItem {
  q: string;
  cat: string;
  round: Round;
  ok: boolean;
  c: number | null;
  ms: number | null;
  pts: number;
  /** Answered inside the last two seconds. */
  late?: boolean;
}

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: number;
  group: number | null;
  bot?: number;
  connected: boolean;
  joinedAt: number;
  score: number;
  rounds: [number, number, number];
  streak: number;
  best: number;
  rank: number;
  /** Rank on the last leaderboard. 0 before the first one. */
  prevRank: number;
  worstRank: number;
  power: { fifty: number; double: number; second: number };
  armed: { double: boolean; second: boolean };
  hidden: number[] | null;
  tried: number | null;
  answer: Answer | null;
  vote: number | null;
  last: LastResult | null;
  history: HistoryItem[];
  shouts: number;
  vars: number;
  varOn: boolean;
}

export interface Award {
  id: string;
  title: string;
  detail: string;
  playerId: string;
  name: string;
  avatar: number;
}

export interface Group {
  id: number;
  name: string;
  /** Average score of its members. */
  score: number;
  members: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: number;
  group: number | null;
  score: number;
  rank: number;
  prevRank: number;
  streak: number;
  connected: boolean;
  bot: boolean;
}

export interface PublicQuestion {
  id: string;
  /** 0-based index in its segment, and overall numbering inside the round. */
  number: number;
  total: number;
  type: QuestionType;
  question: string;
  media?: string;
  clues?: string[];
  /** Missing while people are still reading the question. */
  options?: string[];
  /** Seconds this question runs for. */
  time: number;
  points: number;
  double: boolean;
  openedAt: number | null;
  /** Only after the reveal (or for the host). */
  answer?: number;
  explanation?: string;
  reference?: string;
  counts?: number[];
}

export interface BaseView {
  pin: string;
  now: number;
  phase: Phase;
  paused: boolean;
  deadline: number | null;
  /** Milliseconds left when paused. */
  remaining: number | null;
  /** When the current phase began. */
  since: number;
  round: Round;
  locked: boolean;
  segment: { kind: SegmentKind; category: string; index: number; total: number } | null;
  voteOptions: string[] | null;
  voteCounts: number[] | null;
  voteResult: string | null;
  question: PublicQuestion | null;
  answered: number;
  expected: number;
  playerCount: number;
  groupMode: GroupMode;
  groups: Group[];
  voided: boolean;
  gameNumber: number;
  autoAdvance: boolean;
  tvMuted: boolean;
}

export interface TvView extends BaseView {
  role: "tv";
  players: PublicPlayer[];
  boardVisible: boolean;
  eligible: string[] | null;
  roundWinner: { id: string; name: string; avatar: number; score: number } | null;
  champion: string | null;
  awards: Award[] | null;
  varCount: number;
  varShown: boolean;
}

export interface HostView extends Omit<TvView, "role"> {
  role: "host";
  settings: Settings;
  plan: Segment[];
  position: { segment: number; question: number };
  categories: string[];
  bankSize: number;
  customCount: number;
  results: ResultRow[] | null;
}

export interface ResultRow {
  rank: number;
  name: string;
  group: string;
  score: number;
  round1: number;
  round2: number;
  round3: number;
  correct: number;
  answered: number;
  bestStreak: number;
  averageSeconds: number | null;
}

export interface PlayView extends BaseView {
  role: "player";
  me: {
    id: string;
    name: string;
    avatar: number;
    group: number | null;
    score: number;
    rank: number;
    prevRank: number;
    streak: number;
    power: Player["power"];
    armed: Player["armed"];
    enabled: Settings["powerups"];
    hidden: number[] | null;
    tried: number | null;
    answer: number | null;
    vote: number | null;
    last: LastResult | null;
    eligible: boolean;
    varOn: boolean;
    ahead: { name: string; gap: number } | null;
  };
  awards: Award[] | null;
  top: PublicPlayer[];
}

export type View = TvView | HostView | PlayView;

export type ClientMessage =
  | { t: "hello"; role: "tv" }
  | { t: "hello"; role: "host"; key: string }
  | { t: "hello"; role: "player"; token?: string }
  | { t: "join"; name: string; avatar: number; group: number | null }
  | { t: "answer"; q: string; c: number }
  | { t: "vote"; c: number }
  | { t: "power"; p: "fifty" | "double" | "second" }
  | { t: "shout"; s: number }
  | { t: "var" }
  | { t: "avatar"; avatar: number }
  | { t: "host"; cmd: HostCommand };

export type HostCommand =
  | { c: "start" | "next" | "pause" | "resume" | "reveal" | "skipQuestion" | "skipSegment" | "skipRound" }
  | { c: "resetScores" | "end" | "close" | "restart" | "void" | "showVar" | "toggleBoard" | "toggleMute" | "removeBots" | "reshuffle" }
  | { c: "addTime"; seconds: number }
  | { c: "lock"; on: boolean }
  | { c: "kick"; id: string }
  | { c: "rename"; id: string; name: string }
  | { c: "setGroup"; id: string; group: number | null }
  | { c: "bots"; n: number }
  | { c: "settings"; patch: Partial<Settings> }
  | { c: "swap"; segment: number; question: number; choice?: number }
  | { c: "edit"; id: string; patch: Pick<Question, "question" | "options" | "answer" | "explanation"> }
  | { c: "import"; questions: unknown[] };

export type ServerMessage =
  | { t: "view"; v: View }
  | { t: "count"; answered: number; expected: number; now: number }
  | { t: "players"; players: PublicPlayer[]; playerCount: number; now: number }
  | { t: "welcome"; token: string; id: string }
  | { t: "needJoin"; phase: Phase; locked: boolean; groupMode: GroupMode; groups: Group[] }
  | { t: "shout"; s: number; name: string; avatar: number }
  | { t: "kicked" }
  | { t: "closed" }
  | { t: "error"; code: string; message: string };
