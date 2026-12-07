import { NextResponse } from "next/server";
import { normalizeAndValidateTicker } from "@/lib/db";
import { ensureTickerLogoCached } from "@/lib/tradingview-logos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ ticker: string }> }
) {
  let ticker: string;
  try {
    const { ticker: rawTicker } = await context.params;
    ticker = normalizeAndValidateTicker(decodeURIComponent(rawTicker));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid ticker.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const forceRefresh = new URL(request.url).searchParams.get("refresh") === "1";
  const result = await ensureTickerLogoCached(ticker, { forceRefresh });

  if (result.svg) {
    return new NextResponse(new Uint8Array(result.svg), {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  }

  return NextResponse.json(
    { error: "Logo not available." },
    {
      status: 404,
      headers: {
        "Cache-Control":
          result.cacheStatus === "not_found" ? "public, max-age=3600" : "no-store",
      },
    }
  );
}
