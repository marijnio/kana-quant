"use client";

import { useState, type FormEvent } from "react";
import {
  AlertOctagon,
  BookOpen,
  Check,
  Clock,
  Edit3,
  Expand,
  GitCompare,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
  Volume2,
} from "lucide-react";
import { OUTCOME_TAGS, type LogEntry, type OutcomeTag } from "@/lib/types";
import { KanaAvatar, KanaMoodBadge } from "./KanaAvatar";

interface LogCardProps {
  log: LogEntry;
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
}

function getGradeBadgeStyle(grade: string): string {
  if (grade.startsWith("A")) {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  }
  if (grade.startsWith("B")) {
    return "border-sky-500/40 bg-sky-500/15 text-sky-300";
  }
  if (grade.startsWith("C")) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border-rose-500/45 bg-rose-500/15 text-rose-300";
}

function getVerdictBadgeStyle(verdict: string): string {
  if (verdict === "Actionable Now" || verdict === "Hold / Trail Stop") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-300";
  }
  if (verdict.startsWith("Wait")) {
    return "border-sky-500/35 bg-sky-500/10 text-sky-300";
  }
  if (verdict.includes("Reduce") || verdict === "Pass") {
    return "border-rose-500/35 bg-rose-500/10 text-rose-300";
  }
  return "border-slate-600 bg-slate-800 text-slate-300";
}

function getOutcomeBadgeStyle(tag: OutcomeTag): string {
  switch (tag) {
    case "Win":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "Loss":
      return "border-rose-500/40 bg-rose-500/15 text-rose-300";
    case "Breakeven":
      return "border-amber-500/40 bg-amber-500/15 text-amber-300";
    case "Passed":
      return "border-slate-600 bg-slate-800 text-slate-300";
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
  onOpenLightbox,
  onUpdateOutcome,
  onDeleteLog,
}: LogCardProps) {
  const analysis = log.ai_analysis;
  const screenshotUrl = `/api/screenshots/${encodeURIComponent(log.screenshot_path)}`;

  const [editingOutcome, setEditingOutcome] = useState(false);
  const [outcomeTag, setOutcomeTag] = useState<OutcomeTag | "">(log.outcome_tag ?? "");
  const [rMultiple, setRMultiple] = useState<string>(
    log.r_multiple !== null ? String(log.r_multiple) : ""
  );
  const [postNote, setPostNote] = useState<string>(log.post_analysis_note ?? "");
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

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
    <article className="overflow-hidden rounded-xl border border-[#222c40] bg-[#101520] shadow-md shadow-black/25">
      {/* Top Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2638] bg-[#0c1019] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            <span className="font-mono-num">{formatTimestamp(log.created_at)}</span>
          </span>

          {log.position_snapshot && (
            <span className="font-mono-num rounded border border-[#27334b] bg-[#141b29] px-2 py-0.5 text-[11px] text-slate-200">
              {log.position_snapshot}
            </span>
          )}

          <span className="font-mono-num rounded border border-[#242e42] bg-[#121722] px-2 py-0.5 text-[10px] text-slate-400">
            {log.model_used}
          </span>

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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditingOutcome((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-[#263249] bg-[#141a27] px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-sky-200"
          >
            <Edit3 className="h-3 w-3" />
            <span>{log.outcome_tag ? "Edit Outcome" : "Tag Outcome"}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition ${
              confirmDelete
                ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                : "border-[#263249] bg-[#141a27] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            }`}
            title="Delete log entry"
          >
            <Trash2 className="h-3 w-3" />
            {confirmDelete && <span>Confirm</span>}
          </button>
        </div>
      </div>

      {/* Screenshot + User Note */}
      <div className="grid gap-4 border-b border-[#1d2638] p-4 lg:grid-cols-[260px_1fr]">
        <button
          type="button"
          onClick={() =>
            onOpenLightbox(
              screenshotUrl,
              `${formatTimestamp(log.created_at)} — ${log.user_note}`
            )
          }
          className="group relative overflow-hidden rounded-lg border border-[#263147] bg-[#090c12] text-left"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={screenshotUrl}
            alt="Logged trading chart screenshot"
            className="h-44 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
          />
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/75 px-2 py-1 text-[10px] font-medium text-slate-200 backdrop-blur-xs">
            <Expand className="h-3 w-3" />
            <span>Inspect</span>
          </span>
        </button>

        <div className="flex flex-col justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              My Pre-Trade Read
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
              {log.user_note}
            </p>
          </div>

          {analysis && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <KanaMoodBadge mood={analysis.kana_mood} />
              <span className="rounded-md border border-[#2a364e] bg-[#161e2e] px-2.5 py-1 text-xs font-medium text-slate-200">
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
          {/* Key Levels Bar */}
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80">
                Resistance
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-medium text-amber-100">
                {analysis.key_levels.resistance}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/80">
                Support / Value
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-medium text-emerald-100">
                {analysis.key_levels.support_or_value}
              </p>
            </div>
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-300/85">
                Hard Invalidation
              </p>
              <p className="font-mono-num mt-0.5 text-xs font-semibold text-rose-100">
                {analysis.key_levels.hard_invalidation}
              </p>
            </div>
          </div>

          {/* 4 Analytical Sections */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Trend &amp; AVWAP</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {analysis.trend_and_avwap_read}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                <Volume2 className="h-3.5 w-3.5" />
                <span>Volume &amp; VSA</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {analysis.volume_and_vsa_read}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <GitCompare className="h-3.5 w-3.5 text-slate-400" />
                <span>Continuity Update</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {analysis.continuity_update}
              </p>
            </div>

            <div className="rounded-lg border border-sky-500/25 bg-sky-950/15 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
                <Target className="h-3.5 w-3.5 text-sky-400" />
                <span>If / Then Plan</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-100">
                {analysis.if_then_plan}
              </p>
            </div>
          </div>

          {/* Kana's Study Note (Student Notebook Touch) */}
          <div className="study-notebook-surface rounded-lg border border-sky-500/25 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Kana&apos;s Study Note</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-200">
              {analysis.study_note}
            </p>
          </div>

          {/* Coach Warning Callout */}
          <div className="flex items-start gap-3 rounded-lg border border-rose-500/35 bg-rose-950/25 px-3.5 py-3">
            <KanaAvatar mood={analysis.kana_mood} size="sm" className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Coach Warning</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-rose-100/95">
                {analysis.coach_warning}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 p-4 text-xs text-amber-300">
          <AlertOctagon className="h-4 w-4" />
          <span>Stored AI response could not be parsed cleanly.</span>
        </div>
      )}

      {/* Post-Trade Outcome Display / Editor */}
      {(editingOutcome || log.post_analysis_note) && (
        <div className="border-t border-[#1d2638] bg-[#0c1019] px-4 py-3">
          {!editingOutcome && log.post_analysis_note && (
            <div className="text-xs text-slate-300">
              <span className="font-semibold text-slate-200">Post-Trade Review: </span>
              <span>{log.post_analysis_note}</span>
            </div>
          )}

          {editingOutcome && (
            <form onSubmit={handleSaveOutcome} className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={outcomeTag}
                  onChange={(e) => setOutcomeTag(e.target.value as OutcomeTag | "")}
                  className="rounded-md border border-[#2a364e] bg-[#141a27] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500/60"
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
                  className="font-mono-num w-44 rounded-md border border-[#2a364e] bg-[#141a27] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500/60"
                />

                <button
                  type="submit"
                  disabled={savingOutcome}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{savingOutcome ? "Saving..." : "Save Outcome"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditingOutcome(false)}
                  className="rounded-md px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>

              <textarea
                value={postNote}
                onChange={(e) => setPostNote(e.target.value)}
                rows={2}
                placeholder="Post-trade note / market tuition takeaway..."
                className="w-full rounded-md border border-[#2a364e] bg-[#141a27] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500/60"
              />
            </form>
          )}
        </div>
      )}
    </article>
  );
}
