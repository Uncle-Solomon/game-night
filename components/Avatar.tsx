const GELE = "M11 21 C5 10 17 2 24 8 C32 0 44 9 37 21 C30 15.5 18 15.5 11 21Z";
const FILA = "M13.4 20.5 C12 9 20 7 28 7.5 C36 8 37 13 34.6 20.5 C28 17.5 20 17.5 13.4 20.5Z";
const LOW = "M13.5 23 C12.5 9.5 35.5 9.5 34.5 23 C31.5 17 16.5 17 13.5 23Z";
const AFRO = "M24 6 C36 5 42 16 38 27 C36 33 12 33 10 27 C6 16 12 5 24 6Z";
const BRAIDS = "M12 23 C11 8 37 8 36 23 L38 40 L30 40 L30 20 L18 20 L18 40 L10 40Z";
const [PALM, GOLD, ZOBO, ADIRE, INK, WHITE, SILVER] = ["#0b7a4b", "#f7b500", "#c2185b", "#3730c8", "#111114", "#ffffff", "#d9d9df"];

/** label, background, clothes, skin, headwear shape and colour, hair behind the head, glasses */
const LOOKS: [string, string, string, string, string, string, string?, boolean?][] = [
  ["Green cap", GOLD, PALM, "#7a4a2a", FILA, PALM],
  ["Afro", ZOBO, WHITE, "#5c3a21", LOW, INK, AFRO],
  ["Gold head wrap", PALM, GOLD, "#4a2e1b", GELE, GOLD],
  ["Short hair", ADIRE, WHITE, "#8a5633", LOW, INK],
  ["Pink cap", SILVER, INK, "#6b4226", FILA, ZOBO],
  ["Braids", GOLD, ADIRE, "#5c3a21", LOW, INK, BRAIDS],
  ["Blue head wrap", ZOBO, GOLD, "#4a2e1b", GELE, ADIRE],
  ["Gold cap", ADIRE, GOLD, "#6b4226", FILA, GOLD],
  ["Short hair and glasses", PALM, WHITE, "#7a4a2a", LOW, INK, undefined, true],
  ["Silver hair", ADIRE, ZOBO, "#8a5633", LOW, SILVER, AFRO, true],
  ["Pink head wrap", GOLD, ZOBO, "#7a4a2a", GELE, ZOBO],
  ["White cap", ZOBO, WHITE, "#4a2e1b", FILA, WHITE],
  ["Braids and glasses", SILVER, PALM, "#8a5633", LOW, INK, BRAIDS, true],
  ["Green head wrap", ADIRE, PALM, "#5c3a21", GELE, PALM],
  ["Afro and glasses", PALM, GOLD, "#6b4226", LOW, INK, AFRO, true],
  ["Blue cap", GOLD, WHITE, "#5c3a21", FILA, ADIRE],
];
export const AVATAR_LABELS = LOOKS.map((l) => l[0]);

export function Avatar({ id, className = "size-12", mood = "happy" }: { id: number; className?: string; mood?: "happy" | "sad" }) {
  const [, bg, cloth, skin, hat, hatFill, back, glasses] = LOOKS[id % LOOKS.length];
  return (
    <svg viewBox="0 0 48 48" className={`shrink-0 rounded-full ${className}`} aria-hidden="true">
      <rect width="48" height="48" fill={bg} />
      {back && <path d={back} fill={hatFill === SILVER ? SILVER : INK} />}
      <ellipse cx="24" cy="49" rx="17" ry="12" fill={cloth} />
      <circle cx="24" cy="25" r="10.5" fill={skin} />
      <path d={hat} fill={hatFill} />
      <circle cx="20.2" cy="25" r="1.3" fill={INK} />
      <circle cx="27.8" cy="25" r="1.3" fill={INK} />
      {glasses && (
        <g fill="none" stroke={WHITE} strokeWidth="1.1">
          <circle cx="20" cy="25" r="3.3" />
          <circle cx="28" cy="25" r="3.3" />
          <path d="M23.3 25h1.4" />
        </g>
      )}
      <path d={mood === "happy" ? "M20.5 29.6 Q24 32.8 27.5 29.6" : "M20.5 31.6 Q24 28.8 27.5 31.6"} stroke={INK} strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
