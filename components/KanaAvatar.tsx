"use client";

import { Expand } from "lucide-react";
import type { KanaMood } from "@/lib/types";

export type KanaAvatarMood = KanaMood | "Thinking";

interface KanaAvatarProps {
  mood: KanaAvatarMood;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  shape?: "circle" | "rounded";
  className?: string;
  ringClassName?: string;
}

export interface KanaPortraitProps {
  mood: KanaAvatarMood;
  size?: "xs" | "sm" | "md" | "lg" | "full";
  className?: string;
  caption?: string;
  onInspect?: (src: string, caption: string) => void;
}

const SIZE_MAP = {
  xs: "h-6 w-6",
  sm: "h-8 w-8",
  md: "h-11 w-11",
  lg: "h-14 w-14",
  xl: "h-20 w-20",
} as const;

const PORTRAIT_SIZE_MAP = {
  xs: "h-11 w-11 rounded-lg",
  sm: "h-16 w-16 rounded-xl",
  md: "h-20 w-20 rounded-xl",
  lg: "h-32 w-32 rounded-2xl",
  full: "w-full aspect-square rounded-2xl",
} as const;

export const KANA_MOOD_IMAGES: Record<KanaAvatarMood, string> = {
  "Sharp & Ready": "/kana/sharp-ready.png",
  "Taking Notes": "/kana/taking-notes.png",
  Skeptical: "/kana/skeptical.png",
  "Wide-Eyed Warning": "/kana/wide-eyed-warning.png",
  Thinking: "/kana/thinking.png",
};

export const KANA_MOOD_STYLES: Record<
  KanaAvatarMood,
  {
    ring: string;
    border: string;
    dot: string;
    bg: string;
    badge: string;
    callout: string;
    warningText: string;
  }
> = {
  "Sharp & Ready": {
    ring: "ring-emerald-500/70",
    border: "border-[#8AD7AE]",
    dot: "bg-emerald-500",
    bg: "bg-[#E9F9F0]",
    badge: "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]",
    callout: "border-[#B4E6CB] bg-[#F2FCF6]",
    warningText: "text-[#1E3B2B]",
  },
  "Taking Notes": {
    ring: "ring-sky-500/70",
    border: "border-[#8AC7ED]",
    dot: "bg-sky-500",
    bg: "bg-[#E8F5FE]",
    badge: "border-[#9BD1F2] bg-[#E8F5FE] text-[#135D8A]",
    callout: "border-[#B8DCF2] bg-[#F3FAFF]",
    warningText: "text-[#1E3347]",
  },
  Skeptical: {
    ring: "ring-amber-500/70",
    border: "border-[#E9C176]",
    dot: "bg-amber-500",
    bg: "bg-[#FFF6E5]",
    badge: "border-[#F4CF8E] bg-[#FFF6E5] text-[#9A550B]",
    callout: "border-[#F4D49B] bg-[#FFF9ED]",
    warningText: "text-[#4D3212]",
  },
  "Wide-Eyed Warning": {
    ring: "ring-rose-500/75",
    border: "border-[#EE9EA6]",
    dot: "bg-rose-500",
    bg: "bg-[#FFF0F1]",
    badge: "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]",
    callout: "border-[#F4B4BA] bg-[#FFF2F3]",
    warningText: "text-[#6E1A21]",
  },
  Thinking: {
    ring: "ring-violet-500/70 animate-pulse",
    border: "border-[#B7A6EE] ring-2 ring-violet-400/50 animate-pulse",
    dot: "bg-violet-500 animate-pulse",
    bg: "bg-[#F3F0FF]",
    badge: "border-[#C9BDF4] bg-[#F3F0FF] text-[#5640A3]",
    callout: "border-[#C9BDF4] bg-[#F5F2FF]",
    warningText: "text-[#382A6B]",
  },
};

export function KanaAvatar({
  mood,
  size = "md",
  shape = "rounded",
  className = "",
  ringClassName,
}: KanaAvatarProps) {
  const style = KANA_MOOD_STYLES[mood] ?? KANA_MOOD_STYLES["Taking Notes"];
  const imageSrc = KANA_MOOD_IMAGES[mood] ?? KANA_MOOD_IMAGES["Taking Notes"];
  const ringClass = ringClassName ?? style.ring;
  const shapeClass = shape === "circle" ? "rounded-full" : "rounded-lg";

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${shapeClass} ring-2 ${ringClass} ${style.bg} overflow-hidden ${SIZE_MAP[size]} ${className}`}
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

export function KanaPortrait({
  mood,
  size = "lg",
  className = "",
  caption,
  onInspect,
}: KanaPortraitProps) {
  const style = KANA_MOOD_STYLES[mood] ?? KANA_MOOD_STYLES["Taking Notes"];
  const imageSrc = KANA_MOOD_IMAGES[mood] ?? KANA_MOOD_IMAGES["Taking Notes"];
  const inspectCaption = caption ?? `Kana — ${mood}`;
  const baseClass = `relative block shrink-0 overflow-hidden border-2 shadow-sm ${style.border} ${style.bg} ${PORTRAIT_SIZE_MAP[size]} ${className}`;

  const imageEl = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt={`Kana (${mood})`}
        className="h-full w-full object-cover"
      />
    </>
  );

  if (onInspect) {
    return (
      <button
        type="button"
        onClick={() => onInspect(imageSrc, inspectCaption)}
        className={`group cursor-zoom-in transition hover:shadow-md ${baseClass}`}
        title={`Inspect Kana (${mood})`}
        aria-label={`Inspect Kana (${mood}) portrait`}
      >
        {imageEl}
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center justify-center rounded-md border border-white/25 bg-slate-900/75 p-1 text-white opacity-0 shadow-xs backdrop-blur-xs transition group-hover:opacity-100">
          <Expand className="h-3 w-3" />
        </span>
      </button>
    );
  }

  return (
    <div className={baseClass} title={`Kana: ${mood}`}>
      {imageEl}
    </div>
  );
}

export function KanaMoodBadge({ mood }: { mood: KanaAvatarMood }) {
  const style = KANA_MOOD_STYLES[mood] ?? KANA_MOOD_STYLES["Taking Notes"];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${style.badge}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
      <span>Kana: {mood}</span>
    </span>
  );
}
