import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { BeltItem, Category, FirmSettings, Quotation, QuotationLine } from '../types';
import {
  buildQuotationLine,
  computeTotals,
  formatINR,
  formatNumber,
  matchesBeltSearch,
  resolveDiscount,
  calculateNetRate,
} from '../lib/pricing';
import { QtyKeypadSheet } from './QtyKeypadSheet';

export interface CartEntry {
  item: BeltItem;
  qty: number;
  lineDiscountOverride: number | null;
}

interface FastBillingViewProps {
  categories: Category[];
  items: BeltItem[];
  settings: FirmSettings;
  cart: CartEntry[];
  setCart: React.Dispatch<React.SetStateAction<CartEntry[]>>;
  customerName: string;
  setCustomerName: (v: string) => void;
  customerMobile: string;
  setCustomerMobile: (v: string) => void;
  editingQuote: Quotation | null;
  onCancelEdit: () => void;
  onSaveQuotation: (data: {
    customerName: string;
    customerMobile: string;
    lines: QuotationLine[];
    subtotal: number;
    gstEnabled: boolean;
    gstPct: number;
    gstAmount: number;
    total: number;
  }) => Promise<void>;
  saving: boolean;
}

export function FastBillingView({
  categories,
  items,
  settings,
  cart,
  setCart,
  customerName,
  setCustomerName,
  customerMobile,
  setCustomerMobile,
  editingQuote,
  onCancelEdit,
  onSaveQuotation,
  saving,
}: FastBillingViewProps) {
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<string>(() => categories[0]?.id || 'B');
  const [keypadItem, setKeypadItem] = useState<BeltItem | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [stockWarnOpen, setStockWarnOpen] = useState(false);
  const [editingDiscId, setEditingDiscId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync activeCat if categories load after mount
  const validCat =
    categories.some((c) => c.id === activeCat) ? activeCat : categories[0]?.id || 'A';

  // Map current stock for quick lookup (accounting for original qty when editing)
  const originalQtyByItem = useMemo(() => {
    const m = new Map<string, number>();
    if (editingQuote) {
      for (const l of editingQuote.lines) {
        m.set(l.itemId, (m.get(l.itemId) || 0) + l.qty);
      }
    }
    return m;
  }, [editingQuote]);

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cart) m.set(c.item.id, c.qty);
    return m;
  }, [cart]);

  // Filter items: when typing search query, search across ALL categories so "B50" always hits immediately!
  const filteredItems = useMemo(() => {
    const q = search.trim();
    if (q) {
      return items.filter((it) => matchesBeltSearch(it, q)).slice(0, 60);
    }
    return items.filter((it) => it.category.toUpperCase() === validCat.toUpperCase());
  }, [items, search, validCat]);

  // Computed live quotation lines
  const lines: QuotationLine[] = useMemo(() => {
    return cart.map((entry) => {
      // If editing an existing quote and line was untouched from original price list, keep current live item price?
      // Using live item listPrice lets user bill with latest rates when adding/editing; discount override preserves custom %
      return buildQuotationLine(entry.item, entry.qty, categories, entry.lineDiscountOverride);
    });
  }, [cart, categories]);

  const { subtotal, gstAmount, total } = useMemo(
    () => computeTotals(lines, settings.gstEnabled, settings.gstPct),
    [lines, settings.gstEnabled, settings.gstPct]
  );

  // Items exceeding effective available stock
  const overStockLines = useMemo(() => {
    return cart
      .map((c) => {
        const effectiveAvail = c.item.stockQty + (originalQtyByItem.get(c.item.id) || 0);
        return {
          size: c.item.size,
          qty: c.qty,
          available: effectiveAvail,
        };
      })
      .filter((x) => x.qty > x.available);
  }, [cart, originalQtyByItem]);

  const returnFocusToSearch = () => {
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  };

  const handleAddFromKeypad = (
    item: BeltItem,
    qty: number,
    discountOverride: number | null
  ) => {
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.item.id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { item, qty, lineDiscountOverride: discountOverride };
        return next;
      }
      return [...prev, { item, qty, lineDiscountOverride: discountOverride }];
    });
    setKeypadItem(null);
    setSearch('');
    returnFocusToSearch();
  };

  const updateCartQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const updateLineDiscount = (itemId: string, value: string) => {
    const trimmed = value.trim();
    const parsed =
      trimmed === ''
        ? null
        : Number.isFinite(Number(trimmed))
        ? Math.max(0, Math.min(100, Number(trimmed)))
        : null;
    setCart((prev) =>
      prev.map((c) =>
        c.item.id === itemId ? { ...c, lineDiscountOverride: parsed } : c
      )
    );
  };

  const removeCartItem = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.item.id !== itemId));
  };

  const triggerSave = () => {
    if (cart.length === 0 || saving) return;
    if (overStockLines.length > 0) {
      setStockWarnOpen(true);
      return;
    }
    void onSaveQuotation({
      customerName,
      customerMobile,
      lines,
      subtotal,
      gstEnabled: settings.gstEnabled,
      gstPct: settings.gstPct,
      gstAmount,
      total,
    });
  };

  const confirmOverStockSave = () => {
    setStockWarnOpen(false);
    void onSaveQuotation({
      customerName,
      customerMobile,
      lines,
      subtotal,
      gstEnabled: settings.gstEnabled,
      gstPct: settings.gstPct,
      gstAmount,
      total,
    });
  };

  const totalPcs = cart.reduce((s, c) => s + c.qty, 0);

  const renderCartPanel = () => (
    <div className="flex flex-col h-full">
      {editingQuote && (
        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-amber-900">
            Editing {editingQuote.number} · Only stock difference will adjust
          </div>
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-xs font-bold text-amber-900 underline cursor-pointer shrink-0"
          >
            Cancel Edit
          </button>
        </div>
      )}

      {/* Customer inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="Customer name (optional)"
          maxLength={140}
          className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
        />
        <input
          type="tel"
          inputMode="tel"
          value={customerMobile}
          onChange={(e) => setCustomerMobile(e.target.value)}
          placeholder="Mobile (for WhatsApp)"
          maxLength={20}
          className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:border-blue-600"
        />
      </div>

      {/* Cart lines */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white">
        {cart.length === 0 ? (
          <div className="py-12 px-6 text-center text-slate-400 space-y-2">
            <ShoppingCart className="w-8 h-8 mx-auto opacity-40" />
            <p className="text-sm font-medium text-slate-500">Cart is empty</p>
            <p className="text-xs">Search a size like B50 or tap any belt to add.</p>
          </div>
        ) : (
          cart.map((entry, idx) => {
            const line = lines[idx];
            const effectiveAvail = entry.item.stockQty + (originalQtyByItem.get(entry.item.id) || 0);
            const over = entry.qty > effectiveAvail;
            const isEditingDisc = editingDiscId === entry.item.id;
            return (
              <div key={entry.item.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-mono font-extrabold text-base text-slate-900">
                        {line.size}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          over ? 'text-red-700 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        Stock: {effectiveAvail}
                        {over ? ' (short)' : ''}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                      <span>List {formatINR(line.listPrice)}</span>
                      <span aria-hidden="true">·</span>
                      {isEditingDisc ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.5"
                            min="0"
                            max="100"
                            autoFocus
                            value={entry.lineDiscountOverride ?? line.discountPct}
                            onChange={(e) => updateLineDiscount(entry.item.id, e.target.value)}
                            onBlur={() => setEditingDiscId(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') setEditingDiscId(null);
                            }}
                            className="w-16 h-6 px-1.5 rounded border border-blue-500 bg-white text-right text-xs font-bold text-slate-900 focus:outline-none"
                          />
                          <span>%</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingDiscId(entry.item.id)}
                          className="text-blue-700 font-semibold underline decoration-dotted cursor-pointer"
                        >
                          Disc {formatNumber(line.discountPct, line.discountPct % 1 === 0 ? 0 : 2)}%
                        </button>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-800 font-semibold">
                        Net {formatINR(line.netRate)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCartItem(entry.item.id)}
                    aria-label={`Remove ${line.size}`}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.item.id, -1)}
                      aria-label="Decrease quantity"
                      className="w-10 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-l-xl cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeypadItem(entry.item)}
                      className="min-w-[44px] h-9 px-2 font-mono font-bold text-sm tabular-nums text-slate-900 bg-white cursor-pointer"
                    >
                      {entry.qty}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.item.id, 1)}
                      aria-label="Increase quantity"
                      className="w-10 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-r-xl cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="font-mono font-bold text-base tabular-nums text-slate-900">
                    {formatINR(line.amount)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Totals & Save */}
      <div className="mt-3 bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
        {settings.gstEnabled && (
          <>
            <div className="flex justify-between text-xs text-slate-600 font-mono tabular-nums">
              <span className="font-sans">Subtotal ({totalPcs} pcs)</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600 font-mono tabular-nums">
              <span className="font-sans">GST ({settings.gstPct}%)</span>
              <span>{formatINR(gstAmount)}</span>
            </div>
          </>
        )}
        <div className="flex items-baseline justify-between">
          <div className="text-sm font-semibold text-slate-700">
            Total <span className="text-xs font-normal text-slate-400">· {cart.length} items, {totalPcs} pcs</span>
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
            {formatINR(total)}
          </div>
        </div>
        {overStockLines.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{overStockLines.length} item(s) exceed available stock</span>
          </div>
        )}
        <button
          type="button"
          onClick={triggerSave}
          disabled={cart.length === 0 || saving}
          className="w-full min-h-[50px] rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] disabled:opacity-40 text-white font-bold text-sm cursor-pointer transition-all"
        >
          {saving
            ? 'Saving…'
            : editingQuote
            ? `Update ${editingQuote.number}`
            : 'Save Quotation'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-[1fr_410px] lg:gap-6 pb-36 lg:pb-6">
      {/* Left: Search + Category Tabs + Item Grid */}
      <div className="space-y-3.5">
        {editingQuote && (
          <div className="lg:hidden px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-900">
              Editing {editingQuote.number}
            </span>
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-xs font-bold text-amber-900 underline cursor-pointer"
            >
              Cancel Edit
            </button>
          </div>
        )}

        {/* Smart Search Box */}
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredItems.length > 0) {
                setKeypadItem(filteredItems[0]);
              }
            }}
            placeholder='Search size e.g. B50, b 50, B-50'
            className="w-full h-14 pl-12 pr-12 rounded-2xl border border-slate-300 bg-white text-base font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                returnFocusToSearch();
              }}
              aria-label="Clear search"
              className="min-w-[44px] min-h-[44px] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {categories.map((cat) => {
            const active = !search.trim() && validCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSearch('');
                  setActiveCat(cat.id);
                }}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat.name}
                <span
                  className={`ml-1.5 font-mono text-xs font-medium ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {cat.defaultDiscount}%
                </span>
              </button>
            );
          })}
        </div>

        {/* Item Count Header */}
        <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
          <span>
            {search.trim()
              ? `${filteredItems.length} matches for "${search.trim()}"`
              : `${validCat} Section · ${filteredItems.length} sizes`}
          </span>
          <span>Tap any size to enter qty</span>
        </div>

        {/* Fast Tap Item Grid */}
        {filteredItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            No V-belt found for “{search}”. Try typing just the number like <span className="font-mono font-bold">50</span> or <span className="font-mono font-bold">B50</span>.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {filteredItems.map((item) => {
              const { discountPct } = resolveDiscount(item, categories);
              const netRate = calculateNetRate(item.listPrice, discountPct);
              const inCartQty = cartQtyMap.get(item.id) || 0;
              const lowStock = item.stockQty > 0 && item.stockQty <= item.lowStockLevel;
              const outOfStock = item.stockQty <= 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setKeypadItem(item)}
                  className={`text-left p-3 rounded-2xl border transition-all active:scale-[0.98] cursor-pointer min-h-[96px] flex flex-col justify-between ${
                    inCartQty > 0
                      ? 'bg-blue-50/70 border-blue-600'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="font-mono font-extrabold text-base text-slate-900 leading-tight">
                      {item.size}
                    </span>
                    {inCartQty > 0 && (
                      <span className="font-mono text-xs font-bold text-blue-700 shrink-0">
                        ×{inCartQty}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 space-y-0.5">
                    <div className="font-mono font-bold text-sm tabular-nums text-slate-900">
                      {formatINR(netRate)}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center justify-between gap-1">
                      <span>MRP {formatNumber(item.listPrice, 0)}</span>
                      <span
                        className={
                          outOfStock
                            ? 'text-red-700 font-semibold'
                            : lowStock
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {item.stockQty} left
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Desktop Sticky Cart Panel */}
      <div className="hidden lg:block sticky top-20 h-[calc(100vh-6.5rem)]">
        {renderCartPanel()}
      </div>

      {/* Mobile Sticky Total + Save Bar (compact, sits directly above 64px bottom tab bar) */}
      <div className="lg:hidden fixed bottom-[64px] left-0 right-0 z-30 bg-white border-t border-slate-200 px-3 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between gap-2.5 max-w-2xl mx-auto">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex-1 min-w-0 text-left px-2 py-1 rounded-xl hover:bg-slate-50 cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
              <span>{cart.length} items · {totalPcs} pcs</span>
              {cart.length > 0 && (
                <span className="text-blue-700 underline">View</span>
              )}
            </div>
            <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 leading-tight">
              {formatINR(total)}
            </div>
          </button>
          <button
            type="button"
            onClick={triggerSave}
            disabled={cart.length === 0 || saving}
            className="min-h-[46px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-40 text-white font-bold text-sm whitespace-nowrap shrink-0 cursor-pointer transition-all"
          >
            {saving ? 'Saving…' : editingQuote ? 'Update Quote' : 'Save Quotation'}
          </button>
        </div>
      </div>

      {/* Mobile Cart Drawer Sheet */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setMobileCartOpen(false)}
        >
          <div
            className="sheet-enter bg-slate-50 w-full max-h-[88vh] rounded-t-3xl flex flex-col overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Cart ({cart.length} items · {totalPcs} pcs)
              </h3>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close cart"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto">
              {renderCartPanel()}
            </div>
          </div>
        </div>
      )}

      {/* Over-stock confirmation dialog */}
      {stockWarnOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setStockWarnOpen(false)}
        >
          <div
            className="sheet-enter bg-white max-w-sm w-full rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Insufficient Stock</h3>
                <p className="text-xs text-slate-500">These items exceed available quantity:</p>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-48 overflow-y-auto">
              {overStockLines.map((row) => (
                <div key={row.size} className="px-3.5 py-2 flex items-center justify-between text-sm font-mono tabular-nums">
                  <span className="font-bold text-slate-900">{row.size}</span>
                  <span className="text-red-700 text-xs font-semibold">
                    Bill {row.qty} / Stock {row.available}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-600">
              Do you still want to save this quotation? Stock will be deducted and may go negative.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStockWarnOpen(false)}
                className="min-h-[46px] rounded-xl border border-slate-200 font-semibold text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={confirmOverStockSave}
                className="min-h-[46px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm cursor-pointer"
              >
                Save Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fast Numeric Keypad Sheet */}
      <QtyKeypadSheet
        item={keypadItem}
        categories={categories}
        existingQtyInCart={keypadItem ? cartQtyMap.get(keypadItem.id) || 0 : 0}
        existingLineDiscount={
          keypadItem
            ? cart.find((c) => c.item.id === keypadItem.id)?.lineDiscountOverride ?? null
            : null
        }
        onClose={() => {
          setKeypadItem(null);
          returnFocusToSearch();
        }}
        onConfirm={handleAddFromKeypad}
      />
    </div>
  );
}
