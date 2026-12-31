import type { Category } from "./types";

export const CATEGORIES: Category[] = [
  { id: "brain-teasers", name: "Brain Teasers", blurb: "Riddles, logic and tricks", icon: "Puzzle" },
  { id: "quick-maths", name: "Quick Mathematics", blurb: "Mental arithmetic at speed", icon: "Calculator" },
  { id: "nigerian-history", name: "Nigerian History", blurb: "People, places and turning points", icon: "Landmark" },
  { id: "ghanaian-history", name: "Ghanaian History", blurb: "From the Gold Coast to today", icon: "Castle" },
  { id: "world-history", name: "World History", blurb: "The rest of the planet", icon: "Globe" },
  { id: "bible", name: "Bible Challenge", blurb: "How closely were you listening?", icon: "BookOpen" },
  { id: "emoji-movies", name: "Emoji Movies", blurb: "Name the film from the emojis", icon: "Clapperboard" },
  { id: "afrobeats", name: "Afrobeats Challenge", blurb: "Artists, albums and hits", icon: "Music" },
  { id: "nollywood", name: "Nollywood & Ghallywood", blurb: "Films, stars and classics", icon: "Film" },
  { id: "proverbs", name: "Complete the Proverb", blurb: "Finish what the elders started", icon: "Quote" },
  { id: "slang", name: "Nigerian & Ghanaian Slang", blurb: "What does it actually mean?", icon: "MessageCircle" },
  { id: "countries", name: "Guess the Country", blurb: "Flags, landmarks and clues", icon: "Flag" },
  { id: "who-am-i", name: "Who Am I?", blurb: "Three clues, one famous person", icon: "UserSearch" },
  { id: "true-false", name: "True or False", blurb: "Facts that sound made up", icon: "CircleCheck" },
  { id: "common-sense", name: "Common Sense Challenge", blurb: "Easy. Until it isn't.", icon: "Lightbulb" },
  { id: "childhood", name: "Childhood Unlocked", blurb: "Who remembers the good old days?", icon: "Gamepad2" },
  { id: "pop-culture", name: "Pop Culture & Chaos", blurb: "Music, film, football, internet", icon: "Sparkles" },
  { id: "championship", name: "Championship Round", blurb: "The hardest questions we have", icon: "Crown" },
];

export const CUSTOM_CATEGORY: Category = { id: "house", name: "House Questions", blurb: "Written by your host", icon: "House" };

export const categoryById = (id: string): Category =>
  [...CATEGORIES, CUSTOM_CATEGORY].find((c) => c.id === id) ?? { id, name: id, blurb: "", icon: "HelpCircle" };

export const ROUND_NAMES: Record<1 | 2 | 3, { name: string; line: string }> = {
  1: { name: "The Warm-Up", line: "Easy points. Take them." },
  2: { name: "The Heat Is On", line: "Harder questions, bigger points." },
  3: { name: "The Championship", line: "Everything is worth double. Nobody is safe." },
};

export const SHOUTS = ["😂", "🔥", "😱", "👏", "No way!", "Robbed!", "Too easy!", "Again!"];
