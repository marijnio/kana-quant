"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Save, Trash2 } from "lucide-react";
import { STOCK_STATUSES, type Stock, type StockStatus } from "@/lib/types";
import { TickerLogo } from "./TickerLogo";

interface StockHeaderProps {
  stock: Stock;
  onUpdateStock: (
    id: number,
    patch: {
      status: StockStatus;
      shares: number | null;
      entry_price: number | null;
      stop_loss: number | null;
      entry_date: string | null;
    }
  ) => Promise<void>;
  onDeleteStock: (id: number) => Promise<void>;
}

function toInputValue(value: number | null): string {
  return value === null || value === undefined ? "" : String(value);
}

function parseOptionalInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function StockHeader({ stock, onUpdateStock, onDeleteStock }: StockHeaderProps) {
  const [status, setStatus] = useState<StockStatus>(stock.status);
  const [shares, setShares] = useState<string>(toInputValue(stock.shares));
  const [entryPrice, setEntryPrice] = useState<string>(toInputValue(stock.entry_price));
  const [stopLoss, setStopLoss] = useState<string>(toInputValue(stock.stop_loss));
  const [entryDate, setEntryDate] = useState<string>(stock.entry_date ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(stock.status);
    setShares(toInputValue(stock.shares));
    setEntryPrice(toInputValue(stock.entry_price));
    setStopLoss(toInputValue(stock.stop_loss));
    setEntryDate(stock.entry_date ?? "");
    setConfirmDelete(false);
    setSavedFlag(false);
    setError(null);
  }, [stock.id, stock.status, stock.shares, stock.entry_price, stock.stop_loss, stock.entry_date]);

  const parsedShares = parseOptionalInput(shares);
  const parsedEntry = parseOptionalInput(entryPrice);
  const parsedStop = parseOptionalInput(stopLoss);
  const normalizedEntryDate = entryDate.trim() || null;

  const isDirty =
    status !== stock.status ||
    parsedShares !== stock.shares ||
    parsedEntry !== stock.entry_price ||
    parsedStop !== stock.stop_loss ||
    normalizedEntryDate !== stock.entry_date;

  let stopPct: number | null = null;
  let dollarRisk: number | null = null;
  if (parsedEntry !== null && parsedEntry > 0 && parsedStop !== null) {
    const diff =
      status === "Short" ? parsedStop - parsedEntry : parsedEntry - parsedStop;
    stopPct = (diff / parsedEntry) * 100;
    if (parsedShares !== null && parsedShares > 0) {
      dollarRisk = diff * parsedShares;
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onUpdateStock(stock.id, {
        status,
        shares: parsedShares,
        entry_price: parsedEntry,
        stop_loss: parsedStop,
        entry_date: normalizedEntryDate,
      });
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save position.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    await onDeleteStock(stock.id);
  }

  return (
    <div className="border-b border-[#D5E1EE] bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-6">
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <TickerLogo
            ticker={stock.ticker}
            companyName={stock.company_name}
            size="lg"
          />
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-mono-num text-xl font-bold tracking-tight text-[#1E2638]">
                {stock.ticker}
              </h1>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StockStatus)}
                aria-label="Position status"
                className="rounded-md border border-[#C9D7E6] bg-[#F8FBFE] px-2.5 py-1 text-xs font-semibold text-[#1E2638] outline-none focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
              >
                {STOCK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              {stock.company_name && (
                <span
                  className="hidden max-w-[240px] truncate text-xs font-normal text-[#687891] sm:inline"
                  title={stock.company_name}
                >
                  {stock.company_name}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#687891]">
              {normalizedEntryDate && (
                <span className="font-mono-num rounded border border-[#C9DFF2] bg-[#EEF6FD] px-1.5 py-0.5 text-[#185B88]">
                  {status === "Watching"
                    ? `Entry Date: ${normalizedEntryDate}`
                    : `Entered: ${normalizedEntryDate}`}
                </span>
              )}
              {stopPct !== null && (
                <span className="font-mono-num rounded border border-[#D5DCC4] bg-[#F2F4EC] px-1.5 py-0.5 text-[#3F4B36]">
                  Stop Dist: {stopPct >= 0 ? `${stopPct.toFixed(2)}%` : `-${Math.abs(stopPct).toFixed(2)}%`}
                </span>
              )}
              {dollarRisk !== null && (
                <span className="font-mono-num rounded border border-[#F4CF8E] bg-[#FFF6E5] px-1.5 py-0.5 text-[#9A550B]">
                  1R Risk: ${dollarRisk.toFixed(2)}
                </span>
              )}
              {stopPct === null && (
                <span>Set entry & stop-loss to track 1R risk per snapshot.</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#5A6A82]">
              Shares
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={shares}
              onChange={(e) => setShares(e.target.value)}
              placeholder="0"
              className="font-mono-num w-24 rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] placeholder-[#9AA8BC] outline-none focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#5A6A82]">
              Entry ($)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              placeholder="0.00"
              className="font-mono-num w-26 rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] placeholder-[#9AA8BC] outline-none focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#5A6A82]">
              Stop ($)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              placeholder="0.00"
              className="font-mono-num w-26 rounded-md border border-[#C9D7E6] bg-white px-2.5 py-1.5 text-xs text-[#1E2638] placeholder-[#9AA8BC] outline-none focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#5A6A82]">
              Entry Date
            </span>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              aria-label="Entry date"
              className="font-mono-num w-[136px] rounded-md border border-[#C9D7E6] bg-white px-2 py-1.5 text-xs text-[#1E2638] outline-none focus:border-[#1E88C7] focus:ring-2 focus:ring-[#1E88C7]/15"
            />
          </label>

          <button
            type="submit"
            disabled={saving || (!isDirty && !savedFlag)}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition ${
              savedFlag
                ? "border-[#9EE0BA] bg-[#E9F9F0] text-[#146B40]"
                : "border-[#1E88C7] bg-[#1E88C7] text-white hover:bg-[#1772A8] disabled:cursor-not-allowed disabled:border-[#D5E0EC] disabled:bg-[#F2F6FA] disabled:text-[#8E9DB2]"
            }`}
          >
            {savedFlag ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1E8E5A]" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? "Saving..." : "Save"}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
              confirmDelete
                ? "border-[#E2555B] bg-[#FFE8EA] text-[#B01F28]"
                : "border-[#D5E0EC] bg-white text-[#5E6E85] hover:border-[#F2A6AC] hover:bg-[#FFF2F3] hover:text-[#B82830]"
            }`}
            title="Delete ticker and all logs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{confirmDelete ? "Confirm?" : "Delete"}</span>
          </button>
        </div>
      </form>
      {error && <p className="mt-2 text-xs text-[#C02830]">{error}</p>}
    </div>
  );
}
