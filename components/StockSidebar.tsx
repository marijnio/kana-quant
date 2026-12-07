"use client";

import { useState, type FormEvent } from "react";
import { BookOpen, Plus, X } from "lucide-react";
import { STOCK_STATUSES, type StockStatus, type StockWithMeta } from "@/lib/types";
import { KanaAvatar } from "./KanaAvatar";

export type StatusFilter = "All" | StockStatus;

interface StockSidebarProps {
  stocks: StockWithMeta[];
  selectedStockId: number | null;
  statusFilter: StatusFilter;
  bookCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectStock: (id: number) => void;
  onChangeFilter: (filter: StatusFilter) => void;
  onAddStock: (ticker: string) => Promise<void>;
  onOpenBooks: () => void;
}

const STATUS_BADGE_STYLE: Record<StockStatus, string> = {
  Watching: "bg-slate-800 text-slate-300 border-slate-700",
  Long: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  Short: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  Closed: "bg-zinc-800/80 text-zinc-400 border-zinc-700",
};

function getGradeDotColor(grade: string | null): string | null {
  if (!grade) return null;
  if (grade.startsWith("A")) return "bg-emerald-400";
  if (grade.startsWith("B")) return "bg-sky-400";
  if (grade.startsWith("C")) return "bg-amber-400";
  return "bg-rose-400";
}

export function StockSidebar({
  stocks,
  selectedStockId,
  statusFilter,
  bookCount,
  mobileOpen,
  onCloseMobile,
  onSelectStock,
  onChangeFilter,
  onAddStock,
  onOpenBooks,
}: StockSidebarProps) {
  const [tickerInput, setTickerInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const filteredStocks =
    statusFilter === "All"
      ? stocks
      : stocks.filter((stock) => stock.status === statusFilter);

  const countsByStatus: Record<StatusFilter, number> = {
    All: stocks.length,
    Watching: stocks.filter((s) => s.status === "Watching").length,
    Long: stocks.filter((s) => s.status === "Long").length,
    Short: stocks.filter((s) => s.status === "Short").length,
    Closed: stocks.filter((s) => s.status === "Closed").length,
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = tickerInput.trim().toUpperCase();
    if (!cleaned) return;
    setAdding(true);
    setAddError(null);
    try {
      await onAddStock(cleaned);
      setTickerInput("");
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Failed to add ticker.");
    } finally {
      setAdding(false);
    }
  }

  const sidebarBody = (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-[#20293a] bg-[#0d1119]">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-[#20293a] px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <KanaAvatar mood="Sharp & Ready" size="sm" />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-wider text-slate-100">KANA</span>
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                DESK
              </span>
            </div>
            <p className="text-[11px] text-slate-400">Execution Coach</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenBooks}
            className="inline-flex items-center gap-1 rounded-md border border-[#28344b] bg-[#141a26] px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-sky-200"
            title="Inspect local trading book library"
          >
            <BookOpen className="h-3 w-3 text-sky-400" />
            <span>{bookCount > 0 ? `${bookCount}` : "Books"}</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 lg:hidden"
            aria-label="Close watchlist"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Add ticker */}
      <div className="border-b border-[#20293a] p-3">
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={tickerInput}
            onChange={(e) => {
              setTickerInput(e.target.value.toUpperCase());
              if (addError) setAddError(null);
            }}
            placeholder="Add ticker (e.g. NVDA)"
            maxLength={16}
            className="font-mono-num w-full rounded-md border border-[#263147] bg-[#131924] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-500/60"
          />
          <button
            type="submit"
            disabled={adding || !tickerInput.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>
        {addError && <p className="mt-1.5 text-[11px] text-rose-400">{addError}</p>}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1 border-b border-[#20293a] px-3 py-2.5">
        {(["All", ...STOCK_STATUSES] as StatusFilter[]).map((status) => {
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => onChangeFilter(status)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40"
                  : "bg-[#131924] text-slate-400 hover:bg-[#192130] hover:text-slate-200"
              }`}
            >
              <span>{status}</span>
              <span className="font-mono-num text-[10px] opacity-75">
                {countsByStatus[status]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Ticker list */}
      <div className="flex-1 overflow-y-auto p-2">
        {filteredStocks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#232d40] px-3 py-6 text-center">
            <p className="text-xs font-medium text-slate-400">
              {stocks.length === 0
                ? "Your watchlist is empty."
                : `No ${statusFilter.toLowerCase()} tickers.`}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Add a ticker above to start logging charts.
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredStocks.map((stock) => {
              const selected = stock.id === selectedStockId;
              const gradeDot = getGradeDotColor(stock.latest_grade);

              return (
                <li key={stock.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStock(stock.id);
                      onCloseMobile();
                    }}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                      selected
                        ? "border-sky-500/45 bg-[#162033] shadow-sm"
                        : "border-transparent bg-transparent hover:border-[#242e42] hover:bg-[#131925]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-bold tracking-wide text-slate-100">
                          {stock.ticker}
                        </span>
                        {gradeDot && (
                          <span
                            className={`h-2 w-2 rounded-full ${gradeDot}`}
                            title={`Latest grade: ${stock.latest_grade}`}
                          />
                        )}
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          STATUS_BADGE_STYLE[stock.status]
                        }`}
                      >
                        {stock.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono-num truncate">
                        {stock.entry_price !== null
                          ? `Entry $${stock.entry_price}`
                          : "No entry"}
                        {stock.stop_loss !== null ? ` · Stop $${stock.stop_loss}` : ""}
                      </span>
                      <span className="font-mono-num shrink-0 text-[10px] text-slate-500">
                        {stock.log_count} {stock.log_count === 1 ? "log" : "logs"}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop fixed 260px sidebar */}
      <div className="hidden h-full lg:block">{sidebarBody}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
