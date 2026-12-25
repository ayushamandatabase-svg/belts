import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Delete, X } from 'lucide-react';
import { BeltItem, Category } from '../types';
import { calculateNetRate, formatINR, formatNumber, resolveDiscount } from '../lib/pricing';

interface QtyKeypadSheetProps {
  item: BeltItem | null;
  categories: Category[];
  existingQtyInCart: number;
  existingLineDiscount?: number | null;
  onClose: () => void;
  onConfirm: (item: BeltItem, qty: number, discountOverride: number | null) => void;
}

export function QtyKeypadSheet({
  item,
  categories,
  existingQtyInCart,
  existingLineDiscount,
  onClose,
  onConfirm,
}: QtyKeypadSheetProps) {
  const [qtyStr, setQtyStr] = useState('1');
  const [discStr, setDiscStr] = useState('');
  const [showDiscEdit, setShowDiscEdit] = useState(false);

  useEffect(() => {
    if (item) {
      setQtyStr(existingQtyInCart > 0 ? String(existingQtyInCart) : '1');
      if (existingLineDiscount !== undefined && existingLineDiscount !== null) {
        setDiscStr(String(existingLineDiscount));
        setShowDiscEdit(true);
      } else {
        setDiscStr('');
        setShowDiscEdit(false);
      }
    }
  }, [item, existingQtyInCart, existingLineDiscount]);

  if (!item) return null;

  const parsedOverride =
    showDiscEdit && discStr.trim() !== '' && Number.isFinite(Number(discStr))
      ? Math.max(0, Math.min(100, Number(discStr)))
      : null;

  const { discountPct, source } = resolveDiscount(item, categories, parsedOverride);
  const netRate = calculateNetRate(item.listPrice, discountPct);
  const qty = Math.max(0, parseInt(qtyStr || '0', 10) || 0);
  const lineAmount = netRate * qty;
  const exceedsStock = qty > item.stockQty;

  const pressDigit = (d: string) => {
    setQtyStr((prev) => {
      if (prev === '0' || (prev === '1' && d !== '0' && prev.length === 1 && existingQtyInCart === 0 && qtyStr === '1')) {
        // First digit replaces default "1" for ultra-fast counter typing
        return d;
      }
      if (prev.length >= 5) return prev;
      return prev + d;
    });
  };

  // Track whether user has touched keypad yet so first digit replaces default "1"
  const [pristine, setPristine] = useState(true);
  useEffect(() => {
    setPristine(true);
  }, [item]);

  const handleDigit = (d: string) => {
    if (pristine) {
      setQtyStr(d === '0' ? '0' : d);
      setPristine(false);
    } else {
      setQtyStr((prev) => {
        if (prev === '0') return d;
        if (prev.length >= 5) return prev;
        return prev + d;
      });
    }
  };

  const handleBackspace = () => {
    setPristine(false);
    setQtyStr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
  };

  const handleQuickAdd = (delta: number) => {
    setPristine(false);
    const cur = parseInt(qtyStr || '0', 10) || 0;
    setQtyStr(String(cur + delta));
  };

  const handleSubmit = () => {
    if (qty <= 0) return;
    onConfirm(item, qty, parsedOverride);
  };

  // suppress unused warning
  void pressDigit;

  const sourceLabel =
    source === 'line' ? 'line override' : source === 'item' ? 'item disc' : `${item.category} default`;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="sheet-enter bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 pb-3 flex items-start justify-between border-b border-slate-100">
          <div>
            <div className="flex items-baseline gap-2.5">
              <h3 className="text-2xl font-extrabold font-mono tracking-tight text-slate-900">
                {item.size}
              </h3>
              <span
                className={`text-xs font-semibold ${
                  item.stockQty <= 0
                    ? 'text-red-700'
                    : item.stockQty <= item.lowStockLevel
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                Stock: {item.stockQty}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 tabular-nums font-mono">
              <span>List {formatINR(item.listPrice)}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setShowDiscEdit((v) => !v);
                  if (!discStr) setDiscStr(String(discountPct));
                }}
                className="text-blue-700 font-semibold underline decoration-dotted cursor-pointer"
              >
                Disc {formatNumber(discountPct, discountPct % 1 === 0 ? 0 : 2)}% ({sourceLabel})
              </button>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-800">Net {formatINR(netRate)}</span>
            </div>
            {item.note && (
              <p className="text-xs text-amber-700 mt-1">Note: {item.note}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keypad"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Optional discount override */}
        {showDiscEdit && (
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-3">
            <label htmlFor="sheet-disc" className="text-xs font-semibold text-slate-700">
              Line discount %
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sheet-disc"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                max="100"
                value={discStr}
                onChange={(e) => setDiscStr(e.target.value)}
                placeholder={String(discountPct)}
                className="w-20 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-right font-mono text-sm font-semibold tabular-nums focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => {
                  setDiscStr('');
                  setShowDiscEdit(false);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Qty readout */}
        <div className="px-5 pt-4 pb-2 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Quantity</div>
            <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 leading-none mt-1">
              {qtyStr || '0'} <span className="text-sm font-sans font-medium text-slate-400">pcs</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium text-slate-500">Amount</div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-700 leading-none mt-1">
              {formatINR(lineAmount)}
            </div>
          </div>
        </div>

        {exceedsStock && qty > 0 && (
          <div className="mx-5 mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center gap-2 text-xs font-medium text-amber-800">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Exceeds stock ({item.stockQty} available). You can still add and confirm on save.</span>
          </div>
        )}

        {/* Quick add buttons */}
        <div className="px-5 py-2 grid grid-cols-4 gap-2">
          {[5, 10, 25].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => handleQuickAdd(n)}
              className="h-10 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-mono font-semibold text-sm cursor-pointer transition-colors"
            >
              +{n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPristine(false);
              setQtyStr('0');
            }}
            className="h-10 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-xs cursor-pointer transition-colors"
          >
            Clear
          </button>
        </div>

        {/* Tactile Numeric Keypad */}
        <div className="px-5 pb-3 grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-12 rounded-xl bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 text-xl font-bold font-mono text-slate-900 cursor-pointer transition-colors"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Backspace"
            className="h-12 rounded-xl bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer transition-colors"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 text-xl font-bold font-mono text-slate-900 cursor-pointer transition-colors"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={qty <= 0}
            className="h-12 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          >
            <Check className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>

        {/* Full-width primary action */}
        <div className="px-5 pb-4">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={qty <= 0}
            className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-40 text-white font-bold text-sm cursor-pointer transition-all"
          >
            {existingQtyInCart > 0 ? `Update Cart (${qty} pcs)` : `Add ${qty} pcs to Cart`}
          </button>
        </div>
      </div>
    </div>
  );
}
