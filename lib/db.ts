import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type {
  KanaAnalysis,
  LogEntry,
  OutcomeTag,
  Stock,
  StockStatus,
  StockWithMeta,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "journal.db");
const SCREENSHOTS_DIR = path.join(DATA_DIR, "screenshots");

const TICKER_REGEX = /^[A-Z0-9._^-]{1,16}$/;

type GlobalWithSqlite = typeof globalThis & {
  __kanaSqliteDb?: Database.Database;
};

let usageColumnsChecked = false;

const LOG_USAGE_COLUMNS: ReadonlyArray<{ name: string; sqlType: string }> = [
  { name: "input_tokens", sqlType: "INTEGER" },
  { name: "cached_input_tokens", sqlType: "INTEGER" },
  { name: "output_tokens", sqlType: "INTEGER" },
  { name: "thoughts_tokens", sqlType: "INTEGER" },
  { name: "estimated_cost_usd", sqlType: "REAL" },
];

function ensureLogUsageColumns(db: Database.Database): void {
  const existingCols = new Set(
    (db.prepare("PRAGMA table_info(log_entries)").all() as Array<{ name: string }>).map(
      (col) => col.name
    )
  );
  for (const col of LOG_USAGE_COLUMNS) {
    if (!existingCols.has(col.name)) {
      db.exec(`ALTER TABLE log_entries ADD COLUMN ${col.name} ${col.sqlType};`);
    }
  }
}

function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticker TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'Watching',
      shares REAL,
      entry_price REAL,
      stop_loss REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS log_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stock_id INTEGER NOT NULL,
      screenshot_path TEXT NOT NULL,
      position_snapshot TEXT,
      user_note TEXT NOT NULL,
      model_used TEXT NOT NULL,
      ai_response_json TEXT NOT NULL,
      input_tokens INTEGER,
      cached_input_tokens INTEGER,
      output_tokens INTEGER,
      thoughts_tokens INTEGER,
      estimated_cost_usd REAL,
      outcome_tag TEXT,
      r_multiple REAL,
      post_analysis_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_log_entries_stock_created
      ON log_entries (stock_id, created_at DESC, id DESC);
  `);
  ensureLogUsageColumns(db);
}

export function getDb(): Database.Database {
  const g = globalThis as GlobalWithSqlite;
  if (g.__kanaSqliteDb) {
    ensureDataDirs();
    if (!usageColumnsChecked) {
      ensureLogUsageColumns(g.__kanaSqliteDb);
      usageColumnsChecked = true;
    }
    return g.__kanaSqliteDb;
  }

  ensureDataDirs();
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  initSchema(db);
  usageColumnsChecked = true;
  g.__kanaSqliteDb = db;
  return db;
}

export function getScreenshotsDir(): string {
  ensureDataDirs();
  return SCREENSHOTS_DIR;
}

function formatPrice(value: number): string {
  return Number.isInteger(value) ? value.toFixed(2) : String(Number(value.toFixed(4)));
}

export function formatPositionSnapshot(stock: {
  status: StockStatus | string;
  shares: number | null;
  entry_price: number | null;
  stop_loss: number | null;
}): string {
  const parts: string[] = [];

  if (stock.status === "Long" || stock.status === "Short") {
    const qty = stock.shares !== null ? `${stock.shares}` : "";
    const entry = stock.entry_price !== null ? `@ $${formatPrice(stock.entry_price)}` : "";
    const core = [stock.status, qty, entry].filter(Boolean).join(" ");
    parts.push(core);
  } else if (stock.status === "Watching") {
    const watchNotes: string[] = ["Watching"];
    if (stock.entry_price !== null) {
      watchNotes.push(`Plan Entry: $${formatPrice(stock.entry_price)}`);
    }
    if (stock.shares !== null) {
      watchNotes.push(`Size: ${stock.shares}`);
    }
    parts.push(watchNotes.join(" | "));
  } else {
    const closedNotes: string[] = ["Closed"];
    if (stock.entry_price !== null) {
      closedNotes.push(`Ref Entry: $${formatPrice(stock.entry_price)}`);
    }
    parts.push(closedNotes.join(" | "));
  }

  if (stock.stop_loss !== null) {
    parts.push(`Stop: $${formatPrice(stock.stop_loss)}`);
  } else if (stock.status === "Watching" && stock.entry_price === null && stock.shares === null) {
    return "Watching (No active position)";
  }

  return parts.join(" | ");
}

export function parseAiAnalysis(rawJson: string): KanaAnalysis | null {
  try {
    const parsed = JSON.parse(rawJson) as KanaAnalysis;
    if (parsed && typeof parsed === "object" && "trade_location_grade" in parsed) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

interface RawLogRow {
  id: number;
  stock_id: number;
  screenshot_path: string;
  position_snapshot: string | null;
  user_note: string;
  model_used: string;
  ai_response_json: string;
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  thoughts_tokens: number | null;
  estimated_cost_usd: number | null;
  outcome_tag: OutcomeTag | null;
  r_multiple: number | null;
  post_analysis_note: string | null;
  created_at: string;
}

function hydrateLogRow(row: RawLogRow): LogEntry {
  return {
    ...row,
    input_tokens: row.input_tokens ?? null,
    cached_input_tokens: row.cached_input_tokens ?? null,
    output_tokens: row.output_tokens ?? null,
    thoughts_tokens: row.thoughts_tokens ?? null,
    estimated_cost_usd: row.estimated_cost_usd ?? null,
    ai_analysis: parseAiAnalysis(row.ai_response_json),
  };
}

export function listStocks(status?: string): StockWithMeta[] {
  const db = getDb();
  const hasFilter = status && status !== "All";
  const whereClause = hasFilter ? "WHERE s.status = ?" : "";

  const sql = `
    SELECT
      s.*,
      COUNT(l.id) AS log_count,
      MAX(l.created_at) AS latest_log_at,
      (
        SELECT l2.ai_response_json
        FROM log_entries l2
        WHERE l2.stock_id = s.id
        ORDER BY l2.created_at DESC, l2.id DESC
        LIMIT 1
      ) AS latest_ai_json
    FROM stocks s
    LEFT JOIN log_entries l ON l.stock_id = s.id
    ${whereClause}
    GROUP BY s.id
    ORDER BY s.updated_at DESC, s.id DESC
  `;

  type RawStockRow = Stock & {
    log_count: number;
    latest_log_at: string | null;
    latest_ai_json: string | null;
  };

  const rows = (hasFilter ? db.prepare(sql).all(status) : db.prepare(sql).all()) as RawStockRow[];

  return rows.map((row) => {
    const latestAnalysis = row.latest_ai_json ? parseAiAnalysis(row.latest_ai_json) : null;
    return {
      id: row.id,
      ticker: row.ticker,
      status: row.status,
      shares: row.shares,
      entry_price: row.entry_price,
      stop_loss: row.stop_loss,
      created_at: row.created_at,
      updated_at: row.updated_at,
      log_count: row.log_count,
      latest_log_at: row.latest_log_at,
      latest_grade: latestAnalysis?.trade_location_grade ?? null,
      latest_mood: latestAnalysis?.kana_mood ?? null,
      latest_verdict: latestAnalysis?.timing_verdict ?? null,
    };
  });
}

export function getStockById(id: number): Stock | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM stocks WHERE id = ?").get(id) as Stock | undefined;
  return row ?? null;
}

export function normalizeAndValidateTicker(rawTicker: string): string {
  const normalized = rawTicker.trim().toUpperCase();
  if (!TICKER_REGEX.test(normalized)) {
    throw new Error(
      "Ticker must be 1-16 characters using letters, numbers, or . _ ^ - (e.g. NVDA, BRK.B)."
    );
  }
  return normalized;
}

export function createStock(input: {
  ticker: string;
  status?: StockStatus;
  shares?: number | null;
  entry_price?: number | null;
  stop_loss?: number | null;
}): Stock {
  const db = getDb();
  const ticker = normalizeAndValidateTicker(input.ticker);
  const status: StockStatus = input.status ?? "Watching";
  const shares = input.shares ?? null;
  const entry_price = input.entry_price ?? null;
  const stop_loss = input.stop_loss ?? null;

  const result = db
    .prepare(
      `INSERT INTO stocks (ticker, status, shares, entry_price, stop_loss)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(ticker, status, shares, entry_price, stop_loss);

  const created = getStockById(Number(result.lastInsertRowid));
  if (!created) {
    throw new Error("Failed to read created stock record.");
  }
  return created;
}

export function updateStock(
  id: number,
  patch: {
    status?: StockStatus;
    shares?: number | null;
    entry_price?: number | null;
    stop_loss?: number | null;
  }
): Stock | null {
  const db = getDb();
  const existing = getStockById(id);
  if (!existing) return null;

  const nextStatus = patch.status ?? existing.status;
  const nextShares = patch.shares !== undefined ? patch.shares : existing.shares;
  const nextEntry = patch.entry_price !== undefined ? patch.entry_price : existing.entry_price;
  const nextStop = patch.stop_loss !== undefined ? patch.stop_loss : existing.stop_loss;

  db.prepare(
    `UPDATE stocks
     SET status = ?, shares = ?, entry_price = ?, stop_loss = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`
  ).run(nextStatus, nextShares, nextEntry, nextStop, id);

  return getStockById(id);
}

function removeScreenshotFileSafely(filename: string): void {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return;
  const fullPath = path.join(getScreenshotsDir(), safeName);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Best-effort cleanup
  }
}

export function deleteStock(id: number): boolean {
  const db = getDb();
  const existing = getStockById(id);
  if (!existing) return false;

  const screenshots = db
    .prepare("SELECT screenshot_path FROM log_entries WHERE stock_id = ?")
    .all(id) as Array<{ screenshot_path: string }>;

  const result = db.prepare("DELETE FROM stocks WHERE id = ?").run(id);
  if (result.changes > 0) {
    for (const row of screenshots) {
      removeScreenshotFileSafely(row.screenshot_path);
    }
    return true;
  }
  return false;
}

export function getLogsForStock(stockId: number, limit?: number): LogEntry[] {
  const db = getDb();
  const baseSql = `
    SELECT *
    FROM log_entries
    WHERE stock_id = ?
    ORDER BY created_at DESC, id DESC
  `;
  const rows = (
    typeof limit === "number"
      ? db.prepare(`${baseSql} LIMIT ?`).all(stockId, limit)
      : db.prepare(baseSql).all(stockId)
  ) as RawLogRow[];

  return rows.map(hydrateLogRow);
}

export function getLogById(id: number): LogEntry | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM log_entries WHERE id = ?").get(id) as
    | RawLogRow
    | undefined;
  return row ? hydrateLogRow(row) : null;
}

export function createLogEntry(input: {
  stock_id: number;
  screenshot_path: string;
  position_snapshot: string;
  user_note: string;
  model_used: string;
  ai_response_json: string;
  input_tokens?: number | null;
  cached_input_tokens?: number | null;
  output_tokens?: number | null;
  thoughts_tokens?: number | null;
  estimated_cost_usd?: number | null;
}): LogEntry {
  const db = getDb();

  const insertAndTouch = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO log_entries
          (stock_id, screenshot_path, position_snapshot, user_note, model_used, ai_response_json, input_tokens, cached_input_tokens, output_tokens, thoughts_tokens, estimated_cost_usd)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.stock_id,
        input.screenshot_path,
        input.position_snapshot,
        input.user_note,
        input.model_used,
        input.ai_response_json,
        input.input_tokens ?? null,
        input.cached_input_tokens ?? null,
        input.output_tokens ?? null,
        input.thoughts_tokens ?? null,
        input.estimated_cost_usd ?? null
      );

    db.prepare("UPDATE stocks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
      input.stock_id
    );

    return Number(result.lastInsertRowid);
  });

  const newId = insertAndTouch();
  const created = getLogById(newId);
  if (!created) {
    throw new Error("Failed to read created log entry.");
  }
  return created;
}

export function updateLogOutcome(
  id: number,
  patch: {
    outcome_tag?: OutcomeTag | null;
    r_multiple?: number | null;
    post_analysis_note?: string | null;
  }
): LogEntry | null {
  const db = getDb();
  const existing = getLogById(id);
  if (!existing) return null;

  const nextOutcome =
    patch.outcome_tag !== undefined ? patch.outcome_tag : existing.outcome_tag;
  const nextR = patch.r_multiple !== undefined ? patch.r_multiple : existing.r_multiple;
  const nextNote =
    patch.post_analysis_note !== undefined
      ? patch.post_analysis_note
      : existing.post_analysis_note;

  db.prepare(
    `UPDATE log_entries
     SET outcome_tag = ?, r_multiple = ?, post_analysis_note = ?
     WHERE id = ?`
  ).run(nextOutcome, nextR, nextNote, id);

  return getLogById(id);
}

export function deleteLogEntry(id: number): boolean {
  const db = getDb();
  const existing = getLogById(id);
  if (!existing) return false;

  const result = db.prepare("DELETE FROM log_entries WHERE id = ?").run(id);
  if (result.changes > 0) {
    removeScreenshotFileSafely(existing.screenshot_path);
    return true;
  }
  return false;
}
