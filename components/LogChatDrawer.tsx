"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  ChevronUp,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { formatTokenCount, formatUsdCost } from "@/lib/pricing";
import type {
  KanaModel,
  KanaMood,
  LogChatMessage,
  LogChatMeta,
} from "@/lib/types";
import { ChatMessageText } from "./ChatMessageText";
import { KanaPortrait } from "./KanaAvatar";

interface LogChatDrawerProps {
  logId: number;
  ticker: string;
  initialMood: KanaMood;
  isOpen: boolean;
  onClose: () => void;
  onChatMetaChange: (logId: number, meta: LogChatMeta) => void;
  onOpenLightbox?: (src: string, caption: string) => void;
  onChatActivityChange?: (sending: boolean, mood: KanaMood | null) => void;
}

const STARTER_PROMPTS = [
  "Why this invalidation level?",
  "What confirmation would upgrade this to an A?",
  "Which book principle applies most here?",
] as const;

function formatChatTime(raw: string): string {
  const isoCandidate = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildMessageCostTooltip(msg: LogChatMessage): string | undefined {
  if (msg.estimated_cost_usd === null) return undefined;
  return [
    "Estimated API cost (standard Gemini rates)",
    msg.input_tokens !== null
      ? `In: ${msg.input_tokens.toLocaleString()}${
          msg.cached_input_tokens && msg.cached_input_tokens > 0
            ? ` (${msg.cached_input_tokens.toLocaleString()} cached)`
            : ""
        }`
      : null,
    msg.output_tokens !== null ? `Out: ${msg.output_tokens.toLocaleString()}` : null,
    msg.thoughts_tokens && msg.thoughts_tokens > 0
      ? `Think: ${msg.thoughts_tokens.toLocaleString()}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function LogChatDrawer({
  logId,
  ticker,
  initialMood,
  isOpen,
  onClose,
  onChatMetaChange,
  onOpenLightbox,
  onChatActivityChange,
}: LogChatDrawerProps) {
  const [messages, setMessages] = useState<LogChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [model, setModel] = useState<KanaModel>("gemini-4-hydrogen");
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const res = await fetch(`/api/logs/${logId}/chat`, { cache: "no-store" });
        const data = (await res.json()) as {
          messages?: LogChatMessage[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError({ message: data.error ?? "Failed to load chat history." });
          return;
        }
        setMessages(data.messages ?? []);
      } catch (err) {
        if (!cancelled) {
          setError({
            message: err instanceof Error ? err.message : "Failed to load chat history.",
          });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [logId]);

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      textareaRef.current?.focus();
    }
  }, [isOpen, messages.length, pendingQuestion]);

  async function sendQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setPendingQuestion(trimmed);
    setInput("");
    setError(null);
    onChatActivityChange?.(true, null);

    let replyMood: KanaMood | null = null;

    try {
      const res = await fetch(`/api/logs/${logId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          model_used: model,
        }),
      });

      const data = (await res.json()) as {
        user_message?: LogChatMessage;
        assistant_message?: LogChatMessage;
        chat_message_count?: number;
        chat_cost_usd?: number | null;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.user_message || !data.assistant_message) {
        setError({
          message: data.error ?? "Failed to get response from Kana.",
          code: data.code,
        });
        setInput(trimmed);
        return;
      }

      replyMood = data.assistant_message.kana_mood ?? null;
      setMessages((prev) => [...prev, data.user_message!, data.assistant_message!]);
      onChatMetaChange(logId, {
        chat_message_count: data.chat_message_count ?? messages.length + 2,
        chat_cost_usd: data.chat_cost_usd ?? null,
      });
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Network error sending question.",
      });
      setInput(trimmed);
    } finally {
      setPendingQuestion(null);
      setSending(false);
      onChatActivityChange?.(false, replyMood);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendQuestion(input);
    }
  }

  async function handleClearThread() {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }

    setClearing(true);
    setError(null);
    try {
      const res = await fetch(`/api/logs/${logId}/chat`, { method: "DELETE" });
      const data = (await res.json()) as {
        cleared?: boolean;
        chat_message_count?: number;
        chat_cost_usd?: number | null;
        error?: string;
      };
      if (!res.ok) {
        setError({ message: data.error ?? "Failed to clear chat thread." });
        return;
      }
      setMessages([]);
      setConfirmClear(false);
      onChatMetaChange(logId, {
        chat_message_count: data.chat_message_count ?? 0,
        chat_cost_usd: data.chat_cost_usd ?? null,
      });
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Network error clearing thread.",
      });
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="bg-[#F6FAFE]">
      {/* Drawer Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E1ECF6] bg-[#EFF6FC] px-4 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#184F78]">
          <MessageSquare className="h-3.5 w-3.5 text-[#1E88C7]" />
          <span>Follow-up Chat · {ticker}</span>
          {messages.length > 0 && (
            <span className="font-mono-num rounded-full border border-[#B8DCF2] bg-white px-2 py-0.5 text-[10px] font-medium text-[#135D8A]">
              {messages.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearThread()}
              disabled={clearing || sending}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition disabled:opacity-50 ${
                confirmClear
                  ? "border-[#E2555B] bg-[#FFE8EA] font-medium text-[#B01F28]"
                  : "border-[#CFDCEB] bg-white text-[#5D6D84] hover:border-[#F2A6AC] hover:bg-[#FFF2F3] hover:text-[#B82830]"
              }`}
              title="Clear follow-up chat history for this log"
            >
              <Trash2 className="h-3 w-3" />
              <span>{clearing ? "Clearing..." : confirmClear ? "Confirm Clear" : "Clear"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-md border border-[#CFDCEB] bg-white px-2 py-1 text-[11px] font-medium text-[#3B4C63] transition hover:border-[#99D0F0] hover:bg-[#E8F5FE] hover:text-[#135D8A]"
          >
            <ChevronUp className="h-3 w-3" />
            <span>Collapse</span>
          </button>
        </div>
      </div>

      {/* Message Feed */}
      <div className="max-h-96 space-y-3 overflow-y-auto px-4 py-3.5">
        {loading ? (
          <div className="py-4 text-center text-xs text-[#5A6A82]">
            Loading conversation...
          </div>
        ) : messages.length === 0 && !pendingQuestion ? (
          <div className="space-y-3 rounded-lg border border-dashed border-[#C5D8EA] bg-white/85 p-3.5">
            <div className="flex items-center gap-3.5">
              <KanaPortrait
                mood={initialMood}
                size="md"
                caption={`Kana (${initialMood}) — ${ticker}`}
                onInspect={onOpenLightbox}
              />
              <div className="text-xs text-[#3C4B62]">
                <p className="font-semibold text-[#1E2638]">
                  Ask Kana about this {ticker} snapshot
                </p>
                <p className="mt-0.5 text-[11px] text-[#5D6E87]">
                  Kana can still see the chart image, her structured read, and your /sources/ books.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(prompt)}
                  className="rounded-full border border-[#C5DFF3] bg-[#F2F9FE] px-2.5 py-1 text-[11px] font-medium text-[#155C8A] transition hover:border-[#7CC2EC] hover:bg-[#E4F3FD] disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-xl rounded-tr-xs border border-[#B8DCF2] bg-[#E8F5FE] px-3 py-2 text-xs text-[#1E2638] shadow-2xs">
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      <p className="font-mono-num mt-1 text-right text-[10px] text-[#567996]">
                        {formatChatTime(msg.created_at)}
                      </p>
                    </div>
                  </div>
                );
              }

              const mood = msg.kana_mood ?? initialMood;
              const totalTokens =
                msg.input_tokens !== null && msg.output_tokens !== null
                  ? msg.input_tokens + msg.output_tokens + (msg.thoughts_tokens ?? 0)
                  : null;
              const costTooltip = buildMessageCostTooltip(msg);

              return (
                <div key={msg.id} className="flex items-start gap-3">
                  <KanaPortrait
                    mood={mood}
                    size="sm"
                    caption={`Kana (${mood}) — ${ticker}`}
                    onInspect={onOpenLightbox}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 max-w-[88%] flex-1 rounded-xl rounded-tl-xs border border-[#DCE7F2] bg-white px-3.5 py-2.5 shadow-2xs">
                    <ChatMessageText content={msg.content} />
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#EFF4F9] pt-1.5 text-[10px] text-[#6B7C94]">
                      <span className="font-medium text-[#3C4B62]">Kana · {mood}</span>
                      {msg.model_used && (
                        <span className="font-mono-num rounded border border-[#E1E9F2] bg-[#F8FBFE] px-1.5 py-0.2">
                          {msg.model_used}
                        </span>
                      )}
                      {msg.estimated_cost_usd !== null && (
                        <span
                          title={costTooltip}
                          className="font-mono-num rounded border border-[#D4E3D8] bg-[#F3FAF5] px-1.5 py-0.2 font-medium text-[#1D6B44]"
                        >
                          {formatUsdCost(msg.estimated_cost_usd)}
                          {totalTokens !== null && ` · ${formatTokenCount(totalTokens)} tok`}
                        </span>
                      )}
                      <span className="font-mono-num ml-auto">
                        {formatChatTime(msg.created_at)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {pendingQuestion && (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl rounded-tr-xs border border-[#B8DCF2] bg-[#E8F5FE] px-3 py-2 text-xs text-[#1E2638] opacity-90 shadow-2xs">
                    <p className="whitespace-pre-wrap leading-relaxed">{pendingQuestion}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <KanaPortrait
                    mood="Thinking"
                    size="sm"
                    caption={`Kana (Thinking) — ${ticker}`}
                    onInspect={onOpenLightbox}
                  />
                  <div className="rounded-xl rounded-tl-xs border border-[#C9BDF4] bg-[#F5F2FF] px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-[#49378F]">
                      Kana is re-checking the chart &amp; your question...
                    </span>
                    <span className="font-mono-num ml-2 text-[10px] text-[#6B5AA8]">
                      ({model})
                    </span>
                  </div>
                </div>
              </>
            )}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mx-4 mb-2.5 flex items-start gap-2 rounded-lg border border-[#F5B2B8] bg-[#FFF0F1] px-3 py-2 text-xs text-[#9E1F28]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D6353D]" />
          <div>
            <p className="font-medium">{error.message}</p>
            {error.code === "MISSING_API_KEY" && (
              <p className="mt-1 text-[11px] text-[#9E1F28]/90">
                Set <code className="rounded bg-[#FDE2E4] px-1 text-[#8A1820]">GEMINI_API_KEY</code> in{" "}
                <code className="rounded bg-[#FDE2E4] px-1 text-[#8A1820]">.env.local</code> and restart the
                Next.js server.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-[#E1ECF6] bg-white/85 px-4 py-2.5"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={handleTextareaKeyDown}
          rows={2}
          disabled={sending}
          placeholder={`Ask a follow-up about this ${ticker} chart (e.g. "Is that pullback volume dry enough to count as a test?")`}
          className="w-full resize-none rounded-lg border border-[#C9D7E6] bg-[#FAFCFF] px-3 py-2 text-xs text-[#1E2638] placeholder-[#8393AA] outline-none transition focus:border-[#1E88C7] focus:bg-white focus:ring-2 focus:ring-[#1E88C7]/15 disabled:opacity-60"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Fast/Deep Model Toggle */}
            <div className="inline-flex rounded-lg border border-[#D3DFEC] bg-[#F2F6FA] p-0.5">
              <button
                type="button"
                onClick={() => setModel("gemini-4-hydrogen")}
                disabled={sending}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  model === "gemini-4-hydrogen"
                    ? "bg-white text-[#135D8A] shadow-2xs ring-1 ring-[#99D0F0]"
                    : "text-[#5D6D84] hover:text-[#1E2638]"
                }`}
              >
                <Zap className="h-3 w-3 text-[#1E88C7]" />
                <span>Fast</span>
                <span className="font-mono-num hidden text-[10px] opacity-70 sm:inline">
                  hydrogen
                </span>
              </button>
              <button
                type="button"
                onClick={() => setModel("gemini-4-neon")}
                disabled={sending}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  model === "gemini-4-neon"
                    ? "bg-white text-[#5640A3] shadow-2xs ring-1 ring-[#C6B8F2]"
                    : "text-[#5D6D84] hover:text-[#1E2638]"
                }`}
              >
                <Sparkles className="h-3 w-3 text-[#6D56BD]" />
                <span>Deep</span>
                <span className="font-mono-num hidden text-[10px] opacity-70 sm:inline">
                  neon
                </span>
              </button>
            </div>

            <span className="hidden text-[10px] text-[#7A8BA3] sm:inline">
              Enter to send · Shift+Enter for newline
            </span>
          </div>

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E88C7] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#1772A8] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3 w-3" />
            <span>{sending ? "Sending..." : "Ask Kana"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
