import { useMemo, useState } from 'react';
import {
  Ban,
  Copy,
  Download,
  Edit3,
  FileText,
  MessageCircle,
  Search,
  X,
} from 'lucide-react';
import { FirmSettings, Quotation } from '../types';
import { buildWhatsAppUrl, downloadQuotationPDF } from '../lib/pdfExport';
import { formatDateTime, formatINR, formatNumber } from '../lib/pricing';

interface QuotationsViewProps {
  quotations: Quotation[];
  settings: FirmSettings;
  onEditQuotation: (q: Quotation) => void;
  onDuplicateQuotation: (q: Quotation) => void;
  onCancelQuotation: (q: Quotation) => Promise<void>;
}

export function QuotationsView({
  quotations,
  settings,
  onEditQuotation,
  onDuplicateQuotation,
  onCancelQuotation,
}: QuotationsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'saved' | 'cancelled'>('all');
  const [selected, setSelected] = useState<Quotation | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<Quotation | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((qt) => {
      if (statusFilter !== 'all' && qt.status !== statusFilter) return false;
      if (!q) return true;
      return (
        qt.number.toLowerCase().includes(q) ||
        qt.customerName.toLowerCase().includes(q) ||
        qt.customerMobile.toLowerCase().includes(q) ||
        qt.lines.some((l) => l.size.toLowerCase().includes(q))
      );
    });
  }, [quotations, search, statusFilter]);

  const handleConfirmCancel = async () => {
    if (!confirmCancel) return;
    setCancelling(true);
    try {
      await onCancelQuotation(confirmCancel);
      setConfirmCancel(null);
      setSelected(null);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotation no., customer, mobile, or belt size"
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
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl shrink-0">
          {(['all', 'saved', 'cancelled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500 space-y-2">
          <FileText className="w-8 h-8 mx-auto opacity-30" />
          <p className="text-sm font-semibold text-slate-700">No quotations found</p>
          <p className="text-xs">Saved quotations from Fast Billing will appear here.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((q) => {
            const totalQty = q.lines.reduce((s, l) => s + l.qty, 0);
            const isCancelled = q.status === 'cancelled';
            return (
              <div
                key={q.id}
                className={`bg-white border rounded-2xl p-4 space-y-3 ${
                  isCancelled ? 'border-red-200 bg-red-50/30' : 'border-slate-200'
                }`}
              >
                <div
                  className="flex items-start justify-between gap-3 cursor-pointer"
                  onClick={() => setSelected(q)}
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-mono font-extrabold text-base text-slate-900">
                        {q.number}
                      </span>
                      <span className="text-sm font-semibold text-slate-800 truncate">
                        {q.customerName || 'Cash / Counter Customer'}
                      </span>
                      {isCancelled && (
                        <span className="text-xs font-bold text-red-700">Cancelled</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono">
                      {formatDateTime(q.date)} · {q.lines.length} items · {totalQty} pcs
                      {q.customerMobile ? ` · ${q.customerMobile}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-mono font-extrabold text-lg tabular-nums ${isCancelled ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {formatINR(q.total)}
                    </div>
                    {q.gstEnabled && (
                      <div className="text-[11px] text-slate-400 font-mono">incl. GST {q.gstPct}%</div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => downloadQuotationPDF(q, settings)}
                    className="min-h-[38px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <a
                    href={buildWhatsAppUrl(q, settings)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => onDuplicateQuotation(q)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  {!isCancelled && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditQuotation(q)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-blue-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(q)}
                        className="min-h-[38px] px-3 rounded-lg border border-red-200 hover:bg-red-50 text-red-700 text-xs font-semibold flex items-center gap-1.5 ml-auto cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quotation Detail Modal (shows locked historical rates/discounts, no stock figures) */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="sheet-enter bg-white w-full sm:max-w-lg max-h-[86vh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden pb-safe shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold font-mono text-slate-900">
                  {selected.number}
                  {selected.status === 'cancelled' && (
                    <span className="ml-2 text-xs font-sans font-bold text-red-700">Cancelled</span>
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {selected.customerName || 'Cash / Counter'} · {formatDateTime(selected.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
              {selected.lines.map((l, idx) => (
                <div key={`${l.itemId}_${idx}`} className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {l.size} <span className="text-slate-500 font-normal">× {l.qty}</span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      List {formatINR(l.listPrice)} · Disc {formatNumber(l.discountPct, l.discountPct % 1 === 0 ? 0 : 2)}% · Net {formatINR(l.netRate)}
                    </div>
                  </div>
                  <div className="font-mono font-bold tabular-nums text-slate-900">
                    {formatINR(l.amount)}
                  </div>
                </div>
              ))}
            </div>
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-1.5">
              {selected.gstEnabled && (
                <>
                  <div className="flex justify-between text-xs text-slate-600 font-mono tabular-nums">
                    <span>Subtotal</span>
                    <span>{formatINR(selected.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 font-mono tabular-nums">
                    <span>GST ({selected.gstPct}%)</span>
                    <span>{formatINR(selected.gstAmount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between items-baseline">
                <span className="text-sm font-bold text-slate-700">Total</span>
                <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
                  {formatINR(selected.total)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel confirmation dialog */}
      {confirmCancel && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setConfirmCancel(null)}
        >
          <div
            className="sheet-enter bg-white max-w-sm w-full rounded-2xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">Cancel {confirmCancel.number}?</h3>
            <p className="text-sm text-slate-600">
              All {confirmCancel.lines.reduce((s, l) => s + l.qty, 0)} pcs on this quotation will be returned back to stock. Cancelled quotations cannot be edited or re-cancelled.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCancel(null)}
                className="min-h-[46px] rounded-xl border border-slate-200 font-semibold text-sm text-slate-700 cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="min-h-[46px] rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {cancelling ? 'Cancelling…' : 'Cancel & Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
