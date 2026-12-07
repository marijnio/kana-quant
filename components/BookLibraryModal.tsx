"use client";

import { useEffect } from "react";
import { BookOpen, X } from "lucide-react";
import type { BookLibraryInfo } from "@/lib/types";
import { KanaAvatar } from "./KanaAvatar";

interface BookLibraryModalProps {
  open: boolean;
  library: BookLibraryInfo | null;
  onClose: () => void;
}

export function BookLibraryModal({ open, library, onClose }: BookLibraryModalProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Kana Local Book Library"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#27334b] bg-[#101520] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1f293d] bg-[#0c1019] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <KanaAvatar mood="Taking Notes" size="sm" />
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <BookOpen className="h-4 w-4 text-sky-400" />
                <span>Kana&apos;s Local Book Stack</span>
              </h2>
              <p className="font-mono-num text-[11px] text-slate-400">
                {library?.available
                  ? `${library.books.length} books indexed from ${library.directory}`
                  : "No local book index detected"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Close library modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {!library || library.books.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No markdown books found in ./sources or ./books.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {library.books.map((book) => (
                <div
                  key={book.file}
                  className="rounded-lg border border-[#1f293d] bg-[#141a27] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono-num rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                      #{book.index}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-500">
                      {book.targetChapters}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-xs font-semibold text-slate-100">
                    {book.title}
                  </h3>
                  <p className="text-[11px] text-slate-400">{book.author}</p>
                  <p className="font-mono-num mt-1 truncate text-[10px] text-slate-500">
                    {book.file}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
