import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { buildBookContextForPrompt } from "./books";
import { calculateGeminiCostUsd } from "./pricing";
import {
  KANA_MOODS,
  MARKET_STAGES,
  TIMING_VERDICTS,
  TRADE_LOCATION_GRADES,
  type KanaAnalysis,
  type KanaModel,
  type KanaUsageMetrics,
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
    const meta = response.usageMetadata;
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
        ? calculateGeminiCostUsd(params.model, {
            inputTokens,
            cachedInputTokens,
            outputTokens,
            thoughtsTokens,
          })
        : null;

    return {
      analysis,
      rawJson: JSON.stringify(analysis),
      usage: {
        input_tokens: inputTokens,
        cached_input_tokens: cachedInputTokens,
        output_tokens: outputTokens,
        thoughts_tokens: thoughtsTokens,
        estimated_cost_usd: estimatedCostUsd,
      },
    };
  } catch (error) {
    if (error instanceof MissingApiKeyError || error instanceof GeminiAnalysisError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Unknown Gemini API failure.";
    throw new GeminiAnalysisError(`Gemini API request failed: ${message}`);
  }
}
