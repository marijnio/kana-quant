import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getScreenshotsDir } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const safeName = path.basename(filename);

  if (!safeName || safeName !== filename || !/^[A-Za-z0-9._-]+$/.test(safeName)) {
    return NextResponse.json({ error: "Invalid screenshot filename." }, { status: 400 });
  }

  const filePath = path.join(getScreenshotsDir(), safeName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Screenshot not found." }, { status: 404 });
  }

  const ext = path.extname(safeName).toLowerCase();
  const contentType = EXT_TO_MIME[ext] ?? "application/octet-stream";
  const buffer = fs.readFileSync(filePath);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
