export interface Category {
  id: string;
  name: string;
  defaultDiscount: number;
  sortOrder: number;
}

export interface BeltItem {
  id: string; // e.g., "A_53", "B_100"
  category: string; // e.g., "A", "B", "C", "D"
  size: string; // e.g., "A 53"
  sizeNum: number; // numeric part for sorting e.g. 53
  listPrice: number;
  stockQty: number;
  lowStockLevel: number;
  itemDiscount?: number | null; // optional override discount %
  note?: string; // e.g. "Unclear in scan — please verify"
  updatedAt?: string;
}

export interface QuotationLine {
  itemId: string;
  category: string;
  size: string;
  qty: number;
  listPrice: number;
  discountPct: number;
  discountSource: 'line' | 'item' | 'category';
  netRate: number;
  amount: number;
}

export type QuotationStatus = 'saved' | 'cancelled';

export interface Quotation {
  id: string;
  number: string; // e.g. "Q-0001"
  seq: number;
  date: string; // ISO date string
  customerName: string;
  customerMobile: string;
  lines: QuotationLine[];
  subtotal: number;
  gstEnabled: boolean;
  gstPct: number;
  gstAmount: number;
  total: number;
  status: QuotationStatus;
  createdAt: string;
  updatedAt: string;
}

export type StockReason =
  | 'quotation_saved'
  | 'quotation_edited'
  | 'quotation_cancelled'
  | 'stock_in'
  | 'stock_adjust'
  | 'bulk_entry';

export interface StockHistoryEntry {
  id: string;
  itemId: string;
  category: string;
  size: string;
  qtyChange: number; // positive = in, negative = out
  previousQty: number;
  newQty: number;
  reason: StockReason;
  note: string;
  quotationNumber: string | null;
  date: string; // ISO string
}

export interface FirmSettings {
  firmName: string;
  address: string;
  mobile: string;
  gstin: string;
  gstEnabled: boolean;
  gstPct: number;
  nextQuotationSeq: number;
  seededFromPdf: boolean;
  priceListLabel: string;
  updatedAt: string;
}

export interface ExtractedRateRow {
  category: string;
  size: string;
  price: number | null;
  rawText?: string;
  unclear?: boolean;
}

export interface RateDiffRow {
  key: string;
  itemId: string | null;
  category: string;
  size: string;
  oldPrice: number | null;
  newPrice: number | null;
  status: 'changed' | 'unchanged' | 'new' | 'missing' | 'unreadable';
  unclear?: boolean;
  rawText?: string;
  selected: boolean;
}

export type AppTab = 'bill' | 'stock' | 'quotes' | 'rates' | 'settings';
