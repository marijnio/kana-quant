"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import type {
  BackupInspectResult,
  BackupRestoreResult,
  BackupSummary,
} from "@/lib/types";
import { KanaPortrait } from "./KanaAvatar";

interface BackupRestoreModalProps {
  open: boolean;
  onClose: () => void;
  onRestored: () => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function formatIsoTimestamp(iso: string | null): string {
  if (!iso) return "Unknown timestamp";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractFilenameFromDisposition(header: string | null): string {
  if (!header) return "kana-backup.zip";
  const match = header.match(/filename="?([^"]+)"?/i);
  return match?.[1] || "kana-backup.zip";
}

export function BackupRestoreModal({
  open,
  onClose,
  onRestored,
}: BackupRestoreModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [summary, setSummary] = useState<BackupSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<BackupInspectResult | null>(
    null
  );
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<BackupRestoreResult | null>(
    null
  );
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/backup?meta=1", { cache: "no-store" });
      const data = (await res.json()) as BackupSummary & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to read database summary.");
      }
      setSummary(data);
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "Failed to read database summary."
      );
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setDownloadSuccess(null);
    setDownloadError(null);
    setSelectedFile(null);
    setInspectResult(null);
    setInspectError(null);
    setRestoreResult(null);
    setRestoreError(null);
    void fetchSummary();
  }, [open, fetchSummary]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !restoring) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, restoring, onClose]);

  const handleDownloadBackup = useCallback(async () => {
    setDownloading(true);
    setDownloadSuccess(null);
    setDownloadError(null);
    try {
      const res = await fetch("/api/backup", { cache: "no-store" });
      if (!res.ok) {
        let message = "Failed to export backup archive.";
        try {
          const errData = (await res.json()) as { error?: string };
          if (errData.error) message = errData.error;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(message);
      }

      const filename = extractFilenameFromDisposition(
        res.headers.get("Content-Disposition")
      );
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setDownloadSuccess(`Downloaded ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Failed to export backup."
      );
    } finally {
      setDownloading(false);
    }
  }, []);

  const inspectFile = useCallback(async (file: File) => {
    setSelectedFile(file);
    setInspecting(true);
    setInspectResult(null);
    setInspectError(null);
    setRestoreResult(null);
    setRestoreError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", "inspect");

      const res = await fetch("/api/backup/restore", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as BackupInspectResult & { error?: string };
      if (!res.ok || !data.valid) {
        throw new Error(data.error ?? "Uploaded file is not a valid Kana backup.");
      }
      setInspectResult(data);
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : "Failed to inspect backup file."
      );
      setSelectedFile(null);
    } finally {
      setInspecting(false);
    }
  }, []);

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      void inspectFile(file);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (inspecting || restoring) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void inspectFile(file);
    }
  }

  function handleResetSelection() {
    setSelectedFile(null);
    setInspectResult(null);
    setInspectError(null);
    setRestoreError(null);
  }

  async function handleConfirmRestore() {
    if (!selectedFile || restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("mode", "restore");

      const res = await fetch("/api/backup/restore", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as BackupRestoreResult & { error?: string };
      if (!res.ok || !data.restored) {
        throw new Error(data.error ?? "Failed to restore backup archive.");
      }

      setRestoreResult(data);
      setSummary(data.summary);
      setInspectResult(null);
      setSelectedFile(null);
      await onRestored();
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : "Failed to restore backup archive."
      );
    } finally {
      setRestoring(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!restoring) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Backup and Restore Kana Database"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#D0DFEE] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#C22F30] bg-[#DC3B3B] px-5 py-3.5 text-white">
          <div className="flex items-center gap-3.5">
            <KanaPortrait mood="Sharp & Ready" size="sm" className="border-white/85" />
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Database className="h-4 w-4 text-white" />
                <span>Backup &amp; Restore History</span>
              </h2>
              <p className="text-[11px] text-red-100">
                Export or restore your SQLite journal, chart screenshots, and logos
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={restoring}
            onClick={onClose}
            className="rounded-md p-1.5 text-red-100 hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Close backup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Export / Download Backup Card */}
          <section className="rounded-xl border border-[#DCE7F2] bg-[#F8FBFE] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#263348]">
                  <Archive className="h-3.5 w-3.5 text-[#1E88C7]" />
                  <span>1. Download Full Backup (.zip)</span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#52627A]">
                  Creates a consistent snapshot of <code className="rounded bg-[#E8F1FA] px-1 py-0.5 text-[11px] text-[#1D3554]">journal.db</code> (including WAL changes), all chart screenshots, and cached ticker logos.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                disabled={downloading || restoring}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#1E88C7] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1772A8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Creating ZIP...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Full Backup (.zip)</span>
                  </>
                )}
              </button>
            </div>

            {/* Current live stats */}
            <div className="mt-3 border-t border-[#E2ECF5] pt-3">
              {loadingSummary ? (
                <p className="flex items-center gap-1.5 text-[11px] text-[#5D6E87]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Reading current database stats...</span>
                </p>
              ) : summaryError ? (
                <p className="text-[11px] text-[#B4232B]">{summaryError}</p>
              ) : summary ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {summary.counts.stocks}{" "}
                    {summary.counts.stocks === 1 ? "ticker" : "tickers"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {summary.counts.logs}{" "}
                    {summary.counts.logs === 1 ? "log" : "logs"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {summary.counts.chatMessages}{" "}
                    {summary.counts.chatMessages === 1 ? "chat msg" : "chat msgs"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {summary.counts.screenshots}{" "}
                    {summary.counts.screenshots === 1 ? "screenshot" : "screenshots"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {summary.counts.logos}{" "}
                    {summary.counts.logos === 1 ? "logo" : "logos"}
                  </span>
                  <span className="font-mono-num ml-auto text-[#5A6A82]">
                    Total: {formatBytes(summary.totalBytes)}
                  </span>
                </div>
              ) : null}
            </div>

            {downloadSuccess && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#9EE0BA] bg-[#E9F9F0] px-3 py-2 text-xs text-[#146B40]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="font-mono-num">{downloadSuccess}</span>
              </div>
            )}

            {downloadError && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#F5B2B8] bg-[#FFF0F1] px-3 py-2 text-xs text-[#B4232B]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}
          </section>

          {/* Upload / Restore Backup Card */}
          <section className="rounded-xl border border-[#DCE7F2] bg-white p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#263348]">
              <Upload className="h-3.5 w-3.5 text-[#DC3B3B]" />
              <span>2. Upload &amp; Restore Backup (.zip)</span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#52627A]">
              Upload a previously exported Kana backup archive to inspect its contents and restore your trading journal history.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleFileInputChange}
              className="hidden"
            />

            {/* Success Banner */}
            {restoreResult && (
              <div className="mt-3 rounded-xl border border-[#9EE0BA] bg-[#E9F9F0] p-4 text-[#146B40]">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="flex-1 text-xs">
                    <p className="font-semibold">
                      Backup restored successfully
                    </p>
                    <p className="font-mono-num mt-1">
                      Restored {restoreResult.summary.counts.stocks} tickers,{" "}
                      {restoreResult.summary.counts.logs} logs,{" "}
                      {restoreResult.summary.counts.chatMessages} chat messages,{" "}
                      {restoreResult.summary.counts.screenshots} screenshots, and{" "}
                      {restoreResult.summary.counts.logos} logos.
                    </p>
                    {restoreResult.missingScreenshots > 0 && (
                      <p className="mt-1 text-[#9A550B]">
                        Note: {restoreResult.missingScreenshots} log{" "}
                        {restoreResult.missingScreenshots === 1
                          ? "entry references"
                          : "entries reference"}{" "}
                        screenshots not included in this archive.
                      </p>
                    )}
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md bg-[#146B40] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0F5331]"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Dropzone (shown when not previewing a file) */}
            {!inspectResult && !inspecting && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!restoring) fileInputRef.current?.click();
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !restoring) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!restoring) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${
                  dragging
                    ? "border-[#1E88C7] bg-[#EBF6FE]"
                    : "border-[#C5D5E6] bg-[#F8FBFE] hover:border-[#8BBFE2] hover:bg-[#F1F8FE]"
                }`}
              >
                <FileArchive className="h-7 w-7 text-[#1E88C7]" />
                <p className="mt-2 text-xs font-semibold text-[#1E2638]">
                  Drop a Kana <span className="font-mono-num">.zip</span> backup
                  here or click to browse
                </p>
                <p className="mt-1 text-[11px] text-[#66778F]">
                  Validates archive structure and SQLite integrity before making any changes
                </p>
              </div>
            )}

            {/* Inspecting Spinner */}
            {inspecting && (
              <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-[#DCE7F2] bg-[#F8FBFE] py-8 text-xs text-[#4A5A72]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1E88C7]" />
                <span>Inspecting &amp; verifying backup archive...</span>
              </div>
            )}

            {/* Validation / Restore Error */}
            {(inspectError || restoreError) && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#F5B2B8] bg-[#FFF0F1] px-3 py-2.5 text-xs text-[#B4232B]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{restoreError ?? inspectError}</span>
              </div>
            )}

            {/* Preview & Confirmation Panel */}
            {inspectResult && (
              <div className="mt-3 space-y-3 rounded-xl border border-[#B8DCF2] bg-[#F5FAFE] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-num text-xs font-semibold text-[#1E2638]">
                      {inspectResult.fileName}
                    </p>
                    <p className="font-mono-num mt-0.5 text-[11px] text-[#5A6A82]">
                      {formatBytes(inspectResult.fileBytes)} ·{" "}
                      {inspectResult.createdAt
                        ? `Created ${formatIsoTimestamp(inspectResult.createdAt)}`
                        : "Legacy backup (no manifest timestamp)"}
                    </p>
                  </div>
                  <span className="rounded-md border border-[#9EE0BA] bg-[#E9F9F0] px-2 py-0.5 text-[10px] font-semibold text-[#146B40]">
                    SQLite Integrity OK
                  </span>
                </div>

                {/* Counts */}
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {inspectResult.counts.stocks}{" "}
                    {inspectResult.counts.stocks === 1 ? "ticker" : "tickers"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {inspectResult.counts.logs}{" "}
                    {inspectResult.counts.logs === 1 ? "log" : "logs"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {inspectResult.counts.chatMessages}{" "}
                    {inspectResult.counts.chatMessages === 1
                      ? "chat msg"
                      : "chat msgs"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {inspectResult.counts.screenshots}{" "}
                    {inspectResult.counts.screenshots === 1
                      ? "screenshot"
                      : "screenshots"}
                  </span>
                  <span className="font-mono-num rounded-md border border-[#D4E2F0] bg-white px-2 py-0.5 font-medium text-[#1E2638]">
                    {inspectResult.counts.logos}{" "}
                    {inspectResult.counts.logos === 1 ? "logo" : "logos"}
                  </span>
                </div>

                {/* Tickers preview */}
                {inspectResult.tickers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#52627A]">
                      Tickers:
                    </span>
                    {inspectResult.tickers.map((ticker) => (
                      <span
                        key={ticker}
                        className="font-mono-num rounded bg-[#E8F5FE] px-1.5 py-0.5 text-[11px] font-semibold text-[#135D8A]"
                      >
                        {ticker}
                      </span>
                    ))}
                    {inspectResult.totalTickers > inspectResult.tickers.length && (
                      <span className="font-mono-num text-[11px] text-[#5A6A82]">
                        +{inspectResult.totalTickers - inspectResult.tickers.length}{" "}
                        more
                      </span>
                    )}
                  </div>
                )}

                {/* Missing screenshots warning */}
                {inspectResult.missingScreenshots > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-[#F4CF8E] bg-[#FFF6E5] px-3 py-2 text-[11px] text-[#9A550B]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {inspectResult.missingScreenshots}{" "}
                      {inspectResult.missingScreenshots === 1
                        ? "log entry references a screenshot"
                        : "log entries reference screenshots"}{" "}
                      missing from this archive. Metadata and notes will still restore.
                    </span>
                  </div>
                )}

                {/* Caution notice */}
                <div className="flex flex-col gap-2 rounded-lg border border-[#F4CF8E] bg-[#FFF9ED] px-3 py-2.5 text-[11px] text-[#7A4309] sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                    <span>
                      Restoring replaces your current database, screenshots, and cached logos.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={downloading || restoring}
                    onClick={() => void handleDownloadBackup()}
                    className="shrink-0 text-left font-semibold text-[#135D8A] underline decoration-[#8CC9ED] underline-offset-2 hover:text-[#0E4668] disabled:opacity-50"
                  >
                    Download current backup first
                  </button>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={handleResetSelection}
                    className="rounded-lg border border-[#CBD7E6] bg-white px-3 py-1.5 text-xs font-medium text-[#46546A] transition hover:bg-[#F4F8FC] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC3B3B] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#C22F30] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {restoring ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Restoring...</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restore This Backup</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
