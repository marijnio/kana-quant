export const STOCK_STATUSES = ["Watching", "Long", "Short", "Closed"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const OUTCOME_TAGS = ["Win", "Loss", "Breakeven", "Passed"] as const;
export type OutcomeTag = (typeof OUTCOME_TAGS)[number];

export const KANA_MODELS = ["gemini-4-hydrogen", "gemini-4-neon"] as const;
export type KanaModel = (typeof KANA_MODELS)[number];

export const KANA_MOODS = [
  "Sharp & Ready",
  "Taking Notes",
  "Skeptical",
  "Wide-Eyed Warning",
] as const;
export type KanaMood = (typeof KANA_MOODS)[number];

export const MARKET_STAGES = [
  "Stage 1 - Accumulation",
  "Stage 2 - Markup",
  "Stage 3 - Distribution",
  "Stage 4 - Decline",
  "Bracketed / Balance",
] as const;
export type MarketStage = (typeof MARKET_STAGES)[number];

export const TRADE_LOCATION_GRADES = [
  "A - Optimal Value / Breakout",
  "B - Acceptable",
  "C - Extended / Poor Location",
  "Avoid - Counter-trend or Chop",
] as const;
export type TradeLocationGrade = (typeof TRADE_LOCATION_GRADES)[number];

export const TIMING_VERDICTS = [
  "Actionable Now",
  "Wait for Pullback to Value",
  "Wait for Breakout Confirmation",
  "Hold / Trail Stop",
  "Reduce / Invalidation Risk",
  "Pass",
] as const;
export type TimingVerdict = (typeof TIMING_VERDICTS)[number];

export interface KeyLevels {
  resistance: string;
  support_or_value: string;
  hard_invalidation: string;
}

export interface KanaAnalysis {
  kana_mood: KanaMood;
  market_stage: MarketStage;
  trend_and_avwap_read: string;
  volume_and_vsa_read: string;
  continuity_update: string;
  trade_location_grade: TradeLocationGrade;
  timing_verdict: TimingVerdict;
  key_levels: KeyLevels;
  if_then_plan: string;
  study_note: string;
  coach_warning: string;
}

export interface Stock {
  id: number;
  ticker: string;
  status: StockStatus;
  shares: number | null;
  entry_price: number | null;
  stop_loss: number | null;
  entry_date: string | null;
  logo_id: string | null;
  company_name: string | null;
  logo_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockWithMeta extends Stock {
  log_count: number;
  latest_log_at: string | null;
  latest_grade: TradeLocationGrade | null;
  latest_mood: KanaMood | null;
  latest_verdict: TimingVerdict | null;
}

export interface KanaUsageMetrics {
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  thoughts_tokens: number | null;
  estimated_cost_usd: number | null;
}

export type ChatRole = "user" | "assistant";

export interface LogChatMessage {
  id: number;
  log_id: number;
  role: ChatRole;
  content: string;
  kana_mood: KanaMood | null;
  model_used: KanaModel | string | null;
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  thoughts_tokens: number | null;
  estimated_cost_usd: number | null;
  created_at: string;
}

export interface LogChatMeta {
  chat_message_count: number;
  chat_cost_usd: number | null;
}

export interface LogEntry {
  id: number;
  stock_id: number;
  screenshot_path: string;
  position_snapshot: string | null;
  user_note: string;
  model_used: KanaModel | string;
  ai_response_json: string;
  ai_analysis: KanaAnalysis | null;
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  thoughts_tokens: number | null;
  estimated_cost_usd: number | null;
  chat_message_count: number;
  chat_cost_usd: number | null;
  outcome_tag: OutcomeTag | null;
  r_multiple: number | null;
  post_analysis_note: string | null;
  created_at: string;
}

export interface BookOutlineHeading {
  line: string;
  heading: string;
}

export interface BookCatalogItem {
  index: number;
  file: string;
  title: string;
  author: string;
  format: string;
  words: string;
  lines: string;
  targetChapters: string;
  outlines: BookOutlineHeading[];
}

export interface BookLibraryInfo {
  available: boolean;
  directory: string | null;
  books: BookCatalogItem[];
}

export interface BackupCounts {
  stocks: number;
  logs: number;
  chatMessages: number;
  screenshots: number;
  logos: number;
}

export interface BackupSummary {
  counts: BackupCounts;
  dbBytes: number;
  screenshotsBytes: number;
  logosBytes: number;
  totalBytes: number;
}

export interface BackupManifest {
  format: "kana-quant-backup";
  version: 1;
  createdAt: string;
  counts: BackupCounts;
}

export interface BackupInspectResult {
  valid: true;
  fileName: string;
  fileBytes: number;
  createdAt: string | null;
  counts: BackupCounts;
  tickers: string[];
  totalTickers: number;
  missingScreenshots: number;
  hasManifest: boolean;
}

export interface BackupRestoreResult {
  restored: true;
  summary: BackupSummary;
  missingScreenshots: number;
}
