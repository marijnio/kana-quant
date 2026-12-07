"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  ClipboardPaste,
  ImagePlus,
  Send,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import type { KanaModel, LogEntry } from "@/lib/types";
import { KanaPortrait } from "./KanaAvatar";

interface NewLogComposerProps {
  stockId: number;
  ticker: string;
  lightboxOpen: boolean;
  onLogCreated: (log: LogEntry) => void;
  onSubmittingChange?: (submitting: boolean) => void;
  onOpenLightbox?: (src: string, caption: string) => void;
}

interface PendingImage {
  file: File;
  previewUrl: string;
  dimensions: string | null;
}

export function NewLogComposer({
  stockId,
  ticker,
  lightboxOpen,
  onLogCreated,
  onSubmittingChange,
  onOpenLightbox,
}: NewLogComposerProps) {
  const [image, setImage] = useState<PendingImage | null>(null);
  const [userNote, setUserNote] = useState("");
  const [model, setModel] = useState<KanaModel>("gemini-4-hydrogen");
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const clearImage = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const acceptImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setError({ message: "Please choose a valid PNG, JPEG, WebP, or GIF image." });
        return;
      }

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }

      const url = URL.createObjectURL(file);
      previewUrlRef.current = url;
      setImage({ file, previewUrl: url, dimensions: null });
      setError(null);

      const probe = new Image();
      probe.onload = () => {
        setImage((prev) =>
          prev && prev.previewUrl === url
            ? { ...prev, dimensions: `${probe.naturalWidth}×${probe.naturalHeight}` }
            : prev
        );
      };
      probe.src = url;
    },
    []
  );

  // Reset error when switching stocks
  useEffect(() => {
    setError(null);
  }, [stockId]);

  // Notify parent when log analysis is in flight
  useEffect(() => {
    onSubmittingChange?.(submitting);
    return () => {
      onSubmittingChange?.(false);
    };
  }, [submitting, onSubmittingChange]);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Global Ctrl+V / Cmd+V clipboard image paste listener
  useEffect(() => {
    function handleWindowPaste(event: ClipboardEvent) {
      if (lightboxOpen || submitting) return;
      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            acceptImageFile(file);
            return;
          }
        }
      }
    }

    window.addEventListener("paste", handleWindowPaste);
    return () => window.removeEventListener("paste", handleWindowPaste);
  }, [acceptImageFile, lightboxOpen, submitting]);

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) acceptImageFile(file);
  }

  async function submitLog() {
    if (!image) {
      setError({ message: "Paste (Cmd/Ctrl+V) or drop a chart screenshot first." });
      return;
    }
    if (!userNote.trim()) {
      setError({ message: "Write your pre-trade thesis or note before asking Kana." });
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("image", image.file);
      formData.append("user_note", userNote.trim());
      formData.append("model_used", model);

      const res = await fetch(`/api/stocks/${stockId}/logs`, {
        method: "POST",
        body: formData,
      });

      const payload = (await res.json()) as {
        log?: LogEntry;
        error?: string;
        code?: string;
      };

      if (!res.ok || !payload.log) {
        setError({
          message: payload.error ?? "Failed to analyze chart screenshot.",
          code: payload.code,
        });
        return;
      }

      onLogCreated(payload.log);
      clearImage();
      setUserNote("");
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Network error submitting log.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitLog();
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void submitLog();
    }
  }

  return (
    <section className="rounded-xl border border-[#D4E1EE] bg-white p-4 shadow-sm shadow-sky-900/5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardPaste className="h-4 w-4 text-[#1E88C7]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1E2638]">
            New {ticker} Chart Check-In
          </h2>
        </div>
        <span className="text-[11px] text-[#5D6D84]">
          Global <kbd className="rounded border border-[#CBD7E6] bg-[#F3F7FB] px-1.5 py-0.5 font-mono-num text-[10px] text-[#28354A] shadow-[0_1px_0_#CBD7E6]">Cmd/Ctrl+V</kbd> paste from TradingView
        </span>
      </div>

      <form onSubmit={handleFormSubmit} className="grid gap-3 md:grid-cols-[240px_1fr]">
        {/* Screenshot Dropzone / Preview */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative flex min-h-[136px] flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed transition ${
            isDragging
              ? "border-[#1E88C7] bg-[#E8F5FE]"
              : image
                ? "border-[#C5D6E8] bg-[#F4F8FC]"
                : "border-[#BBD2E8] bg-[#F5FAFE] hover:border-[#1E88C7] hover:bg-[#ECF6FE]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) acceptImageFile(file);
            }}
          />

          {image ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.previewUrl}
                alt="Chart screenshot preview"
                className="h-36 w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/85 via-slate-950/55 to-transparent px-2.5 py-1.5 text-[10px] text-white">
                <span className="font-mono-num truncate">
                  {image.dimensions ?? "Image ready"} ·{" "}
                  {(image.file.size / 1024).toFixed(0)} KB
                </span>
                <button
                  type="button"
                  onClick={clearImage}
                  className="inline-flex items-center gap-0.5 rounded bg-white/95 px-1.5 py-0.5 text-[#B8252E] hover:bg-[#FFE8EA]"
                >
                  <X className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 py-4 text-center"
            >
              <ImagePlus className="h-6 w-6 text-[#1E88C7]" />
              <span className="text-xs font-medium text-[#2C3B52]">
                Paste chart or drop image
              </span>
              <span className="text-[11px] text-[#687A94]">
                Click to browse PNG / JPG / WebP
              </span>
            </button>
          )}
        </div>

        {/* Note + Controls */}
        <div className="flex flex-col justify-between gap-2.5">
          <textarea
            value={userNote}
            onChange={(e) => {
              setUserNote(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={handleTextareaKeyDown}
            rows={3}
            placeholder={`Your pre-trade read on ${ticker} (e.g. "Pulling back to rising AVWAP on lighter volume—wondering if I should add or wait for a tight base.")`}
            className="w-full resize-none rounded-lg border border-[#C9D7E6] bg-[#FAFCFF] px-3 py-2 text-sm text-[#1E2638] placeholder-[#8393AA] outline-none transition focus:border-[#1E88C7] focus:bg-white focus:ring-2 focus:ring-[#1E88C7]/15"
            disabled={submitting}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Model selector */}
            <div className="inline-flex rounded-lg border border-[#D3DFEC] bg-[#F2F6FA] p-0.5">
              <button
                type="button"
                onClick={() => setModel("gemini-4-hydrogen")}
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  model === "gemini-4-hydrogen"
                    ? "bg-white text-[#135D8A] shadow-xs ring-1 ring-[#99D0F0]"
                    : "text-[#5D6D84] hover:text-[#1E2638]"
                }`}
              >
                <Zap className="h-3.5 w-3.5 text-[#1E88C7]" />
                <span>Fast</span>
                <span className="font-mono-num hidden text-[10px] opacity-70 sm:inline">
                  gemini-4-hydrogen
                </span>
              </button>
              <button
                type="button"
                onClick={() => setModel("gemini-4-neon")}
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  model === "gemini-4-neon"
                    ? "bg-white text-[#5640A3] shadow-xs ring-1 ring-[#C6B8F2]"
                    : "text-[#5D6D84] hover:text-[#1E2638]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#6D56BD]" />
                <span>Deep</span>
                <span className="font-mono-num hidden text-[10px] opacity-70 sm:inline">
                  gemini-4-neon
                </span>
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E88C7] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1772A8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? "Kana is reviewing..." : "Log & Ask Kana"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Loading banner */}
      {submitting && (
        <div className="mt-3 flex items-center gap-3.5 rounded-xl border border-[#C9BDF4] bg-[#F5F2FF] px-3.5 py-3">
          <KanaPortrait
            mood="Thinking"
            size="md"
            caption={`Kana (Thinking) — Reviewing ${ticker}`}
            onInspect={onOpenLightbox}
          />
          <div className="text-xs">
            <p className="font-semibold text-[#49378F]">
              Kana is checking the chart against your last 3 logs and the book library...
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#6B5AA8]">
              Model: {model}
            </p>
          </div>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#F5B2B8] bg-[#FFF0F1] px-3 py-2.5 text-xs text-[#9E1F28]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D6353D]" />
          <div>
            <p className="font-medium">{error.message}</p>
            {error.code === "MISSING_API_KEY" && (
              <p className="mt-1 text-[11px] text-[#9E1F28]/90">
                Copy <code className="rounded bg-[#FDE2E4] px-1 text-[#8A1820]">.env.local.example</code> to{" "}
                <code className="rounded bg-[#FDE2E4] px-1 text-[#8A1820]">.env.local</code>, set{" "}
                <code className="rounded bg-[#FDE2E4] px-1 text-[#8A1820]">GEMINI_API_KEY</code>, and restart the
                Next.js server. Your screenshot and note are still ready here.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
