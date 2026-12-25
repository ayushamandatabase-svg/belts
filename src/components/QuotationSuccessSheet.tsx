import { CheckCircle2, Copy, Download, MessageCircle, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { FirmSettings, Quotation } from '../types';
import { buildWhatsAppText, buildWhatsAppUrl, downloadQuotationPDF } from '../lib/pdfExport';
import { formatINR } from '../lib/pricing';

interface QuotationSuccessSheetProps {
  quotation: Quotation | null;
  settings: FirmSettings;
  isEdit?: boolean;
  onClose: () => void;
  onNewBill: () => void;
}

export function QuotationSuccessSheet({
  quotation,
  settings,
  isEdit,
  onClose,
  onNewBill,
}: QuotationSuccessSheetProps) {
  const [copied, setCopied] = useState(false);

  if (!quotation) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppText(quotation, settings));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="sheet-enter bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-5 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {isEdit ? 'Quotation Updated' : 'Quotation Saved'}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {quotation.number} · {quotation.lines.length} items · Stock adjusted
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Customer</div>
            <div className="text-sm font-bold text-slate-900">
              {quotation.customerName || 'Cash / Counter Customer'}
            </div>
            {quotation.customerMobile && (
              <div className="text-xs text-slate-500 font-mono">{quotation.customerMobile}</div>
            )}
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">Total</div>
            <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
              {formatINR(quotation.total)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => downloadQuotationPDF(quotation, settings)}
            className="min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>

          <a
            href={buildWhatsAppUrl(quotation, settings)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            Share WhatsApp
          </a>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied' : 'Copy Text'}
          </button>
          <button
            type="button"
            onClick={onNewBill}
            className="min-h-[44px] px-4 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Bill
          </button>
        </div>
      </div>
    </div>
  );
}
