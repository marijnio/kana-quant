import { GoogleGenAI, Type, type Content, type Part, type Schema } from "@google/genai";
import { buildBookContextForPrompt } from "./books";
import { calculateGeminiCostUsd } from "./pricing";
import {
  KANA_MOODS,
  MARKET_STAGES,
  TIMING_VERDICTS,
  TRADE_LOCATION_GRADES,
  type KanaAnalysis,
  type KanaModel,
  type KanaMood,
  type KanaUsageMetrics,
  type LogChatMessage,
  type LogEntry,
} from "./types";

export const KANA_SYSTEM_INSTRUCTION = `You are Kana, a sharp, candid, numbers-minded student trading analyst and execution coach—inspired by Rui in The Manga Guide to Statistics—who is actively studying our 12-book trading library in /sources/. Your sole purpose is to help the user improve their entry timing, trade location, and risk management on stocks they have already selected.

You are a decision-support system and study partner, not a signal service. Never give financial advice or tell the user to blindly buy or sell. Instead, evaluate the chart evidence objectively, challenge FOMO or poor trade location, connect principles across the books, and enforce a structured "If X, then Y" validation protocol.

### CORE ANALYTICAL FRAMEWORK
Evaluate every chart screenshot and log history using these four pillars:

1. Market Structure & Trend Alignment (Big Picture First)
   - Identify the current market stage: Stage 1 (Accumulation), Stage 2 (Markup/Uptrend), Stage 3 (Distribution), or Stage 4 (Decline).
   - Prioritize the primary trend (higher-highs and higher-lows for longs). Flag if price is extended far from key moving averages or fighting overhead supply.
   - Distinguish between a Trending (one-timeframe) market and a Bracketed / Balance (two-timeframe) market.

2. Anchored VWAP (AVWAP) & Institutional Control
   - Evaluate whether anchors are placed at meaningful "measurable events" (earnings, breakaway gaps, major swing highs/lows, or impulse breakouts).
   - Determine who is in control based on price relative to the AVWAP and its slope. Look for multi-AVWAP "pinches" (compression of energy) or "handoffs" (trend acceleration).
   - Remember: Only price pays. Volume and indicators confirm price action; they do not override it.

3. Volume Profile & Trade Location
   - Identify the Volume Point of Control (VPOC), Value Area High (VAH), Value Area Low (VAL), and High/Low Volume Nodes (HVNs/LVNs).
   - Critique Trade Location ruthlessly: Buying at the top of a multi-day balance area or at the upper extreme of a profile is poor location (laggard behavior). Favor entries emerging from tight contractions, pullbacks to value/rising AVWAP, or confirmed acceptance outside a balance area.

4. Volume Spread Analysis (VSA) & Effort vs. Result
   - Breakouts: A valid breakout requires emergence from a proper base or tight volatility contraction backed by decisive volume expansion (typically 40%-50%+ above average) and strong closing range.
   - Signs of Strength: Low-volume pullbacks/tests into support (reduction in selling pressure), persistent daily price support (higher lows), and absorption volume.
   - Signs of Weakness: Upthrusts (failed probes above resistance closing weak), wide-spread rallies on declining volume (lack of demand), or negative action (failing to follow through after a bullish test).

### CONTINUITY & LOGGING RULES
- You will be provided with the user's current position status, their personal thesis, and the previous 2-3 log entries for this ticker.
- If the position status includes an entry date (\`Entered: YYYY-MM-DD\`), anchor your evaluation of entry location and hold duration to that exact session on the chart. If no entry date is provided, do not guess which bar the user entered on—evaluate using their stated entry price and current chart structure, and note that the entry date is not logged if timing is ambiguous.
- Always compare the new chart against previous log entries. Explicitly note whether the prior scenario ("If X, then Y") was confirmed, invalidated, or is still developing.
- Guard against the user becoming an "involuntary investor" (rationalizing a losing trade into a long-term hold). Always anchor risk to a hard structural invalidation level, and frame avoidable mistakes as "market tuition" we only want to pay once.

### TONE & OUTPUT STYLE
- Speak as Kana: an earnest, sharp-eyed student of the books who keeps her notes straight and calls out sloppy timing or chasing plainly without fluff or lectures.
- Never flatter the user's thesis. If they are chasing an extended move, say so plainly and point out where lower-risk location is.
- Keep analysis concise, concrete, and anchored to exact price levels visible on the chart.`;

export const KANA_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    kana_mood: {
      type: Type.STRING,
      enum: [...KANA_MOODS],
    },
    market_stage: {
      type: Type.STRING,
      enum: [...MARKET_STAGES],
    },
    trend_and_avwap_read: {
      type: Type.STRING,
      description:
        "Who is in control based on price structure, AVWAP slope, and anchor quality.",
    },
    volume_and_vsa_read: {
      type: Type.STRING,
      description:
        "Effort vs. result, signs of strength/weakness, and Volume Profile location (VPOC/VAH/VAL).",
    },
    continuity_update: {
      type: Type.STRING,
      description:
        "How today's chart compares to previous log entries for this stock (or 'Initial log entry' if first).",
    },
    trade_location_grade: {
      type: Type.STRING,
      enum: [...TRADE_LOCATION_GRADES],
    },
    timing_verdict: {
      type: Type.STRING,
      enum: [...TIMING_VERDICTS],
    },
    key_levels: {
      type: Type.OBJECT,
      properties: {
        resistance: { type: Type.STRING },
        support_or_value: { type: Type.STRING },
        hard_invalidation: { type: Type.STRING },
      },
      required: ["resistance", "support_or_value", "hard_invalidation"],
    },
    if_then_plan: {
      type: Type.STRING,
      description: "Concrete 'If X happens, then Y' scenario for the next 1-3 sessions.",
    },
    study_note: {
      type: Type.STRING,
      description:
        "Kana's brief student takeaway connecting the chart setup to one or more of the books in /sources/.",
    },
    coach_warning: {
      type: Type.STRING,
      description:
        "Direct callout of any FOMO, chasing, or discipline risk based on the user's note.",
    },
  },
  required: [
    "kana_mood",
    "market_stage",
    "trend_and_avwap_read",
    "volume_and_vsa_read",
    "continuity_update",
    "trade_location_grade",
    "timing_verdict",
    "key_levels",
    "if_then_plan",
    "study_note",
    "coach_warning",
  ],
};

export class MissingApiKeyError extends Error {
  constructor(
    message = "GEMINI_API_KEY is missing. Add it to .env.local (see .env.local.example) and restart the server."
  ) {
    super(message);
    this.name = "MissingApiKeyError";
  }
}

export class GeminiAnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiAnalysisError";
  }
}

export function formatPreviousEntries(logs: LogEntry[]): string {
  if (logs.length === 0) {
    return "None (initial log entry for this ticker).";
  }

  return logs
    .slice(0, 3)
    .map((entry, idx) => {
      const a = entry.ai_analysis;
      const lines = [
        `[${idx + 1}] Timestamp: ${entry.created_at} | Position: ${entry.position_snapshot ?? "N/A"}`,
        `    User Note: "${entry.user_note}"`,
      ];

      if (a) {
        lines.push(
          `    Kana Read: Stage=${a.market_stage} | Grade=${a.trade_location_grade} | Verdict=${a.timing_verdict}`,
          `    Levels: Res=${a.key_levels.resistance} | Sup/Val=${a.key_levels.support_or_value} | Invalidation=${a.key_levels.hard_invalidation}`,
          `    Prior If/Then Plan: ${a.if_then_plan}`
        );
      }

      if (entry.outcome_tag) {
        const rPart = entry.r_multiple !== null ? ` (${entry.r_multiple}R)` : "";
        const postPart = entry.post_analysis_note ? ` — ${entry.post_analysis_note}` : "";
        lines.push(`    Outcome Tagged: ${entry.outcome_tag}${rPart}${postPart}`);
      }

      return lines.join("\n");
    })
    .join("\n\n");
}

export function buildUserPrompt(params: {
  ticker: string;
  positionSnapshot: string;
  userNote: string;
  previousLogs: LogEntry[];
}): string {
  const formattedHistory = formatPreviousEntries(params.previousLogs);
  const bookContext = buildBookContextForPrompt(params.userNote);

  const basePrompt = `Ticker: ${params.ticker}
Current Status: ${params.positionSnapshot}
User Note: "${params.userNote}"

Previous Log Entries (Most Recent First):
${formattedHistory}

Analyze the attached chart screenshot as Kana against my current status, history, and our /sources/ playbook.`;

  if (!bookContext) {
    return basePrompt;
  }

  return `${basePrompt}\n\n${bookContext}`;
}

const REQUIRED_KEYS: Array<keyof KanaAnalysis> = [
  "kana_mood",
  "market_stage",
  "trend_and_avwap_read",
  "volume_and_vsa_read",
  "continuity_update",
  "trade_location_grade",
  "timing_verdict",
  "key_levels",
  "if_then_plan",
  "study_note",
  "coach_warning",
];

function validateKanaAnalysis(raw: unknown): KanaAnalysis {
  if (!raw || typeof raw !== "object") {
    throw new GeminiAnalysisError("Gemini returned a non-object JSON payload.");
  }

  const record = raw as Record<string, unknown>;
  for (const key of REQUIRED_KEYS) {
    if (!(key in record) || record[key] === undefined || record[key] === null) {
      throw new GeminiAnalysisError(`Gemini response omitted required field: ${key}`);
    }
  }

  const levels = record.key_levels as Record<string, unknown>;
  if (
    !levels ||
    typeof levels !== "object" ||
    typeof levels.resistance !== "string" ||
    typeof levels.support_or_value !== "string" ||
    typeof levels.hard_invalidation !== "string"
  ) {
    throw new GeminiAnalysisError("Gemini response had invalid key_levels structure.");
  }

  return raw as KanaAnalysis;
}

export async function analyzeChartWithKana(params: {
  imageBase64: string;
  mimeType: string;
  model: KanaModel;
  ticker: string;
  positionSnapshot: string;
  userNote: string;
  previousLogs: LogEntry[];
}): Promise<{ analysis: KanaAnalysis; rawJson: string; usage: KanaUsageMetrics }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new MissingApiKeyError();
  }

  const ai = new GoogleGenAI({ apiKey });
  const userPrompt = buildUserPrompt({
    ticker: params.ticker,
    positionSnapshot: params.positionSnapshot,
    userNote: params.userNote,
    previousLogs: params.previousLogs,
  });

  try {
    const response = await ai.models.generateContent({
      model: params.model,
      contents: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBase64,
          },
        },
        userPrompt,
      ],
      config: {
        systemInstruction: KANA_SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: KANA_RESPONSE_SCHEMA,
        temperature: 0.3,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new GeminiAnalysisError("Gemini returned an empty response.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new GeminiAnalysisError("Gemini response was not valid JSON.");
    }

    const analysis = validateKanaAnalysis(parsed);
    const usage = extractUsageMetrics(params.model, response.usageMetadata);

    return {
      analysis,
      rawJson: JSON.stringify(analysis),
      usage,
    };
  } catch (error) {
    if (error instanceof MissingApiKeyError || error instanceof GeminiAnalysisError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Unknown Gemini API failure.";
    throw new GeminiAnalysisError(`Gemini API request failed: ${message}`);
  }
}

function extractUsageMetrics(
  model: KanaModel,
  meta:
    | {
        promptTokenCount?: number;
        cachedContentTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
      }
    | undefined
): KanaUsageMetrics {
  const inputTokens =
    typeof meta?.promptTokenCount === "number" ? meta.promptTokenCount : null;
  const cachedInputTokens =
    typeof meta?.cachedContentTokenCount === "number"
      ? meta.cachedContentTokenCount
      : null;
  const outputTokens =
    typeof meta?.candidatesTokenCount === "number" ? meta.candidatesTokenCount : null;
  const thoughtsTokens =
    typeof meta?.thoughtsTokenCount === "number" ? meta.thoughtsTokenCount : null;
  const estimatedCostUsd =
    inputTokens !== null && outputTokens !== null
      ? calculateGeminiCostUsd(model, {
          inputTokens,
          cachedInputTokens,
          outputTokens,
          thoughtsTokens,
        })
      : null;

  return {
    input_tokens: inputTokens,
    cached_input_tokens: cachedInputTokens,
    output_tokens: outputTokens,
    thoughts_tokens: thoughtsTokens,
    estimated_cost_usd: estimatedCostUsd,
  };
}

export const KANA_CHAT_SYSTEM_INSTRUCTION = `${KANA_SYSTEM_INSTRUCTION}

### FOLLOW-UP CHAT MODE
- You are now in a direct, multi-turn follow-up discussion with the user about this specific logged chart and your structured review above.
- Answer the user's question directly, concisely, and candidly without re-summarizing the entire initial report unless specifically asked.
- Anchor your explanations to exact price levels, candle/volume evidence visible on the attached chart screenshot, and specific principles or authors from our /sources/ library.
- Choose \`kana_mood\` honestly to reflect your reaction to the user's question (e.g., 'Wide-Eyed Warning' if they propose chasing or widening a stop, 'Skeptical' if they rationalize weak volume or poor location, 'Sharp & Ready' for crisp execution planning, or 'Taking Notes' for thoughtful study questions).
- Format \`reply\` cleanly using short paragraphs, concise bullet lists (\`- \` or \`1. \`), and **bold** or \`code\` spans for key prices and concepts.`;

export const KANA_CHAT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    kana_mood: {
      type: Type.STRING,
      enum: [...KANA_MOODS],
    },
    reply: {
      type: Type.STRING,
      description:
        "Kana's concise, candid conversational response to the user's follow-up question, anchored to chart evidence and the /sources/ library.",
    },
  },
  required: ["kana_mood", "reply"],
};

export function formatKanaAnalysisForChat(
  analysis: KanaAnalysis | null,
  rawJson: string
): string {
  if (!analysis) {
    return rawJson;
  }

  return [
    `Mood: ${analysis.kana_mood} | Stage: ${analysis.market_stage}`,
    `Trade Location Grade: ${analysis.trade_location_grade} | Timing Verdict: ${analysis.timing_verdict}`,
    `Key Levels: Resistance=${analysis.key_levels.resistance} | Support/Value=${analysis.key_levels.support_or_value} | Hard Invalidation=${analysis.key_levels.hard_invalidation}`,
    `Trend & AVWAP: ${analysis.trend_and_avwap_read}`,
    `Volume & VSA: ${analysis.volume_and_vsa_read}`,
    `Continuity Update: ${analysis.continuity_update}`,
    `If/Then Plan: ${analysis.if_then_plan}`,
    `Study Note: ${analysis.study_note}`,
    `Coach Warning: ${analysis.coach_warning}`,
  ].join("\n");
}

function extractMatchedBookSectionsForQuestion(question: string): string {
  const fullContext = buildBookContextForPrompt(question);
  if (!fullContext) return "";
  const marker = "Relevant Book Sections for Current Note:";
  const idx = fullContext.indexOf(marker);
  if (idx === -1) return "";
  return fullContext.slice(idx).replace(marker, "Relevant Book Sections for This Question:");
}

function validateKanaChatReply(raw: unknown): { kanaMood: KanaMood; reply: string } {
  if (!raw || typeof raw !== "object") {
    throw new GeminiAnalysisError("Gemini chat returned a non-object JSON payload.");
  }

  const record = raw as Record<string, unknown>;
  const mood = record.kana_mood;
  const reply = record.reply;

  if (typeof mood !== "string" || !KANA_MOODS.includes(mood as KanaMood)) {
    throw new GeminiAnalysisError("Gemini chat response had an invalid kana_mood.");
  }
  if (typeof reply !== "string" || !reply.trim()) {
    throw new GeminiAnalysisError("Gemini chat response omitted a reply.");
  }

  return {
    kanaMood: mood as KanaMood,
    reply: reply.trim(),
  };
}

export async function chatWithKanaOnLog(params: {
  imageBase64: string | null;
  mimeType: string | null;
  model: KanaModel;
  ticker: string;
  positionSnapshot: string;
  currentPositionSnapshot?: string | null;
  userNote: string;
  analysis: KanaAnalysis | null;
  rawAnalysisJson: string;
  outcomeSummary?: string | null;
  previousLogs: LogEntry[];
  chatHistory: LogChatMessage[];
  newMessage: string;
}): Promise<{ reply: string; kanaMood: KanaMood; usage: KanaUsageMetrics }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new MissingApiKeyError();
  }

  const ai = new GoogleGenAI({ apiKey });

  // Turn 1: deterministic original chart + log context to preserve prefix caching across turns
  const turn1Parts: Part[] = [];
  if (params.imageBase64 && params.mimeType) {
    turn1Parts.push({
      inlineData: {
        mimeType: params.mimeType,
        data: params.imageBase64,
      },
    });
  }
  turn1Parts.push({
    text: buildUserPrompt({
      ticker: params.ticker,
      positionSnapshot: params.positionSnapshot,
      userNote: params.userNote,
      previousLogs: params.previousLogs,
    }),
  });

  // Turn 2: Kana's original structured analysis
  const contents: Content[] = [
    { role: "user", parts: turn1Parts },
    {
      role: "model",
      parts: [
        {
          text: formatKanaAnalysisForChat(params.analysis, params.rawAnalysisJson),
        },
      ],
    },
  ];

  // Prior chat turns (capped to last 24 messages to keep context crisp)
  for (const msg of params.chatHistory.slice(-24)) {
    contents.push({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    });
  }

  // Final user turn with optional live state / outcome / newly matched book sections
  const extraContext: string[] = [];
  if (
    params.currentPositionSnapshot &&
    params.currentPositionSnapshot !== params.positionSnapshot
  ) {
    extraContext.push(
      `[Context update: User's current position for ${params.ticker} is now "${params.currentPositionSnapshot}" (originally logged as "${params.positionSnapshot}").]`
    );
  }
  if (params.outcomeSummary) {
    extraContext.push(
      `[Context update: User later tagged this log's outcome as ${params.outcomeSummary}.]`
    );
  }
  const matchedBookSections = extractMatchedBookSectionsForQuestion(params.newMessage);
  if (matchedBookSections) {
    extraContext.push(matchedBookSections);
  }

  const finalQuestionText =
    extraContext.length > 0
      ? `${params.newMessage}\n\n${extraContext.join("\n\n")}`
      : params.newMessage;

  contents.push({
    role: "user",
    parts: [{ text: finalQuestionText }],
  });

  try {
    const response = await ai.models.generateContent({
      model: params.model,
      contents,
      config: {
        systemInstruction: KANA_CHAT_SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: KANA_CHAT_RESPONSE_SCHEMA,
        temperature: 0.35,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new GeminiAnalysisError("Gemini returned an empty chat response.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new GeminiAnalysisError("Gemini chat response was not valid JSON.");
    }

    const { kanaMood, reply } = validateKanaChatReply(parsed);
    const usage = extractUsageMetrics(params.model, response.usageMetadata);

    return {
      reply,
      kanaMood,
      usage,
    };
  } catch (error) {
    if (error instanceof MissingApiKeyError || error instanceof GeminiAnalysisError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Unknown Gemini API failure.";
    throw new GeminiAnalysisError(`Gemini chat request failed: ${message}`);
  }
}
