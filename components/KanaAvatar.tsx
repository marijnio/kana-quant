"use client";

import type { KanaMood } from "@/lib/types";

export type KanaAvatarMood = KanaMood | "Thinking";

interface KanaAvatarProps {
  mood: KanaAvatarMood;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_MAP = {
  xs: "h-6 w-6",
  sm: "h-8 w-8",
  md: "h-11 w-11",
  lg: "h-14 w-14",
  xl: "h-20 w-20",
} as const;

const MOOD_IMAGE_MAP: Record<KanaAvatarMood, string> = {
  "Sharp & Ready": "/kana/sharp-ready.png",
  "Taking Notes": "/kana/taking-notes.png",
  Skeptical: "/kana/skeptical.png",
  "Wide-Eyed Warning": "/kana/wide-eyed-warning.png",
  Thinking: "/kana/thinking.png",
};

const MOOD_RING_STYLE: Record<
  KanaAvatarMood,
  { ring: string; bg: string; badge: string }
> = {
  "Sharp & Ready": {
    ring: "ring-emerald-400/55",
    bg: "bg-[#131a26]",
    badge: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
  },
  "Taking Notes": {
    ring: "ring-sky-400/55",
    bg: "bg-[#131a26]",
    badge: "border-sky-500/35 bg-sky-500/10 text-sky-300",
  },
  Skeptical: {
    ring: "ring-amber-400/55",
    bg: "bg-[#131a26]",
    badge: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  },
  "Wide-Eyed Warning": {
    ring: "ring-rose-400/65",
    bg: "bg-[#131a26]",
    badge: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
  Thinking: {
    ring: "ring-indigo-400/65 animate-pulse",
    bg: "bg-[#131a26]",
    badge: "border-indigo-500/35 bg-indigo-500/10 text-indigo-300",
  },
};

export function KanaAvatar({ mood, size = "md", className = "" }: KanaAvatarProps) {
  const style = MOOD_RING_STYLE[mood] ?? MOOD_RING_STYLE["Taking Notes"];
  const imageSrc = MOOD_IMAGE_MAP[mood] ?? MOOD_IMAGE_MAP["Taking Notes"];

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ring-2 ${style.ring} ${style.bg} overflow-hidden ${SIZE_MAP[size]} ${className}`}
      title={`Kana: ${mood}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt={`Kana (${mood})`}
        className="h-full w-full object-cover object-top"
      />
    </div>
  );
}

export function KanaMoodBadge({ mood }: { mood: KanaAvatarMood }) {
  const style = MOOD_RING_STYLE[mood] ?? MOOD_RING_STYLE["Taking Notes"];

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${style.badge}`}
    >
      <KanaAvatar mood={mood} size="xs" />
      <span>Kana: {mood}</span>
    </span>
  );
}
