import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import {
  closeDb,
  getDataDir,
  getDb,
  getDbPath,
  getLogosDir,
  getScreenshotsDir,
} from "./db";
import { sanitizeAndValidateSvg } from "./tradingview-logos";
import type {
  BackupCounts,
  BackupInspectResult,
  BackupManifest,
  BackupRestoreResult,
  BackupSummary,
} from "./types";
import { createZipBuffer, readZipBuffer } from "./zip";

export const MAX_BACKUP_UPLOAD_BYTES = 250 * 1024 * 1024; // 250 MB

const SQLITE_HEADER_MAGIC = Buffer.from("SQLite format 3\0", "utf8");
const SAFE_ASSET_FILENAME_REGEX = /^[A-Za-z0-9._-]+$/;
const ALLOWED_SCREENSHOT_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupValidationError";
  }
}

export class BackupBusyError extends Error {
  constructor(message = "Another backup or restore operation is already in progress.") {
    super(message);
    this.name = "BackupBusyError";
  }
}

let backupLock = false;

interface AssetFileInfo {
  name: string;
  fullPath: string;
  size: number;
}

function scanAssetFiles(
  dir: string,
  allowedExts: Set<string>
): { files: AssetFileInfo[]; totalBytes: number } {
  if (!fs.existsSync(dir)) {
    return { files: [], totalBytes: 0 };
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: AssetFileInfo[] = [];
  let totalBytes = 0;

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith(".")) continue;
    if (!SAFE_ASSET_FILENAME_REGEX.test(entry.name)) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (!allowedExts.has(ext)) continue;

    const fullPath = path.join(dir, entry.name);
    const stat = fs.statSync(fullPath);
    files.push({ name: entry.name, fullPath, size: stat.size });
    totalBytes += stat.size;
  }

  files.sort((a, b) => a.name.localeCompare(b.name));
  return { files, totalBytes };
}

function getFileSizeIfExists(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  } catch {
    return 0;
  }
}

function queryTableCount(db: Database.Database, tableName: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM ${tableName}`)
    .get() as { count: number } | undefined;
  return Number(row?.count ?? 0);
}

/**
 * Returns live database row counts and asset sizes for the Backup & Restore modal.
 */
export function getBackupSummary(): BackupSummary {
  const db = getDb();
  const stocks = queryTableCount(db, "stocks");
  const logs = queryTableCount(db, "log_entries");
  const chatMessages = queryTableCount(db, "log_chat_messages");

  const screenshots = scanAssetFiles(getScreenshotsDir(), ALLOWED_SCREENSHOT_EXTS);
  const logos = scanAssetFiles(getLogosDir(), new Set([".svg"]));

  const dbPath = getDbPath();
  const dbBytes =
    getFileSizeIfExists(dbPath) + getFileSizeIfExists(`${dbPath}-wal`);

  const counts: BackupCounts = {
    stocks,
    logs,
    chatMessages,
    screenshots: screenshots.files.length,
    logos: logos.files.length,
  };

  return {
    counts,
    dbBytes,
    screenshotsBytes: screenshots.totalBytes,
    logosBytes: logos.totalBytes,
    totalBytes: dbBytes + screenshots.totalBytes + logos.totalBytes,
  };
}

function formatBackupFilename(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const h = pad(date.getUTCHours());
  const min = pad(date.getUTCMinutes());
  const s = pad(date.getUTCSeconds());
  return `kana-backup-${y}-${m}-${d}-${h}${min}${s}.zip`;
}

/**
 * Creates a WAL-safe full backup archive (.zip) containing journal.db, screenshots, logos, and manifest.json.
 */
export async function createBackupArchive(): Promise<{
  buffer: Buffer;
  filename: string;
  manifest: BackupManifest;
}> {
  if (backupLock) {
    throw new BackupBusyError();
  }
  backupLock = true;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kana-backup-"));
  try {
    const db = getDb();
    const tempDbPath = path.join(tempDir, "journal.db");

    // Use SQLite's online backup API so all uncheckpointed WAL frames are included cleanly.
    await db.backup(tempDbPath);

    const dbBuffer = fs.readFileSync(tempDbPath);
    const screenshots = scanAssetFiles(getScreenshotsDir(), ALLOWED_SCREENSHOT_EXTS);
    const logos = scanAssetFiles(getLogosDir(), new Set([".svg"]));

    const now = new Date();
    const counts: BackupCounts = {
      stocks: queryTableCount(db, "stocks"),
      logs: queryTableCount(db, "log_entries"),
      chatMessages: queryTableCount(db, "log_chat_messages"),
      screenshots: screenshots.files.length,
      logos: logos.files.length,
    };

    const manifest: BackupManifest = {
      format: "kana-quant-backup",
      version: 1,
      createdAt: now.toISOString(),
      counts,
    };

    const entries = [
      {
        name: "manifest.json",
        data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8"),
        compress: true,
        mtime: now,
      },
      {
        name: "journal.db",
        data: dbBuffer,
        compress: true,
        mtime: now,
      },
      ...screenshots.files.map((file) => ({
        name: `screenshots/${file.name}`,
        data: fs.readFileSync(file.fullPath),
        compress: false,
        mtime: now,
      })),
      ...logos.files.map((file) => ({
        name: `logos/${file.name}`,
        data: fs.readFileSync(file.fullPath),
        compress: true,
        mtime: now,
      })),
    ];

    const buffer = createZipBuffer(entries);
    return {
      buffer,
      filename: formatBackupFilename(now),
      manifest,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
    backupLock = false;
  }
}

interface ParsedBackupArchive {
  dbBuffer: Buffer;
  screenshots: Map<string, Buffer>;
  logos: Map<string, Buffer>;
  createdAt: string | null;
  hasManifest: boolean;
  counts: BackupCounts;
  tickers: string[];
  totalTickers: number;
  missingScreenshots: number;
}

function isIgnoredMacOsJunk(normalizedPath: string): boolean {
  if (!normalizedPath) return true;
  if (normalizedPath === "__MACOSX" || normalizedPath.startsWith("__MACOSX/")) {
    return true;
  }
  const base = path.posix.basename(normalizedPath);
  return base === ".DS_Store" || base.startsWith("._");
}

function stripSingleTopLevelFolderIfNeeded(
  entries: Array<{ path: string; data: Buffer }>
): Array<{ path: string; data: Buffer }> {
  if (entries.some((item) => item.path === "journal.db")) {
    return entries;
  }

  const firstSlashIndices = entries.map((item) => item.path.indexOf("/"));
  if (firstSlashIndices.some((idx) => idx <= 0)) {
    return entries;
  }

  const prefixes = new Set(entries.map((item) => item.path.slice(0, item.path.indexOf("/"))));
  if (prefixes.size !== 1) {
    return entries;
  }

  const prefix = `${Array.from(prefixes)[0]}/`;
  const stripped = entries.map((item) => ({
    path: item.path.slice(prefix.length),
    data: item.data,
  }));

  return stripped.some((item) => item.path === "journal.db") ? stripped : entries;
}

function parseAndValidateBackupZip(
  zipBuffer: Buffer,
  fileName: string,
  tempDir: string
): ParsedBackupArchive {
  if (!zipBuffer || zipBuffer.length === 0) {
    throw new BackupValidationError("Uploaded backup file is empty.");
  }
  if (zipBuffer.length > MAX_BACKUP_UPLOAD_BYTES) {
    throw new BackupValidationError("Backup archive exceeds the 250 MB upload limit.");
  }

  if (
    zipBuffer.length >= SQLITE_HEADER_MAGIC.length &&
    zipBuffer.subarray(0, SQLITE_HEADER_MAGIC.length).equals(SQLITE_HEADER_MAGIC)
  ) {
    throw new BackupValidationError(
      "Please upload a Kana .zip backup archive (downloaded from Backup & Restore), not a raw SQLite file."
    );
  }

  let rawEntries;
  try {
    rawEntries = readZipBuffer(zipBuffer, {
      maxEntries: 10_000,
      maxEntryBytes: MAX_BACKUP_UPLOAD_BYTES,
      maxTotalBytes: 500 * 1024 * 1024,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid ZIP archive.";
    throw new BackupValidationError(
      `Could not read "${fileName || "uploaded file"}" as a valid ZIP archive: ${message}`
    );
  }

  const cleanedEntries: Array<{ path: string; data: Buffer }> = [];
  for (const entry of rawEntries) {
    const normalized = entry.name.replace(/\\/g, "/").replace(/^\.\//, "");
    if (normalized.includes("\0")) {
      throw new BackupValidationError("Archive contains an invalid file path.");
    }
    if (normalized.startsWith("/")) {
      throw new BackupValidationError(`Archive contains an unsafe absolute path: ${normalized}`);
    }
    const segments = normalized.split("/");
    if (segments.some((seg) => seg === "..")) {
      throw new BackupValidationError(`Archive contains an unsafe path traversal entry: ${normalized}`);
    }
    if (isIgnoredMacOsJunk(normalized)) {
      continue;
    }
    cleanedEntries.push({ path: normalized, data: entry.data });
  }

  const normalizedEntries = stripSingleTopLevelFolderIfNeeded(cleanedEntries);

  let dbBuffer: Buffer | null = null;
  let manifestBuffer: Buffer | null = null;
  const screenshots = new Map<string, Buffer>();
  const logos = new Map<string, Buffer>();
  const seenPaths = new Set<string>();

  for (const entry of normalizedEntries) {
    if (seenPaths.has(entry.path)) {
      throw new BackupValidationError(`Duplicate archive entry: ${entry.path}`);
    }
    seenPaths.add(entry.path);

    if (entry.path === "journal.db") {
      dbBuffer = entry.data;
      continue;
    }

    if (entry.path === "manifest.json") {
      manifestBuffer = entry.data;
      continue;
    }

    if (entry.path.startsWith("screenshots/")) {
      const filename = entry.path.slice("screenshots/".length);
      const ext = path.extname(filename).toLowerCase();
      if (
        !filename ||
        filename.includes("/") ||
        !SAFE_ASSET_FILENAME_REGEX.test(filename) ||
        !ALLOWED_SCREENSHOT_EXTS.has(ext)
      ) {
        throw new BackupValidationError(`Invalid screenshot entry in backup: ${entry.path}`);
      }
      screenshots.set(filename, entry.data);
      continue;
    }

    if (entry.path.startsWith("logos/")) {
      const filename = entry.path.slice("logos/".length);
      if (
        !filename ||
        filename.includes("/") ||
        !SAFE_ASSET_FILENAME_REGEX.test(filename) ||
        path.extname(filename).toLowerCase() !== ".svg"
      ) {
        throw new BackupValidationError(`Invalid logo entry in backup: ${entry.path}`);
      }
      if (!sanitizeAndValidateSvg(entry.data.toString("utf8"))) {
        throw new BackupValidationError(`Logo file failed SVG safety validation: ${entry.path}`);
      }
      logos.set(filename, entry.data);
      continue;
    }

    throw new BackupValidationError(`Unexpected file in backup archive: ${entry.path}`);
  }

  if (!dbBuffer) {
    throw new BackupValidationError(
      "Backup archive is missing journal.db. Please upload a valid Kana backup .zip."
    );
  }

  if (
    dbBuffer.length < SQLITE_HEADER_MAGIC.length ||
    !dbBuffer.subarray(0, SQLITE_HEADER_MAGIC.length).equals(SQLITE_HEADER_MAGIC)
  ) {
    throw new BackupValidationError("journal.db inside the backup is not a valid SQLite database.");
  }

  let createdAt: string | null = null;
  let hasManifest = false;
  if (manifestBuffer) {
    try {
      const parsed = JSON.parse(manifestBuffer.toString("utf8")) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Manifest is not an object.");
      }
      if ("format" in parsed && parsed.format !== "kana-quant-backup") {
        throw new Error("Unrecognized backup manifest format.");
      }
      hasManifest = true;
      if (typeof parsed.createdAt === "string" && parsed.createdAt.trim()) {
        createdAt = parsed.createdAt.trim();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid JSON.";
      throw new BackupValidationError(`Invalid manifest.json in backup archive: ${message}`);
    }
  }

  const tempDbPath = path.join(tempDir, "inspect-journal.db");
  fs.writeFileSync(tempDbPath, dbBuffer);

  let inspectedDb: Database.Database | null = null;
  try {
    inspectedDb = new Database(tempDbPath, { readonly: true });

    const integrityRows = inspectedDb
      .prepare("PRAGMA quick_check")
      .all() as Array<{ quick_check?: string }>;
    if (
      integrityRows.length !== 1 ||
      integrityRows[0]?.quick_check !== "ok"
    ) {
      throw new BackupValidationError("SQLite integrity check failed on journal.db.");
    }

    const tables = new Set(
      (
        inspectedDb
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as Array<{ name: string }>
      ).map((row) => row.name)
    );

    if (!tables.has("stocks") || !tables.has("log_entries")) {
      throw new BackupValidationError(
        "journal.db is missing required Kana tables (stocks, log_entries)."
      );
    }

    const stockCols = new Set(
      (
        inspectedDb
          .prepare("PRAGMA table_info(stocks)")
          .all() as Array<{ name: string }>
      ).map((col) => col.name)
    );
    for (const requiredCol of ["id", "ticker", "status"]) {
      if (!stockCols.has(requiredCol)) {
        throw new BackupValidationError(
          `journal.db stocks table is missing required column "${requiredCol}".`
        );
      }
    }

    const logCols = new Set(
      (
        inspectedDb
          .prepare("PRAGMA table_info(log_entries)")
          .all() as Array<{ name: string }>
      ).map((col) => col.name)
    );
    for (const requiredCol of [
      "id",
      "stock_id",
      "screenshot_path",
      "user_note",
      "model_used",
      "ai_response_json",
    ]) {
      if (!logCols.has(requiredCol)) {
        throw new BackupValidationError(
          `journal.db log_entries table is missing required column "${requiredCol}".`
        );
      }
    }

    const stocksCount = queryTableCount(inspectedDb, "stocks");
    const logsCount = queryTableCount(inspectedDb, "log_entries");
    const chatMessagesCount = tables.has("log_chat_messages")
      ? queryTableCount(inspectedDb, "log_chat_messages")
      : 0;

    const tickerOrder = stockCols.has("updated_at")
      ? "ORDER BY updated_at DESC, id DESC"
      : "ORDER BY id DESC";
    const tickers = (
      inspectedDb
        .prepare(`SELECT ticker FROM stocks ${tickerOrder} LIMIT 12`)
        .all() as Array<{ ticker: string }>
    ).map((row) => row.ticker);

    const distinctScreenshots = inspectedDb
      .prepare("SELECT DISTINCT screenshot_path FROM log_entries")
      .all() as Array<{ screenshot_path: string }>;

    let missingScreenshots = 0;
    for (const row of distinctScreenshots) {
      const safeName = path.basename(row.screenshot_path);
      if (!safeName || !screenshots.has(safeName)) {
        missingScreenshots += 1;
      }
    }

    return {
      dbBuffer,
      screenshots,
      logos,
      createdAt,
      hasManifest,
      counts: {
        stocks: stocksCount,
        logs: logsCount,
        chatMessages: chatMessagesCount,
        screenshots: screenshots.size,
        logos: logos.size,
      },
      tickers,
      totalTickers: stocksCount,
      missingScreenshots,
    };
  } catch (err) {
    if (err instanceof BackupValidationError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Failed to inspect journal.db.";
    throw new BackupValidationError(`Invalid SQLite database in backup: ${message}`);
  } finally {
    if (inspectedDb) {
      try {
        inspectedDb.close();
      } catch {
        // Ignore close errors on readonly inspect handle
      }
    }
  }
}

/**
 * Validates an uploaded backup archive and returns a preview without altering live data.
 */
export function inspectBackupArchive(
  zipBuffer: Buffer,
  fileName: string
): BackupInspectResult {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kana-inspect-"));
  try {
    const parsed = parseAndValidateBackupZip(zipBuffer, fileName, tempDir);
    return {
      valid: true,
      fileName: fileName || "backup.zip",
      fileBytes: zipBuffer.length,
      createdAt: parsed.createdAt,
      counts: parsed.counts,
      tickers: parsed.tickers,
      totalTickers: parsed.totalTickers,
      missingScreenshots: parsed.missingScreenshots,
      hasManifest: parsed.hasManifest,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function moveIfExists(src: string, dest: string): boolean {
  if (!fs.existsSync(src)) return false;
  fs.renameSync(src, dest);
  return true;
}

/**
 * Validates and atomically restores journal.db, screenshots, and cached logos from a .zip archive.
 */
export async function restoreBackupArchive(
  zipBuffer: Buffer,
  fileName: string
): Promise<BackupRestoreResult> {
  if (backupLock) {
    throw new BackupBusyError();
  }
  backupLock = true;

  const inspectTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kana-restore-check-"));
  let stageDir: string | null = null;
  let rollbackDir: string | null = null;

  try {
    const parsed = parseAndValidateBackupZip(zipBuffer, fileName, inspectTempDir);

    const dataDir = getDataDir();
    fs.mkdirSync(dataDir, { recursive: true });

    const opId = crypto.randomUUID().slice(0, 8);
    stageDir = path.join(dataDir, `.restore-stage-${opId}`);
    rollbackDir = path.join(dataDir, `.restore-prev-${opId}`);

    const stageDbPath = path.join(stageDir, "journal.db");
    const stageScreenshotsDir = path.join(stageDir, "screenshots");
    const stageLogosDir = path.join(stageDir, "logos");

    fs.mkdirSync(stageScreenshotsDir, { recursive: true });
    fs.mkdirSync(stageLogosDir, { recursive: true });
    fs.mkdirSync(rollbackDir, { recursive: true });

    fs.writeFileSync(stageDbPath, parsed.dbBuffer);
    for (const [name, buf] of parsed.screenshots.entries()) {
      fs.writeFileSync(path.join(stageScreenshotsDir, name), buf);
    }
    for (const [name, buf] of parsed.logos.entries()) {
      fs.writeFileSync(path.join(stageLogosDir, name), buf);
    }

    const liveDbPath = getDbPath();
    const liveWalPath = `${liveDbPath}-wal`;
    const liveShmPath = `${liveDbPath}-shm`;
    const liveScreenshotsDir = path.join(dataDir, "screenshots");
    const liveLogosDir = path.join(dataDir, "logos");

    const rollbackDbPath = path.join(rollbackDir, "journal.db");
    const rollbackWalPath = path.join(rollbackDir, "journal.db-wal");
    const rollbackShmPath = path.join(rollbackDir, "journal.db-shm");
    const rollbackScreenshotsDir = path.join(rollbackDir, "screenshots");
    const rollbackLogosDir = path.join(rollbackDir, "logos");

    closeDb();

    let movedDb = false;
    let movedWal = false;
    let movedShm = false;
    let movedScreenshots = false;
    let movedLogos = false;

    try {
      movedDb = moveIfExists(liveDbPath, rollbackDbPath);
      movedWal = moveIfExists(liveWalPath, rollbackWalPath);
      movedShm = moveIfExists(liveShmPath, rollbackShmPath);
      movedScreenshots = moveIfExists(liveScreenshotsDir, rollbackScreenshotsDir);
      movedLogos = moveIfExists(liveLogosDir, rollbackLogosDir);

      fs.renameSync(stageDbPath, liveDbPath);
      fs.renameSync(stageScreenshotsDir, liveScreenshotsDir);
      fs.renameSync(stageLogosDir, liveLogosDir);

      // Reopen DB so WAL mode, foreign keys, and schema migrations run against the restored DB.
      const reopened = getDb();
      reopened.prepare("SELECT COUNT(*) AS count FROM stocks").get();
    } catch (swapError) {
      closeDb();

      fs.rmSync(liveDbPath, { force: true });
      fs.rmSync(liveWalPath, { force: true });
      fs.rmSync(liveShmPath, { force: true });
      fs.rmSync(liveScreenshotsDir, { recursive: true, force: true });
      fs.rmSync(liveLogosDir, { recursive: true, force: true });

      if (movedDb) moveIfExists(rollbackDbPath, liveDbPath);
      if (movedWal) moveIfExists(rollbackWalPath, liveWalPath);
      if (movedShm) moveIfExists(rollbackShmPath, liveShmPath);
      if (movedScreenshots) moveIfExists(rollbackScreenshotsDir, liveScreenshotsDir);
      if (movedLogos) moveIfExists(rollbackLogosDir, liveLogosDir);

      try {
        getDb();
      } catch {
        // Best-effort reopen of rolled back database
      }

      throw swapError;
    }

    return {
      restored: true,
      summary: getBackupSummary(),
      missingScreenshots: parsed.missingScreenshots,
    };
  } finally {
    fs.rmSync(inspectTempDir, { recursive: true, force: true });
    if (stageDir) {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
    if (rollbackDir) {
      fs.rmSync(rollbackDir, { recursive: true, force: true });
    }
    backupLock = false;
  }
}
