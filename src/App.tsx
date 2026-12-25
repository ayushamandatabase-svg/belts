import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Boxes,
  Calculator,
  FileText,
  FileUp,
  Loader2,
  Settings,
} from 'lucide-react';
import {
  AppTab,
  BeltItem,
  Category,
  FirmSettings,
  Quotation,
  QuotationLine,
  RateDiffRow,
  StockHistoryEntry,
} from './types';
import { auth } from './lib/firebase';
import {
  adjustItemStock,
  applyRateUpdates,
  bulkAddStock,
  cancelQuotationAtomic,
  createQuotationAtomic,
  DEFAULT_SETTINGS,
  loadOrSeedWorkspace,
  saveCategory,
  saveItem,
  saveSettings,
  updateQuotationAtomic,
} from './lib/db';
import { makeItemId } from './data/hindonPriceList';
import { parseSizeNumber, sortItems } from './lib/pricing';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { CartEntry, FastBillingView } from './components/FastBillingView';
import { StockView } from './components/StockView';
import { QuotationsView } from './components/QuotationsView';
import { RateUpdateView } from './components/RateUpdateView';
import { SettingsView } from './components/SettingsView';
import { QuotationSuccessSheet } from './components/QuotationSuccessSheet';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Calculator }> = [
  { id: 'bill', label: 'Bill', icon: Calculator },
  { id: 'stock', label: 'Stock', icon: Boxes },
  { id: 'quotes', label: 'Quotes', icon: FileText },
  { id: 'rates', label: 'Rates', icon: FileUp },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('bill');
  const [settings, setSettings] = useState<FirmSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<BeltItem[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [stockHistory, setStockHistory] = useState<StockHistoryEntry[]>([]);

  // Active billing cart (preserved while switching tabs!)
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [savingQuote, setSavingQuote] = useState(false);
  const [lastSavedQuote, setLastSavedQuote] = useState<{ quote: Quotation; isEdit: boolean } | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'err' } | null>(null);

  const showToast = (message: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((cur) => (cur?.message === message ? null : cur));
    }, 3200);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    setLoadingData(true);
    setLoadError(null);
    loadOrSeedWorkspace(user.uid)
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        setCategories(data.categories);
        setItems(data.items);
        setQuotations(data.quotations);
        setStockHistory(data.stockHistory);
        if (data.justSeeded) {
          showToast('Imported 600 Hindon V-Belt sizes from price list');
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load workspace.');
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const mergeUpdatedItems = (updatedList: BeltItem[]) => {
    if (updatedList.length === 0) return;
    const map = new Map(updatedList.map((u) => [u.id, u]));
    setItems((prev) => prev.map((it) => map.get(it.id) || it));
    setCart((prev) =>
      prev.map((c) => {
        const updated = map.get(c.item.id);
        return updated ? { ...c, item: updated } : c;
      })
    );
  };

  const handleSaveQuotation = async (payload: {
    customerName: string;
    customerMobile: string;
    lines: QuotationLine[];
    subtotal: number;
    gstEnabled: boolean;
    gstPct: number;
    gstAmount: number;
    total: number;
  }) => {
    if (!user) return;
    setSavingQuote(true);
    try {
      if (editingQuote) {
        const res = await updateQuotationAtomic(user.uid, editingQuote, payload);
        setQuotations((prev) =>
          prev.map((q) => (q.id === res.quotation.id ? res.quotation : q))
        );
        mergeUpdatedItems(res.updatedItems);
        setStockHistory((prev) => [...res.historyEntries, ...prev]);
        setLastSavedQuote({ quote: res.quotation, isEdit: true });
        setEditingQuote(null);
      } else {
        const res = await createQuotationAtomic(user.uid, payload);
        setSettings((prev) => ({ ...prev, nextQuotationSeq: res.nextSeq }));
        setQuotations((prev) => [res.quotation, ...prev]);
        mergeUpdatedItems(res.updatedItems);
        setStockHistory((prev) => [...res.historyEntries, ...prev]);
        setLastSavedQuote({ quote: res.quotation, isEdit: false });
      }
      setCart([]);
      setCustomerName('');
      setCustomerMobile('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save quotation', 'err');
    } finally {
      setSavingQuote(false);
    }
  };

  const handleEditQuotation = (q: Quotation) => {
    const itemMap = new Map(items.map((it) => [it.id, it]));
    const restoredCart: CartEntry[] = q.lines.map((l) => ({
      item: itemMap.get(l.itemId) || {
        id: l.itemId,
        category: l.category,
        size: l.size,
        sizeNum: parseSizeNumber(l.size),
        listPrice: l.listPrice,
        stockQty: 0,
        lowStockLevel: 5,
      },
      qty: l.qty,
      lineDiscountOverride: l.discountPct,
    }));
    setCart(restoredCart);
    setCustomerName(q.customerName);
    setCustomerMobile(q.customerMobile);
    setEditingQuote(q);
    setActiveTab('bill');
  };

  const handleDuplicateQuotation = (q: Quotation) => {
    const itemMap = new Map(items.map((it) => [it.id, it]));
    const restoredCart: CartEntry[] = q.lines.map((l) => ({
      item: itemMap.get(l.itemId) || {
        id: l.itemId,
        category: l.category,
        size: l.size,
        sizeNum: parseSizeNumber(l.size),
        listPrice: l.listPrice,
        stockQty: 0,
        lowStockLevel: 5,
      },
      qty: l.qty,
      lineDiscountOverride: l.discountSource === 'line' ? l.discountPct : null,
    }));
    setEditingQuote(null);
    setCart(restoredCart);
    setCustomerName(q.customerName);
    setCustomerMobile(q.customerMobile);
    setActiveTab('bill');
    showToast(`Copied items from ${q.number}`);
  };

  const handleCancelQuotation = async (q: Quotation) => {
    if (!user) return;
    try {
      const res = await cancelQuotationAtomic(user.uid, q);
      setQuotations((prev) =>
        prev.map((x) => (x.id === res.cancelledQuote.id ? res.cancelledQuote : x))
      );
      mergeUpdatedItems(res.updatedItems);
      setStockHistory((prev) => [...res.historyEntries, ...prev]);
      showToast(`${q.number} cancelled and stock returned`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel quotation', 'err');
    }
  };

  const handleQuickStockChange = async (
    item: BeltItem,
    delta: number,
    reason: 'stock_in' | 'stock_adjust',
    note: string
  ) => {
    if (!user) return;
    try {
      const res = await adjustItemStock(user.uid, item, delta, reason, note);
      mergeUpdatedItems([res.updatedItem]);
      setStockHistory((prev) => [res.historyEntry, ...prev]);
      showToast(`${item.size} stock updated to ${res.updatedItem.stockQty}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update stock', 'err');
    }
  };

  const handleBulkStockSave = async (
    changes: Array<{ item: BeltItem; qtyToAdd: number }>,
    mode: 'add' | 'set'
  ) => {
    if (!user) return;
    try {
      const res = await bulkAddStock(user.uid, changes, mode);
      mergeUpdatedItems(res.updatedItems);
      setStockHistory((prev) => [...res.historyEntries, ...prev]);
      showToast(`Updated stock for ${res.updatedItems.length} items`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk update failed', 'err');
    }
  };

  const handleSaveItem = async (item: BeltItem, isNew: boolean) => {
    if (!user) return;
    try {
      await saveItem(user.uid, item, isNew);
      setItems((prev) => {
        const next = isNew
          ? [...prev.filter((p) => p.id !== item.id), item]
          : prev.map((p) => (p.id === item.id ? item : p));
        return sortItems(next);
      });
      if (!isNew) mergeUpdatedItems([item]);
      showToast(isNew ? `Added ${item.size}` : `Updated ${item.size}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save item', 'err');
    }
  };

  const handleApplyRates = async (rows: RateDiffRow[], newLabel?: string) => {
    if (!user) return;
    try {
      const res = await applyRateUpdates(user.uid, rows, categories, newLabel);
      if (res.newCategories.length > 0) {
        setCategories((prev) => [...prev, ...res.newCategories].sort((a, b) => a.sortOrder - b.sortOrder));
      }
      const selected = rows.filter(
        (r) => r.selected && (r.status === 'changed' || r.status === 'new') && r.newPrice !== null
      );
      setItems((prev) => {
        const map = new Map(prev.map((i) => [i.id, i]));
        for (const r of selected) {
          if (r.status === 'changed' && r.itemId && r.newPrice !== null) {
            const old = map.get(r.itemId);
            if (old) map.set(r.itemId, { ...old, listPrice: r.newPrice });
          } else if (r.status === 'new' && r.newPrice !== null) {
            const cat = r.category.trim().toUpperCase();
            const id = makeItemId(cat, r.size);
            map.set(id, {
              id,
              category: cat,
              size: r.size,
              sizeNum: parseSizeNumber(r.size),
              listPrice: r.newPrice,
              stockQty: 0,
              lowStockLevel: 5,
            });
          }
        }
        return sortItems([...map.values()]);
      });
      if (newLabel) setSettings((prev) => ({ ...prev, priceListLabel: newLabel }));
      showToast(`Updated ${res.updatedCount} prices, added ${res.addedCount} new sizes`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to apply rate updates', 'err');
    }
  };

  const handleManualPriceUpdate = async (item: BeltItem, newPrice: number) => {
    if (!user) return;
    const updated = { ...item, listPrice: newPrice };
    await handleSaveItem(updated, false);
  };

  const handleSaveSettings = async (next: FirmSettings) => {
    if (!user) return;
    try {
      const saved = await saveSettings(user.uid, next);
      setSettings(saved);
      showToast('Settings saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings', 'err');
    }
  };

  const handleSaveCategory = async (cat: Category, isNew: boolean) => {
    if (!user) return;
    try {
      await saveCategory(user.uid, cat, isNew);
      setCategories((prev) => {
        const next = isNew ? [...prev, cat] : prev.map((c) => (c.id === cat.id ? cat : c));
        return next.sort((a, b) => a.sortOrder - b.sortOrder);
      });
      showToast(isNew ? `Added category ${cat.name}` : `${cat.name} default discount set to ${cat.defaultDiscount}%`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category', 'err');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-slate-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (loadingData) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <Loader2 className="w-8 h-8 text-blue-700 animate-spin" />
        <h2 className="text-base font-bold text-slate-900">Loading MD SALES CORPORATION</h2>
        <p className="text-xs text-slate-500 max-w-xs">
          Syncing Hindon V-belt price list, live stock, and quotation history…
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
          <h2 className="text-base font-bold text-slate-900">Database error</h2>
          <p className="text-xs text-slate-600 break-words">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900">
      {/* Top Bar (Clean 3-zone contract on desktop, compact 52px header on mobile) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('bill')}
            className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {settings.firmName || 'MD SALES CORPORATION'}
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-600">
            {NAV_ITEMS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 ${
                  activeTab === id
                    ? 'text-blue-700 border-blue-700'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0 flex items-center">
            <button
              type="button"
              onClick={() => {
                setEditingQuote(null);
                setCart([]);
                setCustomerName('');
                setCustomerMobile('');
                setActiveTab('bill');
              }}
              className="min-h-[36px] px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              New Bill
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-4">
        {activeTab === 'bill' && (
          <FastBillingView
            categories={categories}
            items={items}
            settings={settings}
            cart={cart}
            setCart={setCart}
            customerName={customerName}
            setCustomerName={setCustomerName}
            customerMobile={customerMobile}
            setCustomerMobile={setCustomerMobile}
            editingQuote={editingQuote}
            onCancelEdit={() => {
              setEditingQuote(null);
              setCart([]);
              setCustomerName('');
              setCustomerMobile('');
            }}
            onSaveQuotation={handleSaveQuotation}
            saving={savingQuote}
          />
        )}

        {activeTab === 'stock' && (
          <StockView
            categories={categories}
            items={items}
            stockHistory={stockHistory}
            onQuickStockChange={handleQuickStockChange}
            onBulkStockSave={handleBulkStockSave}
            onSaveItem={handleSaveItem}
          />
        )}

        {activeTab === 'quotes' && (
          <QuotationsView
            quotations={quotations}
            settings={settings}
            onEditQuotation={handleEditQuotation}
            onDuplicateQuotation={handleDuplicateQuotation}
            onCancelQuotation={handleCancelQuotation}
          />
        )}

        {activeTab === 'rates' && (
          <RateUpdateView
            categories={categories}
            items={items}
            priceListLabel={settings.priceListLabel}
            onApplyRates={handleApplyRates}
            onManualPriceUpdate={handleManualPriceUpdate}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            categories={categories}
            items={items}
            quotations={quotations}
            userEmail={user.email || ''}
            onSaveSettings={handleSaveSettings}
            onSaveCategory={handleSaveCategory}
            onSignOut={() => signOut(auth)}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (5 thumb-friendly tabs, 64px height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 2} />
                <span className="text-[11px] font-bold leading-none mt-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Post-save Quotation Success Sheet */}
      <QuotationSuccessSheet
        quotation={lastSavedQuote?.quote || null}
        settings={settings}
        isEdit={lastSavedQuote?.isEdit}
        onClose={() => setLastSavedQuote(null)}
        onNewBill={() => {
          setLastSavedQuote(null);
          setActiveTab('bill');
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-bold whitespace-nowrap pointer-events-none max-w-[90vw] truncate bg-slate-900 text-white">
          {toast.tone === 'err' ? `Error: ${toast.message}` : toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
