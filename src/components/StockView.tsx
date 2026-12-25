import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  History,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { BeltItem, Category, StockHistoryEntry } from '../types';
import {
  calculateNetRate,
  formatDateTime,
  formatINR,
  formatNumber,
  matchesBeltSearch,
  parseSizeNumber,
  resolveDiscount,
} from '../lib/pricing';
import { makeItemId } from '../data/hindonPriceList';

type StockSubTab = 'items' | 'bulk' | 'low' | 'history';

interface StockViewProps {
  categories: Category[];
  items: BeltItem[];
  stockHistory: StockHistoryEntry[];
  onQuickStockChange: (item: BeltItem, delta: number, reason: 'stock_in' | 'stock_adjust', note: string) => Promise<void>;
  onBulkStockSave: (changes: Array<{ item: BeltItem; qtyToAdd: number }>, mode: 'add' | 'set') => Promise<void>;
  onSaveItem: (item: BeltItem, isNew: boolean) => Promise<void>;
}

const REASON_LABELS: Record<string, string> = {
  quotation_saved: 'Sold (Quotation)',
  quotation_edited: 'Quotation Edited',
  quotation_cancelled: 'Cancelled Return',
  stock_in: 'Stock In',
  stock_adjust: 'Stock Adjustment',
  bulk_entry: 'Bulk Entry',
};

export function StockView({
  categories,
  items,
  stockHistory,
  onQuickStockChange,
  onBulkStockSave,
  onSaveItem,
}: StockViewProps) {
  const [subTab, setSubTab] = useState<StockSubTab>('items');
  const [activeCat, setActiveCat] = useState<string>(categories[0]?.id || 'A');
  const [search, setSearch] = useState('');
  const [bulkMode, setBulkMode] = useState<'add' | 'set'>('add');
  const [bulkValues, setBulkValues] = useState<Record<string, string>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  // Stock add / edit modal
  const [stockItem, setStockItem] = useState<BeltItem | null>(null);
  const [stockDeltaStr, setStockDeltaStr] = useState('');
  const [stockNote, setStockNote] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  // Item details / manual price / discount modal
  const [editItem, setEditItem] = useState<BeltItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [formCat, setFormCat] = useState('A');
  const [formSize, setFormSize] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formLowLevel, setFormLowLevel] = useState('5');
  const [formItemDisc, setFormItemDisc] = useState('');
  const [formNote, setFormNote] = useState('');

  const validCat = categories.some((c) => c.id === activeCat) ? activeCat : categories[0]?.id || 'A';

  const filteredItems = useMemo(() => {
    const q = search.trim();
    if (q) return items.filter((it) => matchesBeltSearch(it, q));
    return items.filter((it) => it.category.toUpperCase() === validCat.toUpperCase());
  }, [items, search, validCat]);

  const catItems = useMemo(
    () => items.filter((it) => it.category.toUpperCase() === validCat.toUpperCase()),
    [items, validCat]
  );

  const lowStockItems = useMemo(
    () => items.filter((it) => it.stockQty <= it.lowStockLevel),
    [items]
  );

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stockHistory;
    return stockHistory.filter(
      (h) =>
        h.size.toLowerCase().includes(q) ||
        (h.quotationNumber && h.quotationNumber.toLowerCase().includes(q)) ||
        h.note.toLowerCase().includes(q)
    );
  }, [stockHistory, search]);

  const bulkPendingCount = useMemo(
    () => Object.values(bulkValues).filter((v) => v.trim() !== '' && Number.isFinite(Number(v))).length,
    [bulkValues]
  );

  const openStockModal = (item: BeltItem) => {
    setStockItem(item);
    setStockDeltaStr('');
    setStockNote('');
  };

  const submitStockModal = async (sign: 1 | -1) => {
    if (!stockItem) return;
    const raw = Number(stockDeltaStr);
    if (!Number.isFinite(raw) || raw <= 0) return;
    setSavingModal(true);
    try {
      await onQuickStockChange(
        stockItem,
        sign * raw,
        sign > 0 ? 'stock_in' : 'stock_adjust',
        stockNote.trim() || (sign > 0 ? `Added +${raw} pcs` : `Reduced -${raw} pcs`)
      );
      setStockItem(null);
    } finally {
      setSavingModal(false);
    }
  };

  const openEditModal = (item?: BeltItem) => {
    if (item) {
      setEditItem(item);
      setIsNewItem(false);
      setFormCat(item.category);
      setFormSize(item.size);
      setFormPrice(String(item.listPrice));
      setFormLowLevel(String(item.lowStockLevel));
      setFormItemDisc(item.itemDiscount !== undefined && item.itemDiscount !== null ? String(item.itemDiscount) : '');
      setFormNote(item.note || '');
    } else {
      setEditItem({
        id: '',
        category: validCat,
        size: '',
        sizeNum: 0,
        listPrice: 0,
        stockQty: 0,
        lowStockLevel: 5,
      });
      setIsNewItem(true);
      setFormCat(validCat);
      setFormSize(`${validCat} `);
      setFormPrice('');
      setFormLowLevel('5');
      setFormItemDisc('');
      setFormNote('');
    }
  };

  const submitEditModal = async () => {
    if (!editItem) return;
    const cat = formCat.trim().toUpperCase();
    const cleanSize = formSize.trim().toUpperCase().replace(/\s+/g, ' ');
    const price = Number(formPrice);
    if (!cat || !cleanSize || !Number.isFinite(price) || price < 0) return;
    const discParsed =
      formItemDisc.trim() !== '' && Number.isFinite(Number(formItemDisc))
        ? Math.max(0, Math.min(100, Number(formItemDisc)))
        : null;

    setSavingModal(true);
    try {
      const itemToSave: BeltItem = {
        id: isNewItem ? makeItemId(cat, cleanSize) : editItem.id,
        category: cat,
        size: cleanSize,
        sizeNum: parseSizeNumber(cleanSize),
        listPrice: price,
        stockQty: isNewItem ? 0 : editItem.stockQty,
        lowStockLevel: Math.max(0, Number(formLowLevel) || 0),
        itemDiscount: discParsed,
        note: formNote.trim() || undefined,
      };
      await onSaveItem(itemToSave, isNewItem);
      setEditItem(null);
    } finally {
      setSavingModal(false);
    }
  };

  const handleApplyBulk = async () => {
    const changes: Array<{ item: BeltItem; qtyToAdd: number }> = [];
    for (const item of catItems) {
      const raw = bulkValues[item.id];
      if (raw === undefined || raw.trim() === '') continue;
      const num = Number(raw);
      if (!Number.isFinite(num)) continue;
      if (bulkMode === 'add' && num === 0) continue;
      changes.push({ item, qtyToAdd: num });
    }
    if (changes.length === 0) return;
    setSavingBulk(true);
    try {
      await onBulkStockSave(changes, bulkMode);
      setBulkValues({});
    } finally {
      setSavingBulk(false);
    }
  };

  const totalUnits = useMemo(() => items.reduce((s, i) => s + Math.max(0, i.stockQty), 0), [items]);

  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-xs text-slate-500">Total Sizes</div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
            {items.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-xs text-slate-500">Stock Qty</div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatNumber(totalUnits, 0)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSubTab('low')}
          className="bg-white border border-slate-200 hover:border-amber-300 rounded-2xl p-3.5 text-left cursor-pointer transition-colors"
        >
          <div className="text-xs text-slate-500">Low Stock</div>
          <div className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 ${lowStockItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {lowStockItems.length}
          </div>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {(
          [
            ['items', 'Item Stock'],
            ['bulk', 'Bulk Entry'],
            ['low', `Low Stock (${lowStockItems.length})`],
            ['history', 'History'],
          ] as Array<[StockSubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex-1 cursor-pointer transition-colors ${
              subTab === id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Search + Category filter for Items/History/Bulk */}
      {(subTab === 'items' || subTab === 'history') && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={subTab === 'history' ? 'Search size or quotation no.' : 'Search size (e.g. B50)'}
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {subTab === 'items' && (
            <button
              type="button"
              onClick={() => openEditModal()}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          )}
        </div>
      )}

      {(subTab === 'items' || subTab === 'bulk') && !search.trim() && (
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCat(cat.id)}
              className={`min-h-[42px] px-4 rounded-xl text-sm font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                validCat === cat.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* ITEM STOCK LIST */}
      {subTab === 'items' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
          {filteredItems.map((item) => {
            const { discountPct, source } = resolveDiscount(item, categories);
            const netRate = calculateNetRate(item.listPrice, discountPct);
            const isLow = item.stockQty <= item.lowStockLevel;
            return (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-mono font-extrabold text-base text-slate-900">
                      {item.size}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      MRP {formatINR(item.listPrice, false)} · Disc {discountPct}% ({source}) · Net {formatINR(netRate)}
                    </span>
                  </div>
                  {item.note && (
                    <div className="text-xs text-amber-700 mt-0.5">{item.note}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openStockModal(item)}
                    className={`min-h-[40px] min-w-[76px] px-3 rounded-xl font-mono font-bold text-sm tabular-nums border cursor-pointer transition-colors ${
                      item.stockQty <= 0
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : isLow
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {item.stockQty} pcs
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    aria-label={`Edit ${item.size}`}
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredItems.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">No items match your filter.</div>
          )}
        </div>
      )}

      {/* BULK ENTRY GRID */}
      {subTab === 'bulk' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setBulkMode('add')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  bulkMode === 'add' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Add Qty (+)
              </button>
              <button
                type="button"
                onClick={() => setBulkMode('set')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  bulkMode === 'set' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Set Exact Qty (=)
              </button>
            </div>
            <button
              type="button"
              onClick={handleApplyBulk}
              disabled={bulkPendingCount === 0 || savingBulk}
              className="min-h-[42px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {savingBulk ? 'Saving…' : `Save ${bulkPendingCount} Entries`}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {catItems.map((item) => {
              const val = bulkValues[item.id] ?? '';
              const hasVal = val.trim() !== '';
              return (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border ${
                    hasVal ? 'bg-blue-50/70 border-blue-500' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1 mb-1.5">
                    <span className="font-mono font-bold text-sm text-slate-900">{item.size}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Now {item.stockQty}
                    </span>
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={val}
                    onChange={(e) =>
                      setBulkValues((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder={bulkMode === 'add' ? '+qty' : String(item.stockQty)}
                    className="w-full h-10 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LOW STOCK LIST */}
      {subTab === 'low' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
          {lowStockItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              All items are above their low-stock level.
            </div>
          ) : (
            lowStockItems.map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${
                      item.stockQty <= 0 ? 'text-red-600' : 'text-amber-600'
                    }`}
                  />
                  <div>
                    <div className="font-mono font-bold text-sm text-slate-900">{item.size}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      Low alert at ≤ {item.lowStockLevel} pcs · MRP {formatINR(item.listPrice, false)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openStockModal(item)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {item.stockQty} · +Add
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* STOCK HISTORY */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 space-y-2">
              <History className="w-7 h-7 mx-auto opacity-30" />
              <p>No stock movements recorded yet.</p>
            </div>
          ) : (
            filteredHistory.map((h) => {
              const isIn = h.qtyChange >= 0;
              return (
                <div key={h.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-slate-900">{h.size}</span>
                      <span className="text-xs font-semibold text-slate-600">
                        {REASON_LABELS[h.reason] || h.reason}
                      </span>
                      {h.quotationNumber && (
                        <span className="text-xs font-mono text-blue-700 font-semibold">
                          {h.quotationNumber}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {h.note} · {formatDateTime(h.date)}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className={`text-sm font-extrabold ${isIn ? 'text-emerald-700' : 'text-red-700'}`}>
                      {isIn ? `+${h.qtyChange}` : h.qtyChange}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {h.previousQty} → {h.newQty}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Quick Stock Add/Adjust Modal */}
      {stockItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setStockItem(null)}
        >
          <div
            className="sheet-enter bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl p-5 space-y-4 pb-safe shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold font-mono text-slate-900">{stockItem.size}</h3>
                <p className="text-xs text-slate-500 font-mono">Current stock: {stockItem.stockQty} pcs</p>
              </div>
              <button
                type="button"
                onClick={() => setStockItem(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              <input
                type="number"
                inputMode="numeric"
                min="1"
                autoFocus
                value={stockDeltaStr}
                onChange={(e) => setStockDeltaStr(e.target.value)}
                placeholder="Enter quantity"
                className="w-full h-12 px-4 rounded-xl border border-slate-300 font-mono text-lg font-bold text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 25, 50].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setStockDeltaStr(String(n))}
                    className="h-9 rounded-lg bg-slate-100 hover:bg-slate-200 font-mono text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    {n}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="Note / supplier (optional)"
                maxLength={200}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={savingModal || !stockDeltaStr || Number(stockDeltaStr) <= 0}
                onClick={() => submitStockModal(-1)}
                className="min-h-[48px] rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 font-bold text-sm disabled:opacity-40 cursor-pointer"
              >
                - Remove
              </button>
              <button
                type="button"
                disabled={savingModal || !stockDeltaStr || Number(stockDeltaStr) <= 0}
                onClick={() => submitStockModal(1)}
                className="min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm disabled:opacity-40 cursor-pointer"
              >
                + Add Stock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Item / Manual Price / Discount Modal */}
      {editItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditItem(null)}
        >
          <div
            className="sheet-enter bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4 pb-safe shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {isNewItem ? 'Add New Belt Item' : `Edit ${editItem.size}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Category</label>
                <select
                  value={formCat}
                  onChange={(e) => setFormCat(e.target.value)}
                  disabled={!isNewItem}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold disabled:bg-slate-100"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Size</label>
                <input
                  type="text"
                  value={formSize}
                  onChange={(e) => setFormSize(e.target.value)}
                  disabled={!isNewItem}
                  placeholder="e.g. B 105"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">List Price (₹)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={formPrice}
                  onChange={(e) => setFormPrice(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Low-Stock Level</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={formLowLevel}
                  onChange={(e) => setFormLowLevel(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold"
                />
              </div>
              <div className="col-span-2">
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Item Discount Override % (leave blank for category default)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.5"
                  value={formItemDisc}
                  onChange={(e) => setFormItemDisc(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold"
                />
              </div>
              <div className="col-span-2">
                <label className="text-xs font-semibold text-slate-600 block mb-1">Note (optional)</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  maxLength={200}
                  placeholder="Internal note"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={submitEditModal}
              disabled={savingModal}
              className="w-full min-h-[48px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {savingModal ? 'Saving…' : isNewItem ? 'Create Item' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
