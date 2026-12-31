// Every question file in /questions. Add a new file here after you create it.
// Only the server imports this: the answers must never reach a browser.
import "server-only";
import type { Question } from "@/shared/types";
import afrobeats from "@/questions/afrobeats.json";
import bible from "@/questions/bible.json";
import brainTeasers from "@/questions/brain-teasers.json";
import championship from "@/questions/championship.json";
import childhood from "@/questions/childhood.json";
import commonSense from "@/questions/common-sense.json";
import countries from "@/questions/countries.json";
import emojiMovies from "@/questions/emoji-movies.json";
import ghanaianHistory from "@/questions/ghanaian-history.json";
import nigerianHistory from "@/questions/nigerian-history.json";
import nollywood from "@/questions/nollywood.json";
import popCulture from "@/questions/pop-culture.json";
import proverbs from "@/questions/proverbs.json";
import quickMaths from "@/questions/quick-maths.json";
import slang from "@/questions/slang.json";
import trueFalse from "@/questions/true-false.json";
import whoAmI from "@/questions/who-am-i.json";
import worldHistory from "@/questions/world-history.json";

export const BANK = [
  ...afrobeats,
  ...bible,
  ...brainTeasers,
  ...championship,
  ...childhood,
  ...commonSense,
  ...countries,
  ...emojiMovies,
  ...ghanaianHistory,
  ...nigerianHistory,
  ...nollywood,
  ...popCulture,
  ...proverbs,
  ...quickMaths,
  ...slang,
  ...trueFalse,
  ...whoAmI,
  ...worldHistory,
] as Question[];
