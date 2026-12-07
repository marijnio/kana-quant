import { NextResponse } from "next/server";
import {
  BackupBusyError,
  BackupValidationError,
  inspectBackupArchive,
  MAX_BACKUP_UPLOAD_BYTES,
  restoreBackupArchive,
} from "@/lib/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const fileField = formData.get("file");
    const modeField = formData.get("mode");

    const mode =
      typeof modeField === "string" && modeField.trim().length > 0
        ? modeField.trim()
        : "restore";

    if (mode !== "inspect" && mode !== "restore") {
      return NextResponse.json(
        { error: "Invalid backup restore mode." },
        { status: 400 }
      );
    }

    if (!(fileField instanceof File) || fileField.size === 0) {
      return NextResponse.json(
        { error: "Please select a non-empty .zip backup file." },
        { status: 400 }
      );
    }

    if (fileField.size > MAX_BACKUP_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Backup archive exceeds the 250 MB upload limit." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await fileField.arrayBuffer());

    if (mode === "inspect") {
      const inspection = inspectBackupArchive(buffer, fileField.name);
      return NextResponse.json(inspection, {
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }

    const result = await restoreBackupArchive(buffer, fileField.name);
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof BackupValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof BackupBusyError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to process backup archive.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
