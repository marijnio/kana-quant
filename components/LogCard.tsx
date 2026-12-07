"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertOctagon,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Edit3,
  Expand,
  GitCompare,
  Loader2,
  MessageSquare,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
  Volume2,
} from "lucide-react";
import { copyLogCardImageToClipboard } from "@/lib/log-card-image";
import { formatTokenCount, formatUsdCost } from "@/lib/pricing";
import {
  OUTCOME_TAGS,
  type KanaMood,
  type LogChatMeta,
  type LogEntry,
  type OutcomeTag,
} from "@/lib/types";
import { KANA_MOOD_STYLES, KanaMoodBadge, KanaPortrait } from "./KanaAvatar";
import { LogChatDrawer } from "./LogChatDrawer";

interface LogCardProps {
  log: LogEntry;
  ticker: string;
  companyName?: string | null;
  onOpenLightbox: (src: string, caption: string) => void;
  onUpdateOutcome: (
    logId: number,
    patch: {
      outcome_tag: OutcomeTag | null;
      r_multiple: number | null;
      post_analysis_note: string | null;
    }
  ) => Promise<void>;
  onDeleteLog: (logId: number) => Promise<void>;
  onChatMetaChange: (logId: number, meta: LogChatMeta) => void;
  onChatActivityChange?: (sending: boolean, mood: KanaMood | null) => void;
}

function getGradeBadgeStyle(grade: string): string {
  if (grade.startsWith("A")) {
    return "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]";
  }
  if (grade.startsWith("B")) {
    return "border-[#9BD1F2] bg-[#E8F5FE] text-[#135D8A]";
  }
  if (grade.startsWith("C")) {
    return "border-[#F4CF8E] bg-[#FFF6E5] text-[#9A550B]";
  }
  return "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]";
}

function getVerdictBadgeStyle(verdict: string): string {
  if (verdict === "Actionable Now" || verdict === "Hold / Trail Stop") {
    return "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]";
  }
  if (verdict.startsWith("Wait")) {
    return "border-[#9BD1F2] bg-[#E8F5FE] text-[#135D8A]";
  }
  if (verdict.includes("Reduce") || verdict === "Pass") {
    return "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]";
  }
  return "border-[#D1DCE8] bg-[#F2F6FA] text-[#45546A]";
}

function getOutcomeBadgeStyle(tag: OutcomeTag): string {
  switch (tag) {
    case "Win":
      return "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]";
    case "Loss":
      return "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]";
    case "Breakeven":
      return "border-[#F4CF8E] bg-[#FFF6E5] text-[#9A550B]";
    case "Passed":
      return "border-[#D1DCE8] bg-[#F2F6FA] text-[#45546A]";
  }
}

function formatTimestamp(raw: string): string {
  const isoCandidate = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LogCard({
  log,
  ticker,
  companyName,
  onOpenLightbox,
  onUpdateOutcome,
  onDeleteLog,
  onChatMetaChange,
  onChatActivityChange,
}: LogCardProps) {
  const analysis = log.ai_analysis;
  const moodStyle = analysis
    ? (KANA_MOOD_STYLES[analysis.kana_mood] ?? KANA_MOOD_STYLES["Taking Notes"])
    : null;
  const screenshotUrl = `/api/screenshots/${encodeURIComponent(log.screenshot_path)}`;

  const totalTokens =
    log.input_tokens !== null && log.output_tokens !== null
      ? log.input_tokens + log.output_tokens + (log.thoughts_tokens ?? 0)
      : null;

  const combinedCostUsd =
    log.estimated_cost_usd !== null || log.chat_cost_usd !== null
      ? Number(((log.estimated_cost_usd ?? 0) + (log.chat_cost_usd ?? 0)).toFixed(6))
      : null;

  const costTooltip =
    combinedCostUsd !== null
      ? [
          "Estimated API cost (standard Gemini rates)",
          log.estimated_cost_usd !== null
            ? `Log: ${formatUsdCost(log.estimated_cost_usd)}`
            : null,
          log.chat_cost_usd !== null
            ? `Chat: ${formatUsdCost(log.chat_cost_usd)}`
            : null,
          log.input_tokens !== null
            ? `In: ${log.input_tokens.toLocaleString()}${
                log.cached_input_tokens && log.cached_input_tokens > 0
                  ? ` (${log.cached_input_tokens.toLocaleString()} cached)`
                  : ""
              }`
            : null,
          log.output_tokens !== null
            ? `Out: ${log.output_tokens.toLocaleString()}`
            : null,
          log.thoughts_tokens && log.thoughts_tokens > 0
            ? `Think: ${log.thoughts_tokens.toLocaleString()}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : undefined;

  const [editingOutcome, setEditingOutcome] = useState(false);
  const [outcomeTag, setOutcomeTag] = useState<OutcomeTag | "">(log.outcome_tag ?? "");
  const [rMultiple, setRMultiple] = useState<string>(
    log.r_multiple !== null ? String(log.r_multiple) : ""
  );
  const [postNote, setPostNote] = useState<string>(log.post_analysis_note ?? "");
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [hasOpenedChat, setHasOpenedChat] = useState(false);
  const [copyState, setCopyState] = useState<
    "idle" | "copying" | "copied" | "downloaded" | "error"
  >("idle");
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current) {
        clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  function scheduleCopyReset(delayMs: number) {
    if (copyResetTimerRef.current) {
      clearTimeout(copyResetTimerRef.current);
    }
    copyResetTimerRef.current = setTimeout(() => {
      setCopyState("idle");
      copyResetTimerRef.current = null;
    }, delayMs);
  }

  function handleCopyImage() {
    if (copyState === "copying") return;
    if (copyResetTimerRef.current) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopyState("copying");

    // Start synchronously from the click handler so Safari preserves user activation
    void copyLogCardImageToClipboard({
      log,
      ticker,
      companyName,
      formattedTimestamp: formatTimestamp(log.created_at),
    })
      .then((result) => {
        if (result === "copied") {
          setCopyState("copied");
          scheduleCopyReset(2400);
        } else {
          setCopyState("downloaded");
          scheduleCopyReset(2800);
        }
      })
      .catch((err) => {
        console.error("Failed to copy log card image:", err);
        setCopyState("error");
        scheduleCopyReset(3000);
      });
  }

  function toggleChat() {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) {
        setHasOpenedChat(true);
      }
      return next;
    });
  }

  async function handleSaveOutcome(e: FormEvent) {
    e.preventDefault();
    setSavingOutcome(true);
    try {
      const parsedR =
        rMultiple.trim() === ""
          ? null
          : Number.isFinite(Number(rMultiple))
            ? Number(rMultiple)
            : null;
      await onUpdateOutcome(log.id, {
        outcome_tag: outcomeTag === "" ? null : outcomeTag,
        r_multiple: parsedR,
        post_analysis_note: postNote.trim() ? postNote.trim() : null,
      });
      setEditingOutcome(false);
    } finally {
      setSavingOutcome(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    await onDeleteLog(log.id);
  }

  return (
    <article className="overflow-hidden rounded-xl border border-[#D4E1EE] bg-white shadow-sm shadow-sky-900/6">
      {/* Top Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2EAF2] bg-[#F6F9FC] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#46556B]">
            <Clock className="h-3.5 w-3.5 text-[#7A8BA3]" />
            <span className="font-mono-num">{formatTimestamp(log.created_at)}</span>
          </span>

          {log.position_snapshot && (
            <span className="font-mono-num rounded border border-[#D5DCC4] bg-[#F2F4EC] px-2 py-0.5 text-[11px] text-[#3B4732]">
              {log.position_snapshot}
            </span>
          )}

          <span className="font-mono-num rounded border border-[#D5E0EC] bg-white px-2 py-0.5 text-[10px] text-[#5C6D84]">
            {log.model_used}
          </span>

          {combinedCostUsd !== null && (
            <span
              title={costTooltip}
              className="font-mono-num rounded border border-[#D4E3D8] bg-[#F3FAF5] px-2 py-0.5 text-[10px] font-medium text-[#1D6B44]"
            >
              {formatUsdCost(combinedCostUsd)}
              {totalTokens !== null && (
                <span className="opacity-75"> · {formatTokenCount(totalTokens)} tok</span>
              )}
            </span>
          )}

          {log.outcome_tag && (
            <span
              className={`font-mono-num rounded border px-2 py-0.5 text-[11px] font-semibold ${getOutcomeBadgeStyle(
                log.outcome_tag
              )}`}
            >
              {log.outcome_tag}
              {log.r_multiple !== null
                ? ` (${log.r_multiple >= 0 ? "+" : ""}${log.r_multiple}R)`
                : ""}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyImage}
            disabled={copyState === "copying"}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              copyState === "copied"
                ? "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]"
                : copyState === "downloaded"
                  ? "border-[#9BD1F2] bg-[#E8F5FE] text-[#135D8A]"
                  : copyState === "error"
                    ? "border-[#F5B2B8] bg-[#FFF0F1] text-[#B4232B]"
                    : "border-[#CFDCEB] bg-white text-[#3B4C63] hover:border-[#7CC2EC] hover:bg-[#EEF7FE] hover:text-[#145F8D] disabled:cursor-wait disabled:opacity-70"
            }`}
            title="Copy full card as PNG image (ready to paste in WhatsApp)"
          >
            {copyState === "copying" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Copying...</span>
              </>
            ) : copyState === "copied" ? (
              <>
                <Check className="h-3 w-3" />
                <span>Copied!</span>
              </>
            ) : copyState === "downloaded" ? (
              <>
                <Download className="h-3 w-3" />
                <span>Saved PNG</span>
              </>
            ) : copyState === "error" ? (
              <>
                <AlertOctagon className="h-3 w-3" />
                <span>Copy failed</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy Image</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={toggleChat}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              chatOpen || log.chat_message_count > 0
                ? "border-[#7CC2EC] bg-[#E8F5FE] text-[#135D8A] hover:bg-[#D9EEFC]"
                : "border-[#CFDCEB] bg-white text-[#3B4C63] hover:border-[#7CC2EC] hover:bg-[#EEF7FE] hover:text-[#145F8D]"
            }`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>
              {log.chat_message_count > 0
                ? `Chat (${log.chat_message_count})`
                : "Ask Kana"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setEditingOutcome((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CFDCEB] bg-white px-2 py-1 text-[11px] font-medium text-[#3B4C63] transition hover:border-[#7CC2EC] hover:bg-[#EEF7FE] hover:text-[#145F8D]"
          >
            <Edit3 className="h-3 w-3" />
            <span>{log.outcome_tag ? "Edit Outcome" : "Tag Outcome"}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition ${
              confirmDelete
                ? "border-[#E2555B] bg-[#FFE8EA] text-[#B01F28]"
                : "border-[#CFDCEB] bg-white text-[#687990] hover:border-[#F2A6AC] hover:bg-[#FFF2F3] hover:text-[#B82830]"
            }`}
            title="Delete log entry"
          >
            <Trash2 className="h-3 w-3" />
            {confirmDelete && <span>Confirm</span>}
          </button>
        </div>
      </div>

      {/* Screenshot + User Note */}
      <div className="grid gap-4 border-b border-[#E2EAF2] p-4 lg:grid-cols-[260px_1fr]">
        <button
          type="button"
          onClick={() =>
            onOpenLightbox(
              screenshotUrl,
              `${formatTimestamp(log.created_at)} — ${log.user_note}`
            )
          }
          className="group relative overflow-hidden rounded-lg border border-[#CFDCEB] bg-[#EDF3F9] text-left"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={screenshotUrl}
            alt="Logged trading chart screenshot"
            className="h-44 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
          />
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md border border-white/20 bg-slate-900/80 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-xs">
            <Expand className="h-3 w-3" />
            <span>Inspect</span>
          </span>
        </button>

        <div className="flex flex-col justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687891]">
              My Pre-Trade Read
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#1E2638]">
              {log.user_note}
            </p>
          </div>

          {analysis && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="rounded-md border border-[#D5DCC4] bg-[#F4F6EE] px-2.5 py-1 text-xs font-medium text-[#3B4633]">
                {analysis.market_stage}
              </span>
              <span
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${getGradeBadgeStyle(
                  analysis.trade_location_grade
                )}`}
              >
                {analysis.trade_location_grade}
              </span>
              <span
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${getVerdictBadgeStyle(
                  analysis.timing_verdict
                )}`}
              >
                {analysis.timing_verdict}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Structured Kana Analysis */}
      {analysis ? (
        <div className="space-y-4 p-4">
          {/* Kana Reaction & Coach Warning Banner */}
          <div
            className={`flex flex-col gap-3.5 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
              moodStyle?.callout ?? "border-[#D4E1EE] bg-[#F6FAFE]"
            }`}
          >
            <KanaPortrait
              mood={analysis.kana_mood}
              size="lg"
              caption={`Kana (${analysis.kana_mood}) — ${ticker}`}
              onInspect={onOpenLightbox}
              className="mx-auto sm:mx-0"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <KanaMoodBadge mood={analysis.kana_mood} />
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BD242D]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Coach Warning</span>
                </span>
              </div>
              <p
                className={`text-xs leading-relaxed sm:text-[13px] ${
                  moodStyle?.warningText ?? "text-[#2A3347]"
                }`}
              >
                {analysis.coach_warning}
              </p>
            </div>
          </div>

          {/* Key Levels Bar */}
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-lg border border-[#F4D092] bg-[#FFF8EB] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A35A0A]">
                Resistance
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-medium text-[#6E3B04]">
                {analysis.key_levels.resistance}
              </p>
            </div>
            <div className="rounded-lg border border-[#A6E3C0] bg-[#ECFBF2] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#177245]">
                Support / Value
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-medium text-[#0E4F2F]">
                {analysis.key_levels.support_or_value}
              </p>
            </div>
            <div className="rounded-lg border border-[#F5B5BB] bg-[#FFF1F2] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#B8252E]">
                Hard Invalidation
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-semibold text-[#85161D]">
                {analysis.key_levels.hard_invalidation}
              </p>
            </div>
          </div>

          {/* 4 Analytical Sections */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-[#DCE7F2] bg-[#F8FBFE] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#15699B]">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Trend &amp; AVWAP</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#354359]">
                {analysis.trend_and_avwap_read}
              </p>
            </div>

            <div className="rounded-lg border border-[#E1DCF7] bg-[#F9F8FF] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5A44A8]">
                <Volume2 className="h-3.5 w-3.5" />
                <span>Volume &amp; VSA</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#354359]">
                {analysis.volume_and_vsa_read}
              </p>
            </div>

            <div className="rounded-lg border border-[#DCE2CE] bg-[#F8FAF3] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3F4D36]">
                <GitCompare className="h-3.5 w-3.5 text-[#6B7B5C]" />
                <span>Continuity Update</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#354359]">
                {analysis.continuity_update}
              </p>
            </div>

            <div className="rounded-lg border border-[#A8D7F2] bg-[#EDF7FE] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#125C8A]">
                <Target className="h-3.5 w-3.5 text-[#1E88C7]" />
                <span>If / Then Plan</span>
              </div>
              <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#1B2B40]">
                {analysis.if_then_plan}
              </p>
            </div>
          </div>

          {/* Kana's Study Note (Student Notebook Touch) */}
          <div className="study-notebook-surface rounded-lg border border-[#F2C3CE] border-l-4 border-l-[#EC8FA6] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#B8385A]">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Kana&apos;s Study Note</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#2A3347]">
              {analysis.study_note}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 p-4 text-xs text-[#A85D0E]">
          <AlertOctagon className="h-4 w-4" />
          <span>Stored AI response could not be parsed cleanly.</span>
        </div>
      )}

      {/* Post-Trade Outcome Display / Editor */}
      {(editingOutcome || log.post_analysis_note) && (
        <div className="border-t border-[#E2EAF2] bg-[#F6F9FC] px-4 py-3">
          {!editingOutcome && log.post_analysis_note && (
            <div className="text-xs text-[#3C4A60]">
              <span className="font-semibold text-[#1E2638]">Post-Trade Review: </span>
              <span>{log.post_analysis_note}</span>
            </div>
          )}

          {editingOutcome && (
            <form onSubmit={handleSaveOutcome} className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={outcomeTag}
                  onChange={(e) => setOutcomeTag(e.target.value as OutcomeTag | "")}
                  className="rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] outline-none focus:border-[#1E88C7]"
                >
                  <option value="">No outcome tag</option>
                  {OUTCOME_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  step="any"
                  value={rMultiple}
                  onChange={(e) => setRMultiple(e.target.value)}
                  placeholder="R-multiple (e.g. 2.4 or -1.0)"
                  className="font-mono-num w-44 rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] placeholder-[#8A99AF] outline-none focus:border-[#1E88C7]"
                />

                <button
                  type="submit"
                  disabled={savingOutcome}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1E8E5A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#17754A] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{savingOutcome ? "Saving..." : "Save Outcome"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditingOutcome(false)}
                  className="rounded-md px-2.5 py-1.5 text-xs text-[#5D6D84] hover:text-[#1E2638]"
                >
                  Cancel
                </button>
              </div>

              <textarea
                value={postNote}
                onChange={(e) => setPostNote(e.target.value)}
                rows={2}
                placeholder="Post-trade note / market tuition takeaway..."
                className="w-full rounded-md border border-[#C9D7E6] bg-white px-3 py-2 text-xs text-[#1E2638] placeholder-[#8A99AF] outline-none focus:border-[#1E88C7]"
              />
            </form>
          )}
        </div>
      )}

      {/* Compact Follow-up Chat Toggle Strip (when collapsed) */}
      {!chatOpen && (
        <button
          type="button"
          onClick={toggleChat}
          className="flex w-full items-center justify-between border-t border-[#E2EAF2] bg-[#F8FBFE] px-4 py-2 text-left text-xs transition hover:bg-[#EDF6FD]"
        >
          <span className="inline-flex items-center gap-2 text-[#465A75]">
            <MessageSquare className="h-3.5 w-3.5 text-[#1E88C7]" />
            {log.chat_message_count > 0 ? (
              <span>
                <strong className="font-semibold text-[#135D8A]">
                  Follow-up thread
                </strong>{" "}
                · {log.chat_message_count}{" "}
                {log.chat_message_count === 1 ? "message" : "messages"}
                {log.chat_cost_usd !== null && (
                  <span className="font-mono-num text-[11px] text-[#1D6B44]">
                    {" "}
                    ({formatUsdCost(log.chat_cost_usd)})
                  </span>
                )}
              </span>
            ) : (
              <span>Have a question about this setup? Ask Kana...</span>
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#135D8A]">
            <span>{log.chat_message_count > 0 ? "Continue" : "Open"}</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {/* Inline Collapsible Follow-up Chat Drawer */}
      {hasOpenedChat && (
        <div className={chatOpen ? "block border-t border-[#D8E5F2]" : "hidden"}>
          <LogChatDrawer
            logId={log.id}
            ticker={ticker}
            initialMood={analysis?.kana_mood ?? "Taking Notes"}
            isOpen={chatOpen}
            onClose={() => setChatOpen(false)}
            onChatMetaChange={onChatMetaChange}
            onOpenLightbox={onOpenLightbox}
            onChatActivityChange={onChatActivityChange}
          />
        </div>
      )}
    </article>
  );
}
