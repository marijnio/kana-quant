"use client";

import { useEffect, useState } from "react";

type TickerLogoSize = "xs" | "sm" | "md" | "lg";

interface TickerLogoProps {
  ticker: string;
  companyName?: string | null;
  size?: TickerLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<TickerLogoSize, string> = {
  xs: "h-4 w-4 text-[8px]",
  sm: "h-6 w-6 text-[10px]",
  md: "h-7 w-7 text-[11px]",
  lg: "h-9 w-9 text-xs",
};

const FALLBACK_PALETTES = [
  "bg-[#E3F1FC] text-[#145C8A]",
  "bg-[#E7F6EE] text-[#176840]",
  "bg-[#F3EEFB] text-[#563CA6]",
  "bg-[#FFF2E2] text-[#9A530B]",
  "bg-[#FCEBF0] text-[#9E294D]",
  "bg-[#EAEFF7] text-[#354661]",
] as const;

function getPaletteForTicker(ticker: string): string {
  let hash = 0;
  for (let i = 0; i < ticker.length; i += 1) {
    hash = (hash * 31 + ticker.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
}

function getMonogramText(ticker: string): string {
  const cleaned = ticker.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  if (!cleaned) return "?";
  return cleaned.slice(0, cleaned.length <= 3 ? cleaned.length : 2);
}

export function TickerLogo({
  ticker,
  companyName,
  size = "sm",
  className = "",
}: TickerLogoProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [ticker]);

  const sizeClass = SIZE_CLASSES[size];
  const label = companyName ? `${companyName} (${ticker})` : ticker;

  if (failed) {
    const palette = getPaletteForTicker(ticker);
    return (
      <span
        className={`font-mono-num inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight ring-1 ring-[#1E2638]/12 select-none ${sizeClass} ${palette} ${className}`}
        title={label}
        aria-hidden="true"
      >
        {getMonogramText(ticker)}
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-[#1E2638]/12 ${
        loaded ? "bg-white" : "bg-[#EDF3F9]"
      } ${sizeClass} ${className}`}
      title={label}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/logos/${encodeURIComponent(ticker)}`}
        alt={`${companyName ?? ticker} logo`}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover transition-opacity duration-150 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
  );
}
