import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  createLogEntry,
  formatPositionSnapshot,
  getLogsForStock,
  getScreenshotsDir,
  getStockById,
} from "@/lib/db";
import {
  analyzeChartWithKana,
  GeminiAnalysisError,
  MissingApiKeyError,
} from "@/lib/gemini";
import { KANA_MODELS, type KanaModel } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

function parseStockId(rawId: string): number | null {
  const parsed = Number.parseInt(rawId, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const stockId = parseStockId(rawId);
  if (!stockId) {
    return NextResponse.json({ error: "Invalid stock ID." }, { status: 400 });
  }

  const stock = getStockById(stockId);
  if (!stock) {
    return NextResponse.json({ error: "Stock not found." }, { status: 404 });
  }

  const logs = getLogsForStock(stockId);
  return NextResponse.json({ stock, logs });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const stockId = parseStockId(rawId);
  if (!stockId) {
    return NextResponse.json({ error: "Invalid stock ID." }, { status: 400 });
  }

  const stock = getStockById(stockId);
  if (!stock) {
    return NextResponse.json({ error: "Stock not found." }, { status: 404 });
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";
    let userNote = "";
    let modelUsed: KanaModel = "gemini-4-hydrogen";
    let imageBuffer: Buffer | null = null;
    let mimeType = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const imageField = formData.get("image");
      const noteField = formData.get("user_note");
      const modelField = formData.get("model_used");

      userNote = typeof noteField === "string" ? noteField.trim() : "";
      if (typeof modelField === "string" && modelField.trim()) {
        if (!KANA_MODELS.includes(modelField as KanaModel)) {
          return NextResponse.json({ error: "Unsupported Gemini model." }, { status: 400 });
        }
        modelUsed = modelField as KanaModel;
      }

      if (!(imageField instanceof File) || imageField.size === 0) {
        return NextResponse.json(
          { error: "A chart screenshot image is required." },
          { status: 400 }
        );
      }
      mimeType = imageField.type.toLowerCase();
      if (!(mimeType in MIME_TO_EXT)) {
        return NextResponse.json(
          { error: "Unsupported image format. Please use PNG, JPEG, WebP, or GIF." },
          { status: 400 }
        );
      }
      if (imageField.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Screenshot exceeds 15 MB size limit." },
          { status: 400 }
        );
      }
      const arrayBuf = await imageField.arrayBuffer();
      imageBuffer = Buffer.from(arrayBuf);
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      userNote = typeof body.user_note === "string" ? body.user_note.trim() : "";
      if (typeof body.model_used === "string" && body.model_used.trim()) {
        if (!KANA_MODELS.includes(body.model_used as KanaModel)) {
          return NextResponse.json({ error: "Unsupported Gemini model." }, { status: 400 });
        }
        modelUsed = body.model_used as KanaModel;
      }

      const rawBase64 = typeof body.image_base64 === "string" ? body.image_base64.trim() : "";
      let detectedMime = typeof body.mime_type === "string" ? body.mime_type.toLowerCase() : "";
      let strippedBase64 = rawBase64;

      const dataUrlMatch = rawBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (dataUrlMatch) {
        detectedMime = dataUrlMatch[1].toLowerCase();
        strippedBase64 = dataUrlMatch[2];
      }

      if (!strippedBase64) {
        return NextResponse.json(
          { error: "A chart screenshot image is required." },
          { status: 400 }
        );
      }
      mimeType = detectedMime || "image/png";
      if (!(mimeType in MIME_TO_EXT)) {
        return NextResponse.json(
          { error: "Unsupported image format. Please use PNG, JPEG, WebP, or GIF." },
          { status: 400 }
        );
      }

      imageBuffer = Buffer.from(strippedBase64, "base64");
      if (imageBuffer.length === 0) {
        return NextResponse.json({ error: "Invalid image payload." }, { status: 400 });
      }
      if (imageBuffer.length > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Screenshot exceeds 15 MB size limit." },
          { status: 400 }
        );
      }
    }

    if (!userNote) {
      return NextResponse.json(
        { error: "Please add your pre-trade thesis or note before asking Kana." },
        { status: 400 }
      );
    }

    const previousLogs = getLogsForStock(stockId, 3);
    const positionSnapshot = formatPositionSnapshot(stock);
    const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;

    const { rawJson, usage } = await analyzeChartWithKana({
      imageBase64: imageBuffer.toString("base64"),
      mimeType: normalizedMime,
      model: modelUsed,
      ticker: stock.ticker,
      positionSnapshot,
      userNote,
      previousLogs,
    });

    const ext = MIME_TO_EXT[mimeType] ?? "png";
    const safeTicker = stock.ticker.replace(/[^A-Z0-9_-]/g, "_");
    const filename = `${safeTicker}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const targetPath = path.join(getScreenshotsDir(), filename);
    fs.writeFileSync(targetPath, imageBuffer);

    const log = createLogEntry({
      stock_id: stockId,
      screenshot_path: filename,
      position_snapshot: positionSnapshot,
      user_note: userNote,
      model_used: modelUsed,
      ai_response_json: rawJson,
      input_tokens: usage.input_tokens,
      cached_input_tokens: usage.cached_input_tokens,
      output_tokens: usage.output_tokens,
      thoughts_tokens: usage.thoughts_tokens,
      estimated_cost_usd: usage.estimated_cost_usd,
    });

    return NextResponse.json({ log }, { status: 201 });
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
    const message = error instanceof Error ? error.message : "Failed to create log entry.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
