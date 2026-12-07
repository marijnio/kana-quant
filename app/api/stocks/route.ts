import { NextResponse } from "next/server";
import {
  createStock,
  getStockById,
  listStocks,
  normalizeOptionalEntryDate,
} from "@/lib/db";
import { ensureTickerLogoCached } from "@/lib/tradingview-logos";
import { STOCK_STATUSES, type StockStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseNullableNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error("Numeric position fields must be non-negative finite numbers.");
  }
  return num;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") ?? undefined;
    if (status && status !== "All" && !STOCK_STATUSES.includes(status as StockStatus)) {
      return NextResponse.json({ error: "Invalid status filter." }, { status: 400 });
    }
    const stocks = listStocks(status);
    return NextResponse.json({ stocks });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list stocks.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (!body || typeof body.ticker !== "string") {
      return NextResponse.json({ error: "Ticker is required." }, { status: 400 });
    }

    const status =
      typeof body.status === "string" ? (body.status as StockStatus) : "Watching";
    if (!STOCK_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid stock status." }, { status: 400 });
    }

    const shares = parseNullableNumber(body.shares);
    const entry_price = parseNullableNumber(body.entry_price);
    const stop_loss = parseNullableNumber(body.stop_loss);
    const entry_date = normalizeOptionalEntryDate(body.entry_date);

    const stock = createStock({
      ticker: body.ticker,
      status,
      shares,
      entry_price,
      stop_loss,
      entry_date,
    });

    try {
      await ensureTickerLogoCached(stock.ticker, { timeoutMs: 3500 });
    } catch {
      // Non-fatal: UI will fall back to monogram if offline or logo unavailable
    }

    const hydrated = getStockById(stock.id) ?? stock;
    return NextResponse.json({ stock: hydrated }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create stock.";
    if (message.includes("UNIQUE constraint failed")) {
      return NextResponse.json(
        { error: "That ticker is already in your watchlist." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
