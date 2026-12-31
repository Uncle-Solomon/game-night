export const FUNNY_NAMES = [
  "Minister of Jollof", "The Last Born", "Ghana Must Score", "Guesswork Chairman", "Amapiano Professor",
  "Academic Weapon", "Village WiFi", "Professor of Nothing", "Chief Wrong Answer", "Auntie Knows Best",
  "Uncle Statistics", "First Class Vibes", "Plantain Lawyer", "Sleepy Genius", "Late But Correct",
  "Fufu Philosopher", "Chief Overthinker", "Suya Scientist", "Danfo Einstein", "Kelewele King",
  "Trotro Scholar", "Waakye Warrior", "Senior Brother", "Head Girl Energy", "Puff Puff Prefect",
  "Group Chat Admin", "Low Battery", "Buffering...", "Google Is My Pastor", "Spelling Bee Reject",
  "Meat Pie Manager", "Generator Hero", "NEPA Survivor", "Dumsor Survivor", "Chin Chin Champion",
  "Zobo Specialist", "Sobolo Supreme", "Dance Floor Doctor", "Owambe Officer", "Aso Ebi Auditor",
  "Kente Komputer", "Agbada Algorithm", "Gele Architect", "Party Rice Pilot", "The Quiet One",
  "Loud And Wrong", "Extra Meat Please", "Certified Cousin", "Family Lawyer", "Big Brain Bola",
  "Quick Kwame", "Amazing Ama", "Tricky Tunde", "Nimble Nana", "Clever Chioma",
  "Kofi Knows", "Emeka Express", "Sharp Sade", "Yaw The Wise", "Ngozi Nailed It",
];

const BLOCKED = /(fuck|shit|bitch|cunt|nigg|fagg|\brape|nazi|penis|vagina|pussy|dick\b|whore|slut|porn|asshole|bastard|\bsex|\bhoe\b|ashawo|olosho|oloshi|kwasia)/i;

/** Returns a clean display name, or null when it should be refused. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .normalize("NFKC")
    // control characters, zero-width characters and direction marks
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20)
    .trim();
  if (!name || BLOCKED.test(name.replace(/[._\-*]/g, "")) || BLOCKED.test(name)) return null;
  return name;
}
