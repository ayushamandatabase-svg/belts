import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileUp,
  Loader2,
  Search,
  Upload,
} from 'lucide-react';
import { BeltItem, Category, ExtractedRateRow, RateDiffRow } from '../types';
import { formatINR, matchesBeltSearch, normalizeSizeKey, round2 } from '../lib/pricing';

interface RateUpdateViewProps {
  categories: Category[];
  items: BeltItem[];
  priceListLabel: string;
  onApplyRates: (rows: RateDiffRow[], newLabel?: string) => Promise<void>;
  onManualPriceUpdate: (item: BeltItem, newPrice: number) => Promise<void>;
}

type DiffFilter = 'actionable' | 'changed' | 'new' | 'missing' | 'unreadable' | 'unchanged';

export function RateUpdateView({
  categories,
  items,
  priceListLabel,
  onApplyRates,
  onManualPriceUpdate,
}: RateUpdateViewProps) {
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extractedTitle, setExtractedTitle] = useState('');
  const [diffRows, setDiffRows] = useState<RateDiffRow[] | null>(null);
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('actionable');
  const [applying, setApplying] = useState(false);

  // Manual quick editor state
  const [manualSearch, setManualSearch] = useState('');
  const [manualCat, setManualCat] = useState(categories[0]?.id || 'A');
  const [manualDrafts, setManualDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const buildDiff = (extracted: ExtractedRateRow[]): RateDiffRow[] => {
    const existingByKey = new Map<string, BeltItem>();
    for (const it of items) existingByKey.set(normalizeSizeKey(it.size), it);

    const seenKeys = new Set<string>();
    const rows: RateDiffRow[] = [];

    for (const ex of extracted) {
      const key = normalizeSizeKey(ex.size);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);

      const existing = existingByKey.get(key);
      if (ex.price === null || ex.unclear) {
        rows.push({
          key,
          itemId: existing?.id ?? null,
          category: ex.category,
          size: existing?.size ?? ex.size,
          oldPrice: existing?.listPrice ?? null,
          newPrice: ex.price,
          status: 'unreadable',
          unclear: true,
          rawText: ex.rawText,
          selected: false,
        });
      } else if (!existing) {
        rows.push({
          key,
          itemId: null,
          category: ex.category,
          size: ex.size,
          oldPrice: null,
          newPrice: round2(ex.price),
          status: 'new',
          selected: true,
        });
      } else if (round2(existing.listPrice) !== round2(ex.price)) {
        rows.push({
          key,
          itemId: existing.id,
          category: existing.category,
          size: existing.size,
          oldPrice: existing.listPrice,
          newPrice: round2(ex.price),
          status: 'changed',
          selected: true,
        });
      } else {
        rows.push({
          key,
          itemId: existing.id,
          category: existing.category,
          size: existing.size,
          oldPrice: existing.listPrice,
          newPrice: round2(ex.price),
          status: 'unchanged',
          selected: false,
        });
      }
    }

    // Missing items (in DB but absent from uploaded PDF) — NEVER deleted!
    for (const it of items) {
      const key = normalizeSizeKey(it.size);
      if (!seenKeys.has(key)) {
        rows.push({
          key,
          itemId: it.id,
          category: it.category,
          size: it.size,
          oldPrice: it.listPrice,
          newPrice: null,
          status: 'missing',
          selected: false,
        });
      }
    }

    return rows;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    setDiffRows(null);

    if (file.size > 3 * 1024 * 1024) {
      setError('File must be under 3 MB for upload. Please compress the PDF and try again.');
      return;
    }

    setExtracting(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/extract-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: base64,
          mimeType: file.type || 'application/pdf',
          fileName: file.name,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok || !data) {
        const fallback =
          res.status === 413
            ? 'File is too large. Please upload a PDF under 3 MB.'
            : res.status === 504
            ? 'Reading the PDF timed out. Try a smaller file or fewer pages.'
            : 'Could not extract prices from file.';
        throw new Error(data?.error || fallback);
      }

      setExtractedTitle(data.priceListTitle || file.name.replace(/\.[^.]+$/, ''));
      setDiffRows(buildDiff(data.items || []));
      setDiffFilter('actionable');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract price list.');
    } finally {
      setExtracting(false);
    }
  };

  const counts = useMemo(() => {
    const c = { changed: 0, new: 0, missing: 0, unreadable: 0, unchanged: 0, selected: 0 };
    if (!diffRows) return c;
    for (const r of diffRows) {
      c[r.status] += 1;
      if (r.selected) c.selected += 1;
    }
    return c;
  }, [diffRows]);

  const shownDiff = useMemo(() => {
    if (!diffRows) return [];
    if (diffFilter === 'actionable') {
      return diffRows.filter((r) => r.status !== 'unchanged');
    }
    return diffRows.filter((r) => r.status === diffFilter);
  }, [diffRows, diffFilter]);

  const toggleRow = (key: string) => {
    setDiffRows((prev) =>
      prev
        ? prev.map((r) =>
            r.key === key && (r.status === 'changed' || r.status === 'new')
              ? { ...r, selected: !r.selected }
              : r
          )
        : prev
    );
  };

  const updateUnreadablePrice = (key: string, val: string) => {
    setDiffRows((prev) =>
      prev
        ? prev.map((r) => {
            if (r.key !== key) return r;
            const num = Number(val);
            if (val.trim() === '' || !Number.isFinite(num) || num < 0) {
              return { ...r, newPrice: null, selected: false };
            }
            const status = r.itemId
              ? round2(r.oldPrice ?? -1) === round2(num)
                ? 'unchanged'
                : 'changed'
              : 'new';
            return { ...r, newPrice: round2(num), status, selected: status !== 'unchanged', unclear: false };
          })
        : prev
    );
  };

  const handleConfirmApply = async () => {
    if (!diffRows || counts.selected === 0) return;
    setApplying(true);
    try {
      await onApplyRates(diffRows, extractedTitle || undefined);
      setDiffRows(null);
      setExtractedTitle('');
    } finally {
      setApplying(false);
    }
  };

  const validCat = categories.some((c) => c.id === manualCat) ? manualCat : categories[0]?.id || 'A';
  const manualItems = useMemo(() => {
    if (manualSearch.trim()) return items.filter((i) => matchesBeltSearch(i, manualSearch)).slice(0, 60);
    return items.filter((i) => i.category.toUpperCase() === validCat.toUpperCase());
  }, [items, manualSearch, validCat]);

  const handleSaveManual = async (item: BeltItem) => {
    const raw = manualDrafts[item.id];
    if (raw === undefined || raw.trim() === '') return;
    const price = Number(raw);
    if (!Number.isFinite(price) || price < 0) return;
    setSavingId(item.id);
    try {
      await onManualPriceUpdate(item, round2(price));
      setManualDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* PDF Upload Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Update Rates from PDF</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active list: {priceListLabel}
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={extracting}
          className="w-full min-h-[104px] rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50 hover:bg-blue-50/40 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer transition-colors disabled:opacity-60"
        >
          {extracting ? (
            <>
              <Loader2 className="w-7 h-7 text-blue-700 animate-spin" />
              <span className="text-sm font-bold text-slate-800">Reading all sizes and prices…</span>
              <span className="text-xs text-slate-500">This may take 15–40 seconds for multi-page PDFs</span>
            </>
          ) : (
            <>
              <FileUp className="w-7 h-7 text-blue-700" />
              <span className="text-sm font-bold text-slate-900">Tap to upload Price List PDF or Photo</span>
              <span className="text-xs text-slate-500">
                Preview every change first. Stock, discounts, and old quotations are never altered.
              </span>
            </>
          )}
        </button>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Preview Diff Before Applying */}
      {diffRows && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden space-y-0">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Preview: {extractedTitle || 'Uploaded Price List'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {counts.changed} changed · {counts.new} new · {counts.missing} missing (kept) · {counts.unreadable} unclear · {counts.unchanged} unchanged
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDiffRows(null)}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleConfirmApply}
                disabled={counts.selected === 0 || applying}
                className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {applying ? 'Applying…' : `Apply ${counts.selected} Updates`}
              </button>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                ['actionable', 'Review'],
                ['changed', `Changed (${counts.changed})`],
                ['new', `New (${counts.new})`],
                ['unreadable', `Unclear (${counts.unreadable})`],
                ['missing', `Missing (${counts.missing})`],
                ['unchanged', `Unchanged (${counts.unchanged})`],
              ] as Array<[DiffFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDiffFilter(id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  diffFilter === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-[440px] overflow-y-auto divide-y divide-slate-100">
            {shownDiff.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Nothing in this group.</div>
            ) : (
              shownDiff.map((row) => (
                <div key={row.key} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {(row.status === 'changed' || row.status === 'new') ? (
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={() => toggleRow(row.key)}
                        className="w-5 h-5 accent-blue-700 shrink-0 cursor-pointer"
                      />
                    ) : (
                      <div className="w-5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900">{row.size}</span>
                        <span
                          className={`text-xs font-bold capitalize ${
                            row.status === 'changed'
                              ? 'text-blue-700'
                              : row.status === 'new'
                              ? 'text-emerald-700'
                              : row.status === 'unreadable'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {row.status === 'missing' ? 'missing (kept)' : row.status}
                        </span>
                      </div>
                      {row.rawText && (
                        <div className="text-xs text-amber-700 font-mono truncate">Raw: {row.rawText}</div>
                      )}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums text-xs sm:text-sm shrink-0 flex items-center gap-2">
                    {row.oldPrice !== null && (
                      <span className="text-slate-400 line-through">{formatINR(row.oldPrice, false)}</span>
                    )}
                    {row.status === 'unreadable' ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        placeholder="Enter ₹"
                        defaultValue={row.newPrice ?? ''}
                        onBlur={(e) => updateUnreadablePrice(row.key, e.target.value)}
                        className="w-24 h-9 px-2 rounded-lg border border-amber-400 bg-amber-50 text-right font-mono text-xs font-bold text-slate-900"
                      />
                    ) : row.newPrice !== null ? (
                      <span className="font-bold text-slate-900">{formatINR(row.newPrice, false)}</span>
                    ) : (
                      <span className="text-slate-400">Kept</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Manual Price Editor */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <h3 className="text-base font-bold text-slate-900">Manual Price Edit</h3>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualSearch}
                onChange={(e) => setManualSearch(e.target.value)}
                placeholder="Search size to edit list price (e.g. B600)"
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
            {!manualSearch.trim() && (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setManualCat(c.id)}
                    className={`min-h-[44px] px-3.5 rounded-xl text-sm font-bold border cursor-pointer ${
                      validCat === c.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
          {manualItems.map((item) => {
            const draft = manualDrafts[item.id] ?? '';
            const changed = draft.trim() !== '' && Number(draft) !== item.listPrice;
            return (
              <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-sm text-slate-900">{item.size}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    Current: {formatINR(item.listPrice)}
                    {item.note ? ` · ${item.note}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={draft}
                    onChange={(e) =>
                      setManualDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder={String(item.listPrice)}
                    className="w-24 h-10 px-2.5 rounded-lg border border-slate-300 text-right font-mono text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    disabled={!changed || savingId === item.id}
                    onClick={() => handleSaveManual(item)}
                    className="min-w-[40px] h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-30 text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
