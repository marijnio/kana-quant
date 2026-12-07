import { NextResponse } from "next/server";
import {
  deleteStock,
  getStockById,
  normalizeOptionalEntryDate,
  updateStock,
} from "@/lib/db";
import { STOCK_STATUSES, type StockStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseStockId(rawId: string): number | null {
  const parsed = Number.parseInt(rawId, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseNullableNumberPatch(
  value: unknown
): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error("Shares, entry price, and stop-loss must be non-negative numbers.");
  }
  return num;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const id = parseStockId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid stock ID." }, { status: 400 });
  }

  const stock = getStockById(id);
  if (!stock) {
    return NextResponse.json({ error: "Stock not found." }, { status: 404 });
  }
  return NextResponse.json({ stock });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseStockId(rawId);
    if (!id) {
      return NextResponse.json({ error: "Invalid stock ID." }, { status: 400 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    let status: StockStatus | undefined;
    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !STOCK_STATUSES.includes(body.status as StockStatus)) {
        return NextResponse.json({ error: "Invalid stock status." }, { status: 400 });
      }
      status = body.status as StockStatus;
    }

    const shares = parseNullableNumberPatch(body.shares);
    const entry_price = parseNullableNumberPatch(body.entry_price);
    const stop_loss = parseNullableNumberPatch(body.stop_loss);
    const entry_date =
      body.entry_date !== undefined
        ? normalizeOptionalEntryDate(body.entry_date)
        : undefined;

    const updated = updateStock(id, {
      status,
      shares,
      entry_price,
      stop_loss,
      entry_date,
    });
    if (!updated) {
      return NextResponse.json({ error: "Stock not found." }, { status: 404 });
    }
    return NextResponse.json({ stock: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update stock.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const id = parseStockId(rawId);
  if (!id) {
    return NextResponse.json({ error: "Invalid stock ID." }, { status: 400 });
  }

  const deleted = deleteStock(id);
  if (!deleted) {
    return NextResponse.json({ error: "Stock not found." }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
