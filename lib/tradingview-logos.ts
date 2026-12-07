import fs from "node:fs";
import path from "node:path";
import {
  getLogosDir,
  getStockByTicker,
  normalizeAndValidateTicker,
  updateStockLogoMeta,
} from "./db";

const TV_SCANNER_BASE = "https://scanner.tradingview.com";
const TV_LOGO_CDN_BASE = "https://s3-symbol-logo.tradingview.com";

const PRIMARY_US_EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "ARCA", "CBOE"]);
const PREFERRED_ASSET_TYPES = new Set(["stock", "fund", "dr"]);
const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_SVG_BYTES = 512_000;

export type SymbolLookupResult =
  | { status: "found"; logoId: string; companyName: string | null }
  | { status: "not_found" }
  | { status: "error" };

export type EnsureLogoResult = {
  svg: Buffer | null;
  cacheStatus: "hit" | "fetched" | "not_found" | "error";
};

const inflightRequests = new Map<string, Promise<EnsureLogoResult>>();

export function tickerToLogoFilename(ticker: string): string {
  const safe = ticker
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]/g, "_");
  return `${safe}.svg`;
}

export function getCachedLogoPath(ticker: string): string {
  return path.join(getLogosDir(), tickerToLogoFilename(ticker));
}

export function readCachedLogoSvg(ticker: string): Buffer | null {
  const logoPath = getCachedLogoPath(ticker);
  try {
    if (!fs.existsSync(logoPath)) return null;
    const buf = fs.readFileSync(logoPath);
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

export function isValidTradingViewLogoId(logoid: string): boolean {
  if (!logoid) return false;
  if (logoid.includes("..") || logoid.endsWith("/")) return false;
  return /^[a-z0-9][a-z0-9/_-]{0,127}$/i.test(logoid);
}

export function sanitizeAndValidateSvg(raw: string): string | null {
  if (!raw || raw.length === 0 || raw.length > MAX_SVG_BYTES) return null;
  const lower = raw.toLowerCase();
  if (!lower.includes("<svg") || !lower.includes("</svg>")) return null;
  if (
    lower.includes("<script") ||
    lower.includes("javascript:") ||
    lower.includes("onload=") ||
    lower.includes("onerror=")
  ) {
    return null;
  }
  return raw;
}

function buildTickerCandidates(ticker: string): string[] {
  const candidates = [ticker];
  if (ticker.includes("-")) {
    const dotted = ticker.replace(/-/g, ".");
    if (!candidates.includes(dotted)) {
      candidates.push(dotted);
    }
  }
  return candidates;
}

interface ScannerResponse {
  data?: Array<{
    s?: string;
    d?: unknown[];
  }>;
}

interface ScoredCandidate {
  logoId: string;
  companyName: string | null;
  score: number;
  marketCap: number;
}

function scoreEquityRows(
  rows: Array<{ s?: string; d?: unknown[] }>,
  requestedTicker: string,
  candidates: Set<string>
): ScoredCandidate | null {
  let best: ScoredCandidate | null = null;

  for (const row of rows) {
    const cols = Array.isArray(row.d) ? row.d : [];
    const name = typeof cols[0] === "string" ? cols[0].trim() : "";
    const description = typeof cols[1] === "string" ? cols[1].trim() : null;
    const logoId = typeof cols[2] === "string" ? cols[2].trim() : "";
    const exchange = typeof cols[3] === "string" ? cols[3].trim().toUpperCase() : "";
    const assetType = typeof cols[4] === "string" ? cols[4].trim().toLowerCase() : "";
    const marketCap =
      typeof cols[5] === "number" && Number.isFinite(cols[5]) ? cols[5] : 0;
    const isPrimary = cols[6] === true;

    if (!name || !candidates.has(name.toUpperCase())) continue;
    if (!isValidTradingViewLogoId(logoId)) continue;

    let score = 0;
    if (PRIMARY_US_EXCHANGES.has(exchange)) score += 1000;
    if (isPrimary) score += 500;
    if (PREFERRED_ASSET_TYPES.has(assetType)) score += 100;
    if (name.toUpperCase() === requestedTicker) score += 50;

    if (
      !best ||
      score > best.score ||
      (score === best.score && marketCap > best.marketCap)
    ) {
      best = {
        logoId,
        companyName: description || null,
        score,
        marketCap,
      };
    }
  }

  return best;
}

function scoreCryptoRows(
  rows: Array<{ s?: string; d?: unknown[] }>,
  requestedTicker: string,
  candidates: Set<string>
): ScoredCandidate | null {
  let best: ScoredCandidate | null = null;

  for (const row of rows) {
    const cols = Array.isArray(row.d) ? row.d : [];
    const name = typeof cols[0] === "string" ? cols[0].trim() : "";
    const description = typeof cols[1] === "string" ? cols[1].trim() : null;
    const baseLogoId = typeof cols[2] === "string" ? cols[2].trim() : "";
    const fallbackLogoId = typeof cols[3] === "string" ? cols[3].trim() : "";
    const logoId = baseLogoId || fallbackLogoId;
    const exchange = typeof cols[4] === "string" ? cols[4].trim().toUpperCase() : "";

    if (!name || !candidates.has(name.toUpperCase())) continue;
    if (!isValidTradingViewLogoId(logoId)) continue;

    let score = 0;
    if (exchange === "COINBASE" || exchange === "BINANCE" || exchange === "KRAKEN") {
      score += 100;
    }
    if (name.toUpperCase() === requestedTicker) score += 50;

    if (!best || score > best.score) {
      best = {
        logoId,
        companyName: description || null,
        score,
        marketCap: 0,
      };
    }
  }

  return best;
}

async function queryScanner(
  market: "america" | "global" | "crypto",
  candidates: string[],
  columns: string[],
  timeoutMs: number
): Promise<{ ok: boolean; rows: Array<{ s?: string; d?: unknown[] }> }> {
  try {
    const response = await fetch(`${TV_SCANNER_BASE}/${market}/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filter: [{ left: "name", operation: "in_range", right: candidates }],
        columns,
        range: [0, 15],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { ok: false, rows: [] };
    }

    const payload = (await response.json()) as ScannerResponse;
    if (!payload || !Array.isArray(payload.data)) {
      return { ok: false, rows: [] };
    }

    return { ok: true, rows: payload.data };
  } catch {
    return { ok: false, rows: [] };
  }
}

export async function lookupTradingViewSymbol(
  ticker: string,
  timeoutMs = 4000
): Promise<SymbolLookupResult> {
  const normalized = ticker.trim().toUpperCase();
  const candidates = buildTickerCandidates(normalized);
  const candidateSet = new Set(candidates.map((c) => c.toUpperCase()));
  const equityColumns = [
    "name",
    "description",
    "logoid",
    "exchange",
    "type",
    "market_cap_basic",
    "is_primary",
  ];

  let anyCleanResponse = false;

  const america = await queryScanner("america", candidates, equityColumns, timeoutMs);
  if (america.ok) {
    anyCleanResponse = true;
    const match = scoreEquityRows(america.rows, normalized, candidateSet);
    if (match) {
      return {
        status: "found",
        logoId: match.logoId,
        companyName: match.companyName,
      };
    }
  }

  const global = await queryScanner("global", candidates, equityColumns, timeoutMs);
  if (global.ok) {
    anyCleanResponse = true;
    const match = scoreEquityRows(global.rows, normalized, candidateSet);
    if (match) {
      return {
        status: "found",
        logoId: match.logoId,
        companyName: match.companyName,
      };
    }
  }

  const crypto = await queryScanner(
    "crypto",
    candidates,
    ["name", "description", "base_currency_logoid", "logoid", "exchange"],
    timeoutMs
  );
  if (crypto.ok) {
    anyCleanResponse = true;
    const match = scoreCryptoRows(crypto.rows, normalized, candidateSet);
    if (match) {
      return {
        status: "found",
        logoId: match.logoId,
        companyName: match.companyName,
      };
    }
  }

  return anyCleanResponse ? { status: "not_found" } : { status: "error" };
}

async function fetchSvgFromUrl(url: string, timeoutMs: number): Promise<{
  status: number;
  svg: string | null;
}> {
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { status: response.status, svg: null };
    }
    const text = await response.text();
    const sanitized = sanitizeAndValidateSvg(text);
    return { status: response.status, svg: sanitized };
  } catch {
    return { status: 0, svg: null };
  }
}

export async function downloadTradingViewLogoSvg(
  logoId: string,
  timeoutMs = 4000
): Promise<string | null> {
  if (!isValidTradingViewLogoId(logoId)) return null;

  const primary = await fetchSvgFromUrl(`${TV_LOGO_CDN_BASE}/${logoId}.svg`, timeoutMs);
  if (primary.svg) return primary.svg;

  if (primary.status === 404) {
    const big = await fetchSvgFromUrl(
      `${TV_LOGO_CDN_BASE}/${logoId}--big.svg`,
      timeoutMs
    );
    if (big.svg) return big.svg;
  }

  return null;
}

function writeLogoAtomically(ticker: string, svgText: string): Buffer {
  const destPath = getCachedLogoPath(ticker);
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
  const buf = Buffer.from(svgText, "utf8");
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  return buf;
}

function isNegativeCacheFresh(checkedAt: string): boolean {
  const normalized = checkedAt.includes("T")
    ? checkedAt
    : `${checkedAt.replace(" ", "T")}Z`;
  const parsedMs = Date.parse(normalized);
  if (!Number.isFinite(parsedMs)) return false;
  return Date.now() - parsedMs < NEGATIVE_CACHE_TTL_MS;
}

async function resolveAndCacheLogo(
  ticker: string,
  options: { forceRefresh: boolean; timeoutMs: number }
): Promise<EnsureLogoResult> {
  const { forceRefresh, timeoutMs } = options;
  const stock = getStockByTicker(ticker);

  if (!forceRefresh && stock?.logo_id) {
    const svgText = await downloadTradingViewLogoSvg(stock.logo_id, timeoutMs);
    if (svgText) {
      const buf = writeLogoAtomically(ticker, svgText);
      return { svg: buf, cacheStatus: "fetched" };
    }
  }

  if (!forceRefresh && stock && !stock.logo_id && stock.logo_checked_at) {
    if (isNegativeCacheFresh(stock.logo_checked_at)) {
      return { svg: null, cacheStatus: "not_found" };
    }
  }

  const lookup = await lookupTradingViewSymbol(ticker, timeoutMs);
  if (lookup.status === "found") {
    const svgText = await downloadTradingViewLogoSvg(lookup.logoId, timeoutMs);
    if (!svgText) {
      return { svg: null, cacheStatus: "error" };
    }
    const buf = writeLogoAtomically(ticker, svgText);
    if (stock) {
      updateStockLogoMeta(ticker, {
        logo_id: lookup.logoId,
        company_name: lookup.companyName,
      });
    }
    return { svg: buf, cacheStatus: "fetched" };
  }

  if (lookup.status === "not_found") {
    if (stock) {
      updateStockLogoMeta(ticker, { logo_id: null });
    }
    return { svg: null, cacheStatus: "not_found" };
  }

  return { svg: null, cacheStatus: "error" };
}

export async function ensureTickerLogoCached(
  rawTicker: string,
  options?: { forceRefresh?: boolean; timeoutMs?: number }
): Promise<EnsureLogoResult> {
  const ticker = normalizeAndValidateTicker(rawTicker);
  const forceRefresh = options?.forceRefresh ?? false;
  const timeoutMs = options?.timeoutMs ?? 4000;

  if (!forceRefresh) {
    const cached = readCachedLogoSvg(ticker);
    if (cached) {
      return { svg: cached, cacheStatus: "hit" };
    }
  }

  const existingPromise = inflightRequests.get(ticker);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = resolveAndCacheLogo(ticker, { forceRefresh, timeoutMs }).finally(() => {
    inflightRequests.delete(ticker);
  });
  inflightRequests.set(ticker, promise);
  return promise;
}
