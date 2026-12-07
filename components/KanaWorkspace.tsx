"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, ClipboardPaste, Database, Menu, TrendingUp } from "lucide-react";
import { formatUsdCost } from "@/lib/pricing";
import type {
  BookLibraryInfo,
  LogChatMeta,
  LogEntry,
  OutcomeTag,
  Stock,
  StockStatus,
  StockWithMeta,
} from "@/lib/types";
import { BackupRestoreModal } from "./BackupRestoreModal";
import { BookLibraryModal } from "./BookLibraryModal";
import { ImageLightbox } from "./ImageLightbox";
import { KanaPortrait } from "./KanaAvatar";
import { LogCard } from "./LogCard";
import { NewLogComposer } from "./NewLogComposer";
import { StockHeader } from "./StockHeader";
import { StockSidebar, type StatusFilter } from "./StockSidebar";
import { TickerLogo } from "./TickerLogo";

export function KanaWorkspace() {
  const [stocks, setStocks] = useState<StockWithMeta[]>([]);
  const [loadingStocks, setLoadingStocks] = useState(true);
  const [selectedStockId, setSelectedStockId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [bookLibrary, setBookLibrary] = useState<BookLibraryInfo | null>(null);
  const [booksModalOpen, setBooksModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [restoreRevision, setRestoreRevision] = useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(
    null
  );

  const fetchStocks = useCallback(async () => {
    try {
      const res = await fetch("/api/stocks", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { stocks: StockWithMeta[] };
      setStocks(data.stocks);
      setSelectedStockId((current) => {
        if (current && data.stocks.some((s) => s.id === current)) {
          return current;
        }
        return data.stocks[0]?.id ?? null;
      });
    } finally {
      setLoadingStocks(false);
    }
  }, []);

  const fetchLogs = useCallback(async (stockId: number) => {
    setLoadingLogs(true);
    try {
      const res = await fetch(`/api/stocks/${stockId}/logs`, { cache: "no-store" });
      if (!res.ok) {
        setLogs([]);
        return;
      }
      const data = (await res.json()) as { logs: LogEntry[] };
      setLogs(data.logs);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void fetchStocks();
    void (async () => {
      try {
        const res = await fetch("/api/books", { cache: "no-store" });
        if (res.ok) {
          setBookLibrary((await res.json()) as BookLibraryInfo);
        }
      } catch {
        // Ignore book metadata fetch failure
      }
    })();
  }, [fetchStocks]);

  useEffect(() => {
    if (selectedStockId !== null) {
      void fetchLogs(selectedStockId);
    } else {
      setLogs([]);
    }
  }, [selectedStockId, restoreRevision, fetchLogs]);

  const handleBackupRestored = useCallback(async () => {
    setLightbox(null);
    setStatusFilter("All");
    setSelectedStockId(null);
    setRestoreRevision((rev) => rev + 1);
    await fetchStocks();
  }, [fetchStocks]);

  const selectedStock = stocks.find((s) => s.id === selectedStockId) ?? null;
  const trackedCostTotal = logs.reduce(
    (sum, entry) =>
      sum + (entry.estimated_cost_usd ?? 0) + (entry.chat_cost_usd ?? 0),
    0
  );
  const hasTrackedCost = logs.some(
    (entry) => entry.estimated_cost_usd !== null || entry.chat_cost_usd !== null
  );

  async function handleAddStock(ticker: string) {
    const res = await fetch("/api/stocks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker, status: "Watching" }),
    });
    const data = (await res.json()) as { stock?: Stock; error?: string };
    if (!res.ok || !data.stock) {
      throw new Error(data.error ?? "Failed to add ticker.");
    }
    await fetchStocks();
    setSelectedStockId(data.stock.id);
    setStatusFilter("All");
  }

  async function handleUpdateStock(
    id: number,
    patch: {
      status: StockStatus;
      shares: number | null;
      entry_price: number | null;
      stop_loss: number | null;
      entry_date: string | null;
    }
  ) {
    const res = await fetch(`/api/stocks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { stock?: Stock; error?: string };
    if (!res.ok || !data.stock) {
      throw new Error(data.error ?? "Failed to update position.");
    }
    await fetchStocks();
  }

  async function handleDeleteStock(id: number) {
    const res = await fetch(`/api/stocks/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedStockId((prev) => (prev === id ? null : prev));
      await fetchStocks();
    }
  }

  const handleOpenLightbox = useCallback((src: string, caption: string) => {
    setLightbox({ src, caption });
  }, []);

  function handleLogCreated(newLog: LogEntry) {
    setLogs((prev) => [newLog, ...prev]);
    void fetchStocks();
  }

  async function handleUpdateOutcome(
    logId: number,
    patch: {
      outcome_tag: OutcomeTag | null;
      r_multiple: number | null;
      post_analysis_note: string | null;
    }
  ) {
    const res = await fetch(`/api/logs/${logId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { log?: LogEntry; error?: string };
    if (!res.ok || !data.log) {
      throw new Error(data.error ?? "Failed to update outcome.");
    }
    setLogs((prev) => prev.map((item) => (item.id === logId ? data.log! : item)));
  }

  async function handleDeleteLog(logId: number) {
    const res = await fetch(`/api/logs/${logId}`, { method: "DELETE" });
    if (res.ok) {
      setLogs((prev) => prev.filter((item) => item.id !== logId));
      void fetchStocks();
    }
  }

  function handleChatMetaChange(logId: number, meta: LogChatMeta) {
    setLogs((prev) =>
      prev.map((item) =>
        item.id === logId
          ? {
              ...item,
              chat_message_count: meta.chat_message_count,
              chat_cost_usd: meta.chat_cost_usd,
            }
          : item
      )
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-gradient-to-b from-[#EAF5FD] via-[#F4F8FC] to-[#F7FAF5] text-[#1E2638]">
      <StockSidebar
        stocks={stocks}
        selectedStockId={selectedStockId}
        statusFilter={statusFilter}
        bookCount={bookLibrary?.books.length ?? 0}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectStock={setSelectedStockId}
        onChangeFilter={setStatusFilter}
        onAddStock={handleAddStock}
        onOpenBooks={() => setBooksModalOpen(true)}
        onOpenBackup={() => setBackupModalOpen(true)}
        onInspectKana={handleOpenLightbox}
      />

      {/* Main Workspace */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile top bar */}
        <div className="flex items-center justify-between border-t-3 border-t-[#DC3B3B] border-b border-[#D5E1EE] bg-white/95 px-4 py-2.5 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-medium text-[#1E2638]"
          >
            <Menu className="h-4 w-4" />
            {selectedStock && (
              <TickerLogo
                ticker={selectedStock.ticker}
                companyName={selectedStock.company_name}
                size="xs"
              />
            )}
            <span>{selectedStock ? selectedStock.ticker : "Watchlist"}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBackupModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1.5 text-xs text-[#1E2638]"
              title="Backup & Restore database"
            >
              <Database className="h-3.5 w-3.5 text-[#1E88C7]" />
              <span>Backup</span>
            </button>
            <button
              type="button"
              onClick={() => setBooksModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1.5 text-xs text-[#1E2638]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#1E88C7]" />
              <span>{bookLibrary?.books.length ?? 0} Books</span>
            </button>
          </div>
        </div>

        {loadingStocks ? (
          <div className="flex flex-1 items-center justify-center text-sm text-[#5A6A82]">
            Loading Kana desk...
          </div>
        ) : !selectedStock ? (
          /* Onboarding / Empty State */
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
            <div className="grid max-w-3xl gap-6 overflow-hidden rounded-2xl border border-[#D4E1EE] border-t-4 border-t-[#DC3B3B] bg-white p-6 shadow-lg shadow-sky-900/8 md:grid-cols-[230px_1fr] md:items-center">
              <div className="mx-auto w-48 overflow-hidden rounded-xl border border-[#B8DCF2] bg-gradient-to-b from-[#D7EFFD] to-[#EFF8FE] shadow-md md:w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/kana/kana-hero.png"
                  alt="Kana — Student Trading Execution Coach"
                  className="aspect-[3/4] w-full object-cover object-top"
                />
              </div>

              <div>
                <div>
                  <h2 className="text-lg font-bold text-[#1E2638]">
                    Welcome to Kana&apos;s Execution Desk
                  </h2>
                  <p className="mt-1 text-xs text-[#526078]">
                    Local-first chart journal &amp; study partner grounded in your{" "}
                    {bookLibrary?.books.length ?? 14}-book trading library.
                  </p>
                </div>

                <div className="mt-4 space-y-2.5 text-xs text-[#46536A]">
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#DCE7F2] bg-[#F8FBFE] p-3">
                    <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1E8E5A]" />
                    <p>
                      <strong className="text-[#1E2638]">1. Add a ticker</strong> in the
                      left watchlist (Watching, Long, Short, or Closed) and log your stop
                      and entry levels.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#DCE7F2] bg-[#F8FBFE] p-3">
                    <ClipboardPaste className="mt-0.5 h-4 w-4 shrink-0 text-[#1E88C7]" />
                    <p>
                      <strong className="text-[#1E2638]">2. Copy &amp; Cmd/Ctrl+V</strong>{" "}
                      a TradingView chart screenshot directly into Kana with your pre-trade
                      thesis.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#DCE7F2] bg-[#F8FBFE] p-3">
                    <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#634FB3]" />
                    <p>
                      <strong className="text-[#1E2638]">3. Track continuity</strong>{" "}
                      across your last 3 snapshots, enforce &ldquo;If X, then Y&rdquo; plans,
                      and tag R-multiples later.
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#526078]">Quick start:</span>
                  {["NVDA", "FLYW", "SPY"].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void handleAddStock(sample)}
                      className="font-mono-num rounded-md border border-[#9BD1F2] bg-[#E8F5FE] px-2.5 py-1 text-xs font-semibold text-[#135D8A] transition hover:bg-[#D6EEFC]"
                    >
                      + {sample}
                    </button>
                  ))}
                  <span className="text-[#CBD7E6]">·</span>
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CFDCEB] bg-[#F8FBFE] px-2.5 py-1 text-xs font-medium text-[#35455C] transition hover:border-[#9CC8E6] hover:bg-[#F1F8FE] hover:text-[#135D8A]"
                  >
                    <Database className="h-3.5 w-3.5 text-[#1E88C7]" />
                    <span>Restore from backup</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            key={`${selectedStock.id}-${restoreRevision}`}
            className="flex min-h-0 flex-1 flex-col"
          >
            <StockHeader
              stock={selectedStock}
              onUpdateStock={handleUpdateStock}
              onDeleteStock={handleDeleteStock}
            />

            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              <div className="mx-auto max-w-5xl space-y-5">
                <NewLogComposer
                  stockId={selectedStock.id}
                  ticker={selectedStock.ticker}
                  lightboxOpen={Boolean(lightbox)}
                  onLogCreated={handleLogCreated}
                  onOpenLightbox={handleOpenLightbox}
                />

                {/* Timeline Feed */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[#4A5A72]">
                      {selectedStock.ticker} Execution Timeline ({logs.length})
                    </h2>
                    <span className="text-[11px] text-[#6E7F99]">
                      Newest first · Last 3 entries passed as continuity context
                      {hasTrackedCost && (
                        <>
                          {" · "}
                          <span className="font-mono-num text-[#1D6B44]">
                            API spend: {formatUsdCost(trackedCostTotal)}
                          </span>
                        </>
                      )}
                    </span>
                  </div>

                  {loadingLogs ? (
                    <div className="rounded-xl border border-[#D5E1EE] bg-white/90 py-10 text-center text-xs text-[#5A6A82]">
                      Loading {selectedStock.ticker} logs...
                    </div>
                  ) : logs.length === 0 ? (
                    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-[#BDD0E4] bg-white/85 px-5 py-8 text-center sm:flex-row sm:justify-center sm:text-left">
                      <KanaPortrait
                        mood="Sharp & Ready"
                        size="lg"
                        caption={`Kana (Sharp & Ready) — Ready for ${selectedStock.ticker}`}
                        onInspect={handleOpenLightbox}
                      />
                      <div className="max-w-md">
                        <p className="text-sm font-semibold text-[#1E2638]">
                          No chart check-ins yet for {selectedStock.ticker}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#5D6E87]">
                          Copy a chart in TradingView Pro and press{" "}
                          <kbd className="font-mono-num rounded border border-[#CBD7E6] bg-[#F3F7FB] px-1.5 py-0.5 text-[10px] text-[#28354A] shadow-[0_1px_0_#CBD7E6]">
                            Cmd/Ctrl+V
                          </kbd>{" "}
                          to log your first snapshot. Kana will review your trade location,
                          volume, and key levels right here.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {logs.map((log) => (
                        <LogCard
                          key={log.id}
                          log={log}
                          ticker={selectedStock.ticker}
                          companyName={selectedStock.company_name}
                          onOpenLightbox={handleOpenLightbox}
                          onUpdateOutcome={handleUpdateOutcome}
                          onDeleteLog={handleDeleteLog}
                          onChatMetaChange={handleChatMetaChange}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </main>

      <ImageLightbox
        src={lightbox?.src ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />

      <BookLibraryModal
        open={booksModalOpen}
        library={bookLibrary}
        onClose={() => setBooksModalOpen(false)}
      />

      <BackupRestoreModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        onRestored={handleBackupRestored}
      />
    </div>
  );
}
