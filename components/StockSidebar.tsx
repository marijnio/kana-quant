"use client";

import { useState, type FormEvent } from "react";
import { BookOpen, Database, Expand, Plus, X } from "lucide-react";
import { STOCK_STATUSES, type StockStatus, type StockWithMeta } from "@/lib/types";
import { TickerLogo } from "./TickerLogo";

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
  onOpenBackup: () => void;
  onInspectKana?: (src: string, caption: string) => void;
}

const STATUS_BADGE_STYLE: Record<StockStatus, string> = {
  Watching: "bg-[#F2F4EC] text-[#4F5A45] border-[#D5DCC4]",
  Long: "bg-[#E9F9F0] text-[#146B40] border-[#9EE0BA]",
  Short: "bg-[#FFF0F1] text-[#B4232B] border-[#F5B2B8]",
  Closed: "bg-[#F1F3F6] text-[#616E82] border-[#D5DCE6]",
};

function getGradeDotColor(grade: string | null): string | null {
  if (!grade) return null;
  if (grade.startsWith("A")) return "bg-emerald-500";
  if (grade.startsWith("B")) return "bg-sky-500";
  if (grade.startsWith("C")) return "bg-amber-500";
  return "bg-rose-500";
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
  onOpenBackup,
  onInspectKana,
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
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-[#D5E1EE] bg-[#FCFDFB]">
      {/* Static Kana Hero Banner */}
      {onInspectKana ? (
        <button
          type="button"
          onClick={() =>
            onInspectKana("/kana/kana-sidebar-hero.png", "Kana — Execution Desk")
          }
          className="group relative block w-full shrink-0 cursor-zoom-in overflow-hidden border-b border-[#B8DCF2] bg-[#D7EFFD]"
          title="Inspect Kana — Execution Desk"
          aria-label="Inspect Kana hero illustration"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/kana/kana-sidebar-hero.png"
            alt="Kana — Execution Coach"
            className="aspect-[16/10] w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
          />
          <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center justify-center rounded-md border border-white/25 bg-slate-900/75 p-1 text-white opacity-0 shadow-xs backdrop-blur-xs transition group-hover:opacity-100">
            <Expand className="h-3 w-3" />
          </span>
        </button>
      ) : (
        <div className="relative block w-full shrink-0 overflow-hidden border-b border-[#B8DCF2] bg-[#D7EFFD]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/kana/kana-sidebar-hero.png"
            alt="Kana — Execution Coach"
            className="aspect-[16/10] w-full object-cover object-top"
          />
        </div>
      )}

      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-[#C22F30] bg-[#DC3B3B] px-3.5 py-3 text-white">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold tracking-wider text-white">KANA</span>
            <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              DESK
            </span>
          </div>
          <p className="text-[11px] text-red-100">Execution Coach</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenBooks}
            className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/15 px-2 py-1 text-[11px] font-medium text-white transition hover:border-white/50 hover:bg-white/25"
            title="Inspect local trading book library"
          >
            <BookOpen className="h-3 w-3 text-white" />
            <span>{bookCount > 0 ? `${bookCount}` : "Books"}</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-red-100 hover:bg-white/15 hover:text-white lg:hidden"
            aria-label="Close watchlist"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Add ticker */}
      <div className="border-b border-[#E3EAF2] bg-[#F6F8F1] p-3">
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
            className="font-mono-num w-full rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] placeholder-[#8292AA] outline-none transition focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
          />
          <button
            type="submit"
            disabled={adding || !tickerInput.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#1E88C7] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1772A8] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>
        {addError && <p className="mt-1.5 text-[11px] text-[#C02830]">{addError}</p>}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1 border-b border-[#E3EAF2] bg-[#FCFDFB] px-3 py-2.5">
        {(["All", ...STOCK_STATUSES] as StatusFilter[]).map((status) => {
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => onChangeFilter(status)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-[#E8F5FE] text-[#135D8A] ring-1 ring-[#8CC9ED]"
                  : "bg-[#F1F5F9] text-[#55647B] hover:bg-[#E6EEF6] hover:text-[#1E2638]"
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
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {filteredStocks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#CBD7E6] bg-[#F8FBFE] px-3 py-6 text-center">
            <p className="text-xs font-medium text-[#5A6A82]">
              {stocks.length === 0
                ? "Your watchlist is empty."
                : `No ${statusFilter.toLowerCase()} tickers.`}
            </p>
            <p className="mt-1 text-[11px] text-[#7A8AA2]">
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
                        ? "border-[#7BC1EB] bg-[#EBF6FE] shadow-xs"
                        : "border-transparent bg-transparent hover:border-[#DAE4F0] hover:bg-[#F4F8FC]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <TickerLogo
                          ticker={stock.ticker}
                          companyName={stock.company_name}
                          size="sm"
                        />
                        <span className="font-mono-num truncate text-sm font-bold tracking-wide text-[#1E2638]">
                          {stock.ticker}
                        </span>
                        {gradeDot && (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${gradeDot}`}
                            title={`Latest grade: ${stock.latest_grade}`}
                          />
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          STATUS_BADGE_STYLE[stock.status]
                        }`}
                      >
                        {stock.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#5A6B82]">
                      <span className="font-mono-num truncate">
                        {stock.entry_price !== null
                          ? `Entry $${stock.entry_price}`
                          : "No entry"}
                        {stock.stop_loss !== null ? ` · Stop $${stock.stop_loss}` : ""}
                      </span>
                      <span className="font-mono-num shrink-0 text-[10px] text-[#7A8AA2]">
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

      {/* Backup & Restore footer */}
      <div className="border-t border-[#E3EAF2] bg-[#F6F8F1] px-3 py-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenBackup();
            onCloseMobile();
          }}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#CFDCEB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#35455C] shadow-2xs transition hover:border-[#9CC8E6] hover:bg-[#F1F8FE] hover:text-[#135D8A]"
          title="Download or restore full database backup"
        >
          <Database className="h-3.5 w-3.5 text-[#1E88C7]" />
          <span>Backup &amp; Restore</span>
        </button>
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
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
