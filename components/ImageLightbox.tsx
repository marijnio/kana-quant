"use client";

import { useEffect, useState } from "react";
import { Download, X, ZoomIn, ZoomOut } from "lucide-react";

interface ImageLightboxProps {
  src: string | null;
  caption?: string;
  onClose: () => void;
}

export function ImageLightbox({ src, caption, onClose }: ImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/88 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chart screenshot lightbox"
    >
      <div
        className="flex items-center justify-between gap-4 border-b border-[#D4E1EE] bg-white/95 px-4 py-3 text-[#1E2638]"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="truncate text-xs font-medium text-[#1E2638]">
          {caption ?? "Chart Screenshot"}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1 text-xs font-medium text-[#1E2638] transition hover:bg-[#E8F5FE]"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            <span>{zoomed ? "Fit" : "Zoom"}</span>
          </button>
          <a
            href={src}
            download
            className="inline-flex items-center gap-1 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1 text-xs font-medium text-[#1E2638] transition hover:bg-[#E8F5FE]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#CFDCEB] bg-[#F8FBFE] p-1.5 text-[#1E2638] transition hover:bg-[#E8F5FE]"
            aria-label="Close lightbox"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={caption ?? "Full-size trading chart"}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={`rounded-lg border border-white/10 shadow-2xl transition ${
            zoomed
              ? "max-w-none cursor-zoom-out"
              : "max-h-full max-w-full cursor-zoom-in object-contain"
          }`}
        />
      </div>
    </div>
  );
}
