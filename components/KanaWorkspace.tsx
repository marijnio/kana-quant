"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, ClipboardPaste, Menu, TrendingUp } from "lucide-react";
import type {
  BookLibraryInfo,
  LogEntry,
  OutcomeTag,
  Stock,
  StockStatus,
  StockWithMeta,
} from "@/lib/types";
import { BookLibraryModal } from "./BookLibraryModal";
import { ImageLightbox } from "./ImageLightbox";
import { LogCard } from "./LogCard";
import { NewLogComposer } from "./NewLogComposer";
import { StockHeader } from "./StockHeader";
import { StockSidebar, type StatusFilter } from "./StockSidebar";

export function KanaWorkspace() {
  const [stocks, setStocks] = useState<StockWithMeta[]>([]);
  const [loadingStocks, setLoadingStocks] = useState(true);
  const [selectedStockId, setSelectedStockId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [bookLibrary, setBookLibrary] = useState<BookLibraryInfo | null>(null);
  const [booksModalOpen, setBooksModalOpen] = useState(false);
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
  }, [selectedStockId, fetchLogs]);

  const selectedStock = stocks.find((s) => s.id === selectedStockId) ?? null;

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

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#090b10] text-slate-100">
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
      />

      {/* Main Workspace */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile top bar */}
        <div className="flex items-center justify-between border-b border-[#20293a] bg-[#0d1119] px-4 py-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-[#27334b] bg-[#141a27] px-2.5 py-1.5 text-xs font-medium text-slate-200"
          >
            <Menu className="h-4 w-4" />
            <span>{selectedStock ? selectedStock.ticker : "Watchlist"}</span>
          </button>

          <button
            type="button"
            onClick={() => setBooksModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#27334b] bg-[#141a27] px-2.5 py-1.5 text-xs text-slate-300"
          >
            <BookOpen className="h-3.5 w-3.5 text-sky-400" />
            <span>{bookLibrary?.books.length ?? 0} Books</span>
          </button>
        </div>

        {loadingStocks ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            Loading Kana desk...
          </div>
        ) : !selectedStock ? (
          /* Onboarding / Empty State */
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
            <div className="grid max-w-3xl gap-6 overflow-hidden rounded-2xl border border-[#222c40] bg-[#101520] p-6 shadow-xl md:grid-cols-[230px_1fr] md:items-center">
              <div className="mx-auto w-48 overflow-hidden rounded-xl border border-[#27334b] bg-[#0f141e] shadow-lg md:w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/kana/kana-hero.png"
                  alt="Kana — Student Trading Execution Coach"
                  className="aspect-[3/4] w-full object-cover object-top"
                />
              </div>

              <div>
                <div>
                  <h2 className="text-lg font-bold text-slate-100">
                    Welcome to Kana&apos;s Execution Desk
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Local-first chart journal &amp; study partner grounded in your{" "}
                    {bookLibrary?.books.length ?? 14}-book trading library.
                  </p>
                </div>

                <div className="mt-4 space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
                    <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <p>
                      <strong className="text-slate-100">1. Add a ticker</strong> in the
                      left watchlist (Watching, Long, Short, or Closed) and log your stop
                      and entry levels.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
                    <ClipboardPaste className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                    <p>
                      <strong className="text-slate-100">2. Copy &amp; Cmd/Ctrl+V</strong>{" "}
                      a TradingView chart screenshot directly into Kana with your pre-trade
                      thesis.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#1f293d] bg-[#141a27] p-3">
                    <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                    <p>
                      <strong className="text-slate-100">3. Track continuity</strong>{" "}
                      across your last 3 snapshots, enforce &ldquo;If X, then Y&rdquo; plans,
                      and tag R-multiples later.
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Quick start:</span>
                  {["NVDA", "FLYW", "SPY"].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void handleAddStock(sample)}
                      className="font-mono-num rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20"
                    >
                      + {sample}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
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
                />

                {/* Timeline Feed */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {selectedStock.ticker} Execution Timeline ({logs.length})
                    </h2>
                    <span className="text-[11px] text-slate-500">
                      Newest first · Last 3 entries passed as continuity context
                    </span>
                  </div>

                  {loadingLogs ? (
                    <div className="rounded-xl border border-[#1f293d] bg-[#101520] py-10 text-center text-xs text-slate-400">
                      Loading {selectedStock.ticker} logs...
                    </div>
                  ) : logs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#232e42] bg-[#0e131c] px-4 py-10 text-center">
                      <p className="text-sm font-medium text-slate-300">
                        No chart check-ins yet for {selectedStock.ticker}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Copy a chart in TradingView Pro and press{" "}
                        <kbd className="font-mono-num rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
                          Cmd/Ctrl+V
                        </kbd>{" "}
                        to log your first snapshot.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {logs.map((log) => (
                        <LogCard
                          key={log.id}
                          log={log}
                          onOpenLightbox={(src, caption) => setLightbox({ src, caption })}
                          onUpdateOutcome={handleUpdateOutcome}
                          onDeleteLog={handleDeleteLog}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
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
    </div>
  );
}
