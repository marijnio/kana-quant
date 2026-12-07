"use client";

import type { KanaMood } from "@/lib/types";

export type KanaAvatarMood = KanaMood | "Thinking";

interface KanaAvatarProps {
  mood: KanaAvatarMood;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  ringClassName?: string;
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
    ring: "ring-emerald-500/70",
    bg: "bg-[#E9F9F0]",
    badge: "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]",
  },
  "Taking Notes": {
    ring: "ring-sky-500/70",
    bg: "bg-[#E8F5FE]",
    badge: "border-[#9BD1F2] bg-[#E8F5FE] text-[#135D8A]",
  },
  Skeptical: {
    ring: "ring-amber-500/70",
    bg: "bg-[#FFF6E5]",
    badge: "border-[#F4CF8E] bg-[#FFF6E5] text-[#9A550B]",
  },
  "Wide-Eyed Warning": {
    ring: "ring-rose-500/75",
    bg: "bg-[#FFF0F1]",
    badge: "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]",
  },
  Thinking: {
    ring: "ring-violet-500/70 animate-pulse",
    bg: "bg-[#F3F0FF]",
    badge: "border-[#C9BDF4] bg-[#F3F0FF] text-[#5640A3]",
  },
};

export function KanaAvatar({
  mood,
  size = "md",
  className = "",
  ringClassName,
}: KanaAvatarProps) {
  const style = MOOD_RING_STYLE[mood] ?? MOOD_RING_STYLE["Taking Notes"];
  const imageSrc = MOOD_IMAGE_MAP[mood] ?? MOOD_IMAGE_MAP["Taking Notes"];
  const ringClass = ringClassName ?? style.ring;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ring-2 ${ringClass} ${style.bg} overflow-hidden ${SIZE_MAP[size]} ${className}`}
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
