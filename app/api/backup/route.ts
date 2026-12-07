import { NextResponse } from "next/server";
import {
  BackupBusyError,
  createBackupArchive,
  getBackupSummary,
} from "@/lib/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const meta = new URL(request.url).searchParams.get("meta");
    if (meta === "1") {
      const summary = getBackupSummary();
      return NextResponse.json(summary, {
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }

    const { buffer, filename } = await createBackupArchive();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof BackupBusyError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to export backup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
