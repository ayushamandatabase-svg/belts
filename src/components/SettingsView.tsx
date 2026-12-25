import { useEffect, useState } from 'react';
import { Download, LogOut, Plus, Save } from 'lucide-react';
import { BeltItem, Category, FirmSettings, Quotation } from '../types';
import {
  exportFullBackupExcel,
  exportItemsExcel,
  exportQuotationsExcel,
} from '../lib/excelExport';
import { formatINR } from '../lib/pricing';

interface SettingsViewProps {
  settings: FirmSettings;
  categories: Category[];
  items: BeltItem[];
  quotations: Quotation[];
  userEmail: string;
  onSaveSettings: (next: FirmSettings) => Promise<void>;
  onSaveCategory: (cat: Category, isNew: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  settings,
  categories,
  items,
  quotations,
  userEmail,
  onSaveSettings,
  onSaveCategory,
  onSignOut,
}: SettingsViewProps) {
  const [firmName, setFirmName] = useState(settings.firmName);
  const [address, setAddress] = useState(settings.address);
  const [mobile, setMobile] = useState(settings.mobile);
  const [gstin, setGstin] = useState(settings.gstin);
  const [gstEnabled, setGstEnabled] = useState(settings.gstEnabled);
  const [gstPct, setGstPct] = useState(String(settings.gstPct));
  const [savingFirm, setSavingFirm] = useState(false);

  const [catDrafts, setCatDrafts] = useState<Record<string, string>>({});
  const [newCatName, setNewCatName] = useState('');
  const [newCatDisc, setNewCatDisc] = useState('65');

  useEffect(() => {
    setFirmName(settings.firmName);
    setAddress(settings.address);
    setMobile(settings.mobile);
    setGstin(settings.gstin);
    setGstEnabled(settings.gstEnabled);
    setGstPct(String(settings.gstPct));
  }, [settings]);

  const handleSaveFirm = async () => {
    setSavingFirm(true);
    try {
      await onSaveSettings({
        ...settings,
        firmName: firmName.trim() || 'MD SALES CORPORATION',
        address: address.trim(),
        mobile: mobile.trim(),
        gstin: gstin.trim().toUpperCase(),
        gstEnabled,
        gstPct: Math.max(0, Math.min(100, Number(gstPct) || 0)),
      });
    } finally {
      setSavingFirm(false);
    }
  };

  const handleUpdateCatDisc = async (cat: Category) => {
    const raw = catDrafts[cat.id];
    const disc = raw !== undefined ? Number(raw) : cat.defaultDiscount;
    if (!Number.isFinite(disc) || disc < 0 || disc > 100) return;
    await onSaveCategory({ ...cat, defaultDiscount: disc }, false);
    setCatDrafts((prev) => {
      const next = { ...prev };
      delete next[cat.id];
      return next;
    });
  };

  const handleAddCategory = async () => {
    const clean = newCatName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return;
    if (categories.some((c) => c.id === clean)) return;
    const disc = Math.max(0, Math.min(100, Number(newCatDisc) || 0));
    const maxOrder = categories.reduce((m, c) => Math.max(m, c.sortOrder), 0);
    await onSaveCategory(
      { id: clean, name: clean, defaultDiscount: disc, sortOrder: maxOrder + 1 },
      true
    );
    setNewCatName('');
    setNewCatDisc('65');
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8 max-w-3xl">
      {/* Category Default Discounts */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Category Default Discounts</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Priority: quotation line edit &gt; item discount &gt; category default. Example: B 50 (₹682) at 65% = {formatINR(682 * 0.35)}.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {categories.map((cat) => {
            const val = catDrafts[cat.id] ?? String(cat.defaultDiscount);
            const dirty = catDrafts[cat.id] !== undefined && Number(catDrafts[cat.id]) !== cat.defaultDiscount;
            return (
              <div key={cat.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono font-extrabold text-base text-slate-900">{cat.name} BELT</span>
                  <span className="text-xs text-slate-500 ml-2">
                    {items.filter((i) => i.category === cat.id).length} sizes
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="100"
                      step="0.5"
                      value={val}
                      onChange={(e) =>
                        setCatDrafts((prev) => ({ ...prev, [cat.id]: e.target.value }))
                      }
                      className="w-20 h-10 pl-2.5 pr-6 rounded-lg border border-slate-300 text-right font-mono text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">%</span>
                  </div>
                  <button
                    type="button"
                    disabled={!dirty}
                    onClick={() => handleUpdateCatDisc(cat)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-30 text-white text-xs font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 flex flex-wrap sm:flex-nowrap items-end gap-2.5">
          <div className="flex-1 min-w-[120px]">
            <label className="text-xs font-semibold text-slate-600 block mb-1">Add Category</label>
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="e.g. SPZ, SPA, E"
              maxLength={20}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold uppercase focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="w-24">
            <label className="text-xs font-semibold text-slate-600 block mb-1">Disc %</label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              value={newCatDisc}
              onChange={(e) => setNewCatDisc(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold text-right focus:outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={handleAddCategory}
            disabled={!newCatName.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </section>

      {/* Firm Details & GST */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Firm Details & GST</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-600 block mb-1">Firm Name</label>
            <input
              type="text"
              value={firmName}
              onChange={(e) => setFirmName(e.target.value)}
              maxLength={120}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-600 block mb-1">Address</label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
              maxLength={400}
              placeholder="Shop address, city, PIN"
              className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Mobile</label>
            <input
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              maxLength={30}
              placeholder="98XXXXXXXX"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">GSTIN</label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              maxLength={30}
              placeholder="Optional"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm uppercase focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-3 cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={gstEnabled}
              onChange={(e) => setGstEnabled(e.target.checked)}
              className="w-5 h-5 accent-blue-700"
            />
            <span className="text-sm font-semibold text-slate-800">Enable GST on quotations</span>
          </label>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">GST %</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              value={gstPct}
              onChange={(e) => setGstPct(e.target.value)}
              disabled={!gstEnabled}
              className="w-20 h-10 px-2.5 rounded-lg border border-slate-300 font-mono text-sm font-bold text-right disabled:bg-slate-100"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveFirm}
          disabled={savingFirm}
          className="min-h-[48px] px-6 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {savingFirm ? 'Saving…' : 'Save Settings'}
        </button>
      </section>

      {/* Export Data */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">Export Excel & CSV</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => exportItemsExcel(items, categories, 'xlsx')}
            className="min-h-[46px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Items & Stock (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportItemsExcel(items, categories, 'csv')}
            className="min-h-[46px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Items & Stock (.csv)
          </button>
          <button
            type="button"
            onClick={() => exportQuotationsExcel(quotations, 'xlsx')}
            className="min-h-[46px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Quotations (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportFullBackupExcel(items, categories, quotations)}
            className="min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Full Backup (.xlsx)
          </button>
        </div>
      </section>

      {/* Account */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-slate-500">Signed in as</div>
          <div className="text-sm font-semibold text-slate-900 truncate">{userEmail}</div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[44px] px-4 rounded-xl border border-red-200 hover:bg-red-50 text-red-700 text-sm font-semibold flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </section>
    </div>
  );
}
