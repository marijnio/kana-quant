"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Save, Trash2 } from "lucide-react";
import { STOCK_STATUSES, type Stock, type StockStatus } from "@/lib/types";

interface StockHeaderProps {
  stock: Stock;
  onUpdateStock: (
    id: number,
    patch: {
      status: StockStatus;
      shares: number | null;
      entry_price: number | null;
      stop_loss: number | null;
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
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(stock.status);
    setShares(toInputValue(stock.shares));
    setEntryPrice(toInputValue(stock.entry_price));
    setStopLoss(toInputValue(stock.stop_loss));
    setConfirmDelete(false);
    setSavedFlag(false);
    setError(null);
  }, [stock.id, stock.status, stock.shares, stock.entry_price, stock.stop_loss]);

  const parsedShares = parseOptionalInput(shares);
  const parsedEntry = parseOptionalInput(entryPrice);
  const parsedStop = parseOptionalInput(stopLoss);

  const isDirty =
    status !== stock.status ||
    parsedShares !== stock.shares ||
    parsedEntry !== stock.entry_price ||
    parsedStop !== stock.stop_loss;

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
    <div className="border-b border-[#20293a] bg-[#0e131c] px-4 py-3 sm:px-6">
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-mono-num text-xl font-bold tracking-tight text-slate-50">
                {stock.ticker}
              </h1>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StockStatus)}
                aria-label="Position status"
                className="rounded-md border border-[#2a364e] bg-[#151c29] px-2.5 py-1 text-xs font-semibold text-slate-100 outline-none focus:border-sky-500/60"
              >
                {STOCK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              {stopPct !== null && (
                <span className="font-mono-num rounded bg-[#161e2e] px-1.5 py-0.5 text-slate-300">
                  Stop Dist: {stopPct >= 0 ? `${stopPct.toFixed(2)}%` : `-${Math.abs(stopPct).toFixed(2)}%`}
                </span>
              )}
              {dollarRisk !== null && (
                <span className="font-mono-num rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-300">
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
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Shares
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={shares}
              onChange={(e) => setShares(e.target.value)}
              placeholder="0"
              className="font-mono-num w-24 rounded-md border border-[#263147] bg-[#131924] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-sky-500/60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Entry ($)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              placeholder="0.00"
              className="font-mono-num w-26 rounded-md border border-[#263147] bg-[#131924] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-sky-500/60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Stop ($)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              placeholder="0.00"
              className="font-mono-num w-26 rounded-md border border-[#263147] bg-[#131924] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-sky-500/60"
            />
          </label>

          <button
            type="submit"
            disabled={saving || !isDirty}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:border-[#263147] disabled:bg-[#131924] disabled:text-slate-500"
          >
            {savedFlag ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Saved</span>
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
                ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                : "border-[#263147] bg-[#131924] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            }`}
            title="Delete ticker and all logs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{confirmDelete ? "Confirm?" : "Delete"}</span>
          </button>
        </div>
      </form>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
    </div>
  );
}
