import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type {
  ChatRole,
  KanaAnalysis,
  KanaMood,
  LogChatMessage,
  LogChatMeta,
  LogEntry,
  OutcomeTag,
  Stock,
  StockStatus,
  StockWithMeta,
} from "./types";

export function getDataDir(): string {
  return process.env.KANA_DATA_DIR
    ? path.resolve(process.env.KANA_DATA_DIR)
    : path.join(process.cwd(), "data");
}

export function getDbPath(): string {
  return path.join(getDataDir(), "journal.db");
}

function getRawScreenshotsDir(): string {
  return path.join(getDataDir(), "screenshots");
}

function getRawLogosDir(): string {
  return path.join(getDataDir(), "logos");
}

const TICKER_REGEX = /^[A-Z0-9._^-]{1,16}$/;

type GlobalWithSqlite = typeof globalThis & {
  __kanaSqliteDb?: Database.Database;
};

let usageColumnsChecked = false;
let chatSchemaChecked = false;
let stockLogoColumnsChecked = false;
let stockEntryDateColumnChecked = false;

const STOCK_LOGO_COLUMNS: ReadonlyArray<{ name: string; sqlType: string }> = [
  { name: "logo_id", sqlType: "TEXT" },
  { name: "company_name", sqlType: "TEXT" },
  { name: "logo_checked_at", sqlType: "DATETIME" },
];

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

function ensureChatSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS log_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      kana_mood TEXT,
      model_used TEXT,
      input_tokens INTEGER,
      cached_input_tokens INTEGER,
      output_tokens INTEGER,
      thoughts_tokens INTEGER,
      estimated_cost_usd REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (log_id) REFERENCES log_entries(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_log_chat_messages_log_created
      ON log_chat_messages (log_id, created_at ASC, id ASC);
  `);
}

function ensureStockLogoColumns(db: Database.Database): void {
  const existingCols = new Set(
    (db.prepare("PRAGMA table_info(stocks)").all() as Array<{ name: string }>).map(
      (col) => col.name
    )
  );
  for (const col of STOCK_LOGO_COLUMNS) {
    if (!existingCols.has(col.name)) {
      db.exec(`ALTER TABLE stocks ADD COLUMN ${col.name} ${col.sqlType};`);
    }
  }
}

function ensureStockEntryDateColumn(db: Database.Database): void {
  const existingCols = new Set(
    (db.prepare("PRAGMA table_info(stocks)").all() as Array<{ name: string }>).map(
      (col) => col.name
    )
  );
  if (!existingCols.has("entry_date")) {
    db.exec("ALTER TABLE stocks ADD COLUMN entry_date TEXT;");
  }
}

function ensureDataDirs(): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.mkdirSync(getRawScreenshotsDir(), { recursive: true });
  fs.mkdirSync(getRawLogosDir(), { recursive: true });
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
      entry_date TEXT,
      logo_id TEXT,
      company_name TEXT,
      logo_checked_at DATETIME,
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
  ensureStockLogoColumns(db);
  ensureStockEntryDateColumn(db);
  ensureLogUsageColumns(db);
  ensureChatSchema(db);
}

export function getDb(): Database.Database {
  const g = globalThis as GlobalWithSqlite;
  if (g.__kanaSqliteDb) {
    ensureDataDirs();
    if (!stockLogoColumnsChecked) {
      ensureStockLogoColumns(g.__kanaSqliteDb);
      stockLogoColumnsChecked = true;
    }
    if (!stockEntryDateColumnChecked) {
      ensureStockEntryDateColumn(g.__kanaSqliteDb);
      stockEntryDateColumnChecked = true;
    }
    if (!usageColumnsChecked) {
      ensureLogUsageColumns(g.__kanaSqliteDb);
      usageColumnsChecked = true;
    }
    if (!chatSchemaChecked) {
      ensureChatSchema(g.__kanaSqliteDb);
      chatSchemaChecked = true;
    }
    return g.__kanaSqliteDb;
  }

  ensureDataDirs();
  const db = new Database(getDbPath());
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  initSchema(db);
  stockLogoColumnsChecked = true;
  stockEntryDateColumnChecked = true;
  usageColumnsChecked = true;
  chatSchemaChecked = true;
  g.__kanaSqliteDb = db;
  return db;
}

export function closeDb(): void {
  const g = globalThis as GlobalWithSqlite;
  if (g.__kanaSqliteDb) {
    try {
      g.__kanaSqliteDb.close();
    } finally {
      delete g.__kanaSqliteDb;
    }
  }
  usageColumnsChecked = false;
  chatSchemaChecked = false;
  stockLogoColumnsChecked = false;
  stockEntryDateColumnChecked = false;
}

export function getScreenshotsDir(): string {
  ensureDataDirs();
  return getRawScreenshotsDir();
}

export function getLogosDir(): string {
  ensureDataDirs();
  return getRawLogosDir();
}

function formatPrice(value: number): string {
  return Number.isInteger(value) ? value.toFixed(2) : String(Number(value.toFixed(4)));
}

export function normalizeOptionalEntryDate(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string") {
    throw new Error("Entry date must be a valid YYYY-MM-DD date.");
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error("Entry date must be a valid YYYY-MM-DD date.");
  }
  const [yearStr, monthStr, dayStr] = trimmed.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error("Entry date must be a valid YYYY-MM-DD date.");
  }
  return trimmed;
}

export function formatPositionSnapshot(stock: {
  status: StockStatus | string;
  shares: number | null;
  entry_price: number | null;
  stop_loss: number | null;
  entry_date?: string | null;
}): string {
  const parts: string[] = [];

  if (stock.status === "Long" || stock.status === "Short") {
    const qty = stock.shares !== null ? `${stock.shares}` : "";
    const entry = stock.entry_price !== null ? `@ $${formatPrice(stock.entry_price)}` : "";
    const core = [stock.status, qty, entry].filter(Boolean).join(" ");
    parts.push(core);
    if (stock.entry_date) {
      parts.push(`Entered: ${stock.entry_date}`);
    }
  } else if (stock.status === "Watching") {
    const watchNotes: string[] = ["Watching"];
    if (stock.entry_price !== null) {
      watchNotes.push(`Plan Entry: $${formatPrice(stock.entry_price)}`);
    }
    if (stock.shares !== null) {
      watchNotes.push(`Size: ${stock.shares}`);
    }
    if (stock.entry_date) {
      watchNotes.push(`Entry Date: ${stock.entry_date}`);
    }
    parts.push(watchNotes.join(" | "));
  } else {
    const closedNotes: string[] = ["Closed"];
    if (stock.entry_price !== null) {
      closedNotes.push(`Ref Entry: $${formatPrice(stock.entry_price)}`);
    }
    if (stock.entry_date) {
      closedNotes.push(`Entered: ${stock.entry_date}`);
    }
    parts.push(closedNotes.join(" | "));
  }

  if (stock.stop_loss !== null) {
    parts.push(`Stop: $${formatPrice(stock.stop_loss)}`);
  } else if (
    stock.status === "Watching" &&
    stock.entry_price === null &&
    stock.shares === null &&
    !stock.entry_date
  ) {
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
  chat_message_count: number | null;
  chat_cost_usd: number | null;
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
    chat_message_count: Number(row.chat_message_count ?? 0),
    chat_cost_usd:
      row.chat_cost_usd !== null && row.chat_cost_usd !== undefined
        ? Number(Number(row.chat_cost_usd).toFixed(6))
        : null,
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
      entry_date: row.entry_date ?? null,
      logo_id: row.logo_id ?? null,
      company_name: row.company_name ?? null,
      logo_checked_at: row.logo_checked_at ?? null,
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

function hydrateStockRow(row: Stock): Stock {
  return {
    ...row,
    entry_date: row.entry_date ?? null,
    logo_id: row.logo_id ?? null,
    company_name: row.company_name ?? null,
    logo_checked_at: row.logo_checked_at ?? null,
  };
}

export function getStockById(id: number): Stock | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM stocks WHERE id = ?").get(id) as Stock | undefined;
  return row ? hydrateStockRow(row) : null;
}

export function getStockByTicker(ticker: string): Stock | null {
  const db = getDb();
  const normalized = ticker.trim().toUpperCase();
  const row = db.prepare("SELECT * FROM stocks WHERE ticker = ?").get(normalized) as
    | Stock
    | undefined;
  return row ? hydrateStockRow(row) : null;
}

export function updateStockLogoMeta(
  ticker: string,
  meta: { logo_id: string | null; company_name?: string | null }
): void {
  const db = getDb();
  const normalized = ticker.trim().toUpperCase();
  if (meta.company_name === undefined) {
    db.prepare(
      `UPDATE stocks
       SET logo_id = ?, logo_checked_at = CURRENT_TIMESTAMP
       WHERE ticker = ?`
    ).run(meta.logo_id, normalized);
    return;
  }

  db.prepare(
    `UPDATE stocks
     SET logo_id = ?, company_name = ?, logo_checked_at = CURRENT_TIMESTAMP
     WHERE ticker = ?`
  ).run(meta.logo_id, meta.company_name, normalized);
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
  entry_date?: string | null;
}): Stock {
  const db = getDb();
  const ticker = normalizeAndValidateTicker(input.ticker);
  const status: StockStatus = input.status ?? "Watching";
  const shares = input.shares ?? null;
  const entry_price = input.entry_price ?? null;
  const stop_loss = input.stop_loss ?? null;
  const entry_date = normalizeOptionalEntryDate(input.entry_date);

  const result = db
    .prepare(
      `INSERT INTO stocks (ticker, status, shares, entry_price, stop_loss, entry_date)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(ticker, status, shares, entry_price, stop_loss, entry_date);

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
    entry_date?: string | null;
  }
): Stock | null {
  const db = getDb();
  const existing = getStockById(id);
  if (!existing) return null;

  const nextStatus = patch.status ?? existing.status;
  const nextShares = patch.shares !== undefined ? patch.shares : existing.shares;
  const nextEntry = patch.entry_price !== undefined ? patch.entry_price : existing.entry_price;
  const nextStop = patch.stop_loss !== undefined ? patch.stop_loss : existing.stop_loss;
  const nextEntryDate =
    patch.entry_date !== undefined
      ? normalizeOptionalEntryDate(patch.entry_date)
      : existing.entry_date;

  db.prepare(
    `UPDATE stocks
     SET status = ?, shares = ?, entry_price = ?, stop_loss = ?, entry_date = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`
  ).run(nextStatus, nextShares, nextEntry, nextStop, nextEntryDate, id);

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

const LOG_SELECT_WITH_CHAT = `
  SELECT
    l.*,
    (SELECT COUNT(*) FROM log_chat_messages m WHERE m.log_id = l.id) AS chat_message_count,
    (
      SELECT SUM(m.estimated_cost_usd)
      FROM log_chat_messages m
      WHERE m.log_id = l.id AND m.estimated_cost_usd IS NOT NULL
    ) AS chat_cost_usd
  FROM log_entries l
`;

export function getLogsForStock(stockId: number, limit?: number): LogEntry[] {
  const db = getDb();
  const baseSql = `
    ${LOG_SELECT_WITH_CHAT}
    WHERE l.stock_id = ?
    ORDER BY l.created_at DESC, l.id DESC
  `;
  const rows = (
    typeof limit === "number"
      ? db.prepare(`${baseSql} LIMIT ?`).all(stockId, limit)
      : db.prepare(baseSql).all(stockId)
  ) as RawLogRow[];

  return rows.map(hydrateLogRow);
}

export function getPreviousLogsBefore(
  stockId: number,
  beforeLogId: number,
  limit = 3
): LogEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `
      ${LOG_SELECT_WITH_CHAT}
      WHERE l.stock_id = ? AND l.id < ?
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ?
    `
    )
    .all(stockId, beforeLogId, limit) as RawLogRow[];

  return rows.map(hydrateLogRow);
}

export function getLogById(id: number): LogEntry | null {
  const db = getDb();
  const row = db
    .prepare(`${LOG_SELECT_WITH_CHAT} WHERE l.id = ?`)
    .get(id) as RawLogRow | undefined;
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

interface RawChatMessageRow {
  id: number;
  log_id: number;
  role: ChatRole;
  content: string;
  kana_mood: KanaMood | null;
  model_used: string | null;
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  thoughts_tokens: number | null;
  estimated_cost_usd: number | null;
  created_at: string;
}

function hydrateChatMessageRow(row: RawChatMessageRow): LogChatMessage {
  return {
    ...row,
    kana_mood: row.kana_mood ?? null,
    model_used: row.model_used ?? null,
    input_tokens: row.input_tokens ?? null,
    cached_input_tokens: row.cached_input_tokens ?? null,
    output_tokens: row.output_tokens ?? null,
    thoughts_tokens: row.thoughts_tokens ?? null,
    estimated_cost_usd: row.estimated_cost_usd ?? null,
  };
}

export function getChatMessagesForLog(logId: number): LogChatMessage[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT *
       FROM log_chat_messages
       WHERE log_id = ?
       ORDER BY created_at ASC, id ASC`
    )
    .all(logId) as RawChatMessageRow[];

  return rows.map(hydrateChatMessageRow);
}

export function getChatMetaForLog(logId: number): LogChatMeta {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS chat_message_count,
         SUM(CASE WHEN estimated_cost_usd IS NOT NULL THEN estimated_cost_usd ELSE 0 END) AS chat_cost_sum,
         COUNT(estimated_cost_usd) AS tracked_cost_count
       FROM log_chat_messages
       WHERE log_id = ?`
    )
    .get(logId) as {
    chat_message_count: number;
    chat_cost_sum: number | null;
    tracked_cost_count: number;
  };

  return {
    chat_message_count: Number(row?.chat_message_count ?? 0),
    chat_cost_usd:
      row && row.tracked_cost_count > 0 && row.chat_cost_sum !== null
        ? Number(Number(row.chat_cost_sum).toFixed(6))
        : null,
  };
}

export function createLogChatTurn(input: {
  log_id: number;
  user_content: string;
  assistant_content: string;
  kana_mood: KanaMood;
  model_used: string;
  input_tokens?: number | null;
  cached_input_tokens?: number | null;
  output_tokens?: number | null;
  thoughts_tokens?: number | null;
  estimated_cost_usd?: number | null;
}): {
  userMessage: LogChatMessage;
  assistantMessage: LogChatMessage;
  meta: LogChatMeta;
} {
  const db = getDb();

  const insertTurn = db.transaction(() => {
    const userRes = db
      .prepare(
        `INSERT INTO log_chat_messages (log_id, role, content)
         VALUES (?, 'user', ?)`
      )
      .run(input.log_id, input.user_content);

    const assistantRes = db
      .prepare(
        `INSERT INTO log_chat_messages
          (log_id, role, content, kana_mood, model_used, input_tokens, cached_input_tokens, output_tokens, thoughts_tokens, estimated_cost_usd)
         VALUES (?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.log_id,
        input.assistant_content,
        input.kana_mood,
        input.model_used,
        input.input_tokens ?? null,
        input.cached_input_tokens ?? null,
        input.output_tokens ?? null,
        input.thoughts_tokens ?? null,
        input.estimated_cost_usd ?? null
      );

    return {
      userId: Number(userRes.lastInsertRowid),
      assistantId: Number(assistantRes.lastInsertRowid),
    };
  });

  const { userId, assistantId } = insertTurn();
  const userRow = db
    .prepare("SELECT * FROM log_chat_messages WHERE id = ?")
    .get(userId) as RawChatMessageRow | undefined;
  const assistantRow = db
    .prepare("SELECT * FROM log_chat_messages WHERE id = ?")
    .get(assistantId) as RawChatMessageRow | undefined;

  if (!userRow || !assistantRow) {
    throw new Error("Failed to read created chat messages.");
  }

  return {
    userMessage: hydrateChatMessageRow(userRow),
    assistantMessage: hydrateChatMessageRow(assistantRow),
    meta: getChatMetaForLog(input.log_id),
  };
}

export function clearChatMessagesForLog(logId: number): number {
  const db = getDb();
  const result = db.prepare("DELETE FROM log_chat_messages WHERE log_id = ?").run(logId);
  return result.changes;
}
