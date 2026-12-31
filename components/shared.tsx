"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  BookOpen, Calculator, Castle, CircleCheck, Clapperboard, Crown, Film, Flag, Gamepad2, Globe, HelpCircle, House, Landmark, Lightbulb,
  MessageCircle, Music, Puzzle, Quote, Sparkles, UserSearch, type LucideIcon,
} from "lucide-react";
import { categoryById } from "@/shared/categories";

const ICONS: Record<string, LucideIcon> = {
  BookOpen, Calculator, Castle, CircleCheck, Clapperboard, Crown, Film, Flag, Gamepad2, Globe, HelpCircle, House, Landmark, Lightbulb,
  MessageCircle, Music, Puzzle, Quote, Sparkles, UserSearch,
};
export function CategoryIcon({ id, className }: { id: string; className?: string }) {
  const Icon = ICONS[categoryById(id).icon] ?? HelpCircle;
  return <Icon className={className} strokeWidth={1.75} aria-hidden />;
}

/** Colour of each answer. The letter always goes with it, so nobody needs to tell colours apart. */
export const ANSWER = [
  { letter: "A", bg: "bg-palm", text: "text-white", hex: "#0b7a4b" },
  { letter: "B", bg: "bg-gold", text: "text-ink", hex: "#f7b500" },
  { letter: "C", bg: "bg-zobo", text: "text-white", hex: "#c2185b" },
  { letter: "D", bg: "bg-adire", text: "text-white", hex: "#3730c8" },
];
export const GROUP_COLORS = ["#0b7a4b", "#f7b500", "#c2185b", "#3730c8", "#0e7490", "#b45309"];

export const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");
export const ordinal = (n: number) => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

export function QR({ text, className }: { text: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
    let d = "";
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size: m.size, path: d };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges">
      <path d={path} fill="#111114" />
    </svg>
  );
}

/** Counts up or down to a new value. */
export function RollingNumber({ value, from, ms = 900 }: { value: number; from?: number; ms?: number }) {
  const [shown, setShown] = useState(from ?? value);
  useEffect(() => {
    const start = performance.now();
    const a = from ?? shown;
    if (a === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min((t - start) / ms, 1);
      setShown(a + (value - a) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <>{fmt(shown)}</>;
}

export function Notice({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6">
      <h1 className="display text-4xl">{title}</h1>
      <div className="text-lg text-muted">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </main>
  );
}
