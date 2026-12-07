import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  clearChatMessagesForLog,
  createLogChatTurn,
  formatPositionSnapshot,
  getChatMessagesForLog,
  getLogById,
  getPreviousLogsBefore,
  getScreenshotsDir,
  getStockById,
} from "@/lib/db";
import {
  chatWithKanaOnLog,
  GeminiAnalysisError,
  MissingApiKeyError,
} from "@/lib/gemini";
import { KANA_MODELS, type KanaModel, type LogEntry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MESSAGE_LENGTH = 4000;

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function parseLogId(rawId: string): number | null {
  const parsed = Number.parseInt(rawId, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function readLogScreenshotBase64(screenshotPath: string): {
  imageBase64: string | null;
  mimeType: string | null;
} {
  const safeName = path.basename(screenshotPath);
  if (!safeName || safeName !== screenshotPath) {
    return { imageBase64: null, mimeType: null };
  }

  const fullPath = path.join(getScreenshotsDir(), safeName);
  if (!fs.existsSync(fullPath)) {
    return { imageBase64: null, mimeType: null };
  }

  const ext = path.extname(safeName).toLowerCase();
  const mimeType = EXT_TO_MIME[ext] ?? "image/png";
  const imageBase64 = fs.readFileSync(fullPath).toString("base64");
  return { imageBase64, mimeType };
}

function formatOutcomeSummary(log: LogEntry): string | null {
  if (!log.outcome_tag && log.r_multiple === null && !log.post_analysis_note) {
    return null;
  }
  const parts: string[] = [];
  if (log.outcome_tag) {
    parts.push(log.outcome_tag);
  }
  if (log.r_multiple !== null) {
    parts.push(`${log.r_multiple >= 0 ? "+" : ""}${log.r_multiple}R`);
  }
  if (log.post_analysis_note) {
    parts.push(`"${log.post_analysis_note}"`);
  }
  return parts.join(" · ");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const logId = parseLogId(rawId);
  if (!logId) {
    return NextResponse.json({ error: "Invalid log ID." }, { status: 400 });
  }

  const log = getLogById(logId);
  if (!log) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }

  const messages = getChatMessagesForLog(logId);
  return NextResponse.json({ messages });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const logId = parseLogId(rawId);
  if (!logId) {
    return NextResponse.json({ error: "Invalid log ID." }, { status: 400 });
  }

  try {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
    if (!rawMessage) {
      return NextResponse.json(
        { error: "Please enter a question for Kana." },
        { status: 400 }
      );
    }
    if (rawMessage.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Question exceeds ${MAX_MESSAGE_LENGTH} character limit.` },
        { status: 400 }
      );
    }

    let modelUsed: KanaModel = "gemini-4-hydrogen";
    if (typeof body.model_used === "string" && body.model_used.trim()) {
      if (!KANA_MODELS.includes(body.model_used as KanaModel)) {
        return NextResponse.json({ error: "Unsupported Gemini model." }, { status: 400 });
      }
      modelUsed = body.model_used as KanaModel;
    }

    const log = getLogById(logId);
    if (!log) {
      return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
    }

    const stock = getStockById(log.stock_id);
    if (!stock) {
      return NextResponse.json({ error: "Stock not found." }, { status: 404 });
    }

    const { imageBase64, mimeType } = readLogScreenshotBase64(log.screenshot_path);
    const previousLogs = getPreviousLogsBefore(log.stock_id, log.id, 3);
    const chatHistory = getChatMessagesForLog(log.id);
    const currentPositionSnapshot = formatPositionSnapshot(stock);
    const outcomeSummary = formatOutcomeSummary(log);

    const { reply, kanaMood, usage } = await chatWithKanaOnLog({
      imageBase64,
      mimeType,
      model: modelUsed,
      ticker: stock.ticker,
      positionSnapshot: log.position_snapshot ?? currentPositionSnapshot,
      currentPositionSnapshot,
      userNote: log.user_note,
      analysis: log.ai_analysis,
      rawAnalysisJson: log.ai_response_json,
      outcomeSummary,
      previousLogs,
      chatHistory,
      newMessage: rawMessage,
    });

    const turn = createLogChatTurn({
      log_id: log.id,
      user_content: rawMessage,
      assistant_content: reply,
      kana_mood: kanaMood,
      model_used: modelUsed,
      input_tokens: usage.input_tokens,
      cached_input_tokens: usage.cached_input_tokens,
      output_tokens: usage.output_tokens,
      thoughts_tokens: usage.thoughts_tokens,
      estimated_cost_usd: usage.estimated_cost_usd,
    });

    return NextResponse.json(
      {
        user_message: turn.userMessage,
        assistant_message: turn.assistantMessage,
        chat_message_count: turn.meta.chat_message_count,
        chat_cost_usd: turn.meta.chat_cost_usd,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof MissingApiKeyError) {
      return NextResponse.json(
        { error: error.message, code: "MISSING_API_KEY" },
        { status: 503 }
      );
    }
    if (error instanceof GeminiAnalysisError) {
      return NextResponse.json(
        { error: error.message, code: "GEMINI_ERROR" },
        { status: 502 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to send follow-up message.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const logId = parseLogId(rawId);
  if (!logId) {
    return NextResponse.json({ error: "Invalid log ID." }, { status: 400 });
  }

  const log = getLogById(logId);
  if (!log) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }

  const deletedCount = clearChatMessagesForLog(logId);
  return NextResponse.json({
    cleared: true,
    deleted_count: deletedCount,
    chat_message_count: 0,
    chat_cost_usd: null,
  });
}
