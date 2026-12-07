import { NextResponse } from "next/server";
import { deleteLogEntry, updateLogOutcome } from "@/lib/db";
import { OUTCOME_TAGS, type OutcomeTag } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseLogId(rawId: string): number | null {
  const parsed = Number.parseInt(rawId, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseLogId(rawId);
    if (!id) {
      return NextResponse.json({ error: "Invalid log ID." }, { status: 400 });
    }

    const body = (await request.json()) as Record<string, unknown>;

    let outcome_tag: OutcomeTag | null | undefined;
    if (body.outcome_tag !== undefined) {
      if (body.outcome_tag === null || body.outcome_tag === "") {
        outcome_tag = null;
      } else if (
        typeof body.outcome_tag === "string" &&
        OUTCOME_TAGS.includes(body.outcome_tag as OutcomeTag)
      ) {
        outcome_tag = body.outcome_tag as OutcomeTag;
      } else {
        return NextResponse.json({ error: "Invalid outcome tag." }, { status: 400 });
      }
    }

    let r_multiple: number | null | undefined;
    if (body.r_multiple !== undefined) {
      if (body.r_multiple === null || body.r_multiple === "") {
        r_multiple = null;
      } else {
        const parsed = Number(body.r_multiple);
        if (!Number.isFinite(parsed)) {
          return NextResponse.json({ error: "R-multiple must be a valid number." }, { status: 400 });
        }
        r_multiple = parsed;
      }
    }

    let post_analysis_note: string | null | undefined;
    if (body.post_analysis_note !== undefined) {
      if (body.post_analysis_note === null) {
        post_analysis_note = null;
      } else if (typeof body.post_analysis_note === "string") {
        const trimmed = body.post_analysis_note.trim();
        post_analysis_note = trimmed.length > 0 ? trimmed : null;
      } else {
        return NextResponse.json({ error: "Invalid post-analysis note." }, { status: 400 });
      }
    }

    const updated = updateLogOutcome(id, {
      outcome_tag,
      r_multiple,
      post_analysis_note,
    });
    if (!updated) {
      return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
    }

    return NextResponse.json({ log: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update log outcome.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const id = parseLogId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid log ID." }, { status: 400 });
  }

  const deleted = deleteLogEntry(id);
  if (!deleted) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
