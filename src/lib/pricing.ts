import { BeltItem, Category, QuotationLine } from '../types';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Net rate = list price * (1 - discount/100), rounded to 2 decimals.
 * Example: B 50 (682) at 65% = 238.70
 */
export function calculateNetRate(listPrice: number, discountPct: number): number {
  const safePrice = Number.isFinite(listPrice) ? Math.max(0, listPrice) : 0;
  const safeDisc = Number.isFinite(discountPct) ? Math.min(100, Math.max(0, discountPct)) : 0;
  return round2(safePrice * (1 - safeDisc / 100));
}

/**
 * Priority: discount edited on quotation line > item discount > category default
 */
export function resolveDiscount(
  item: BeltItem,
  categories: Category[],
  lineOverride?: number | null
): { discountPct: number; source: 'line' | 'item' | 'category' } {
  if (lineOverride !== undefined && lineOverride !== null && Number.isFinite(lineOverride)) {
    return { discountPct: Math.min(100, Math.max(0, round2(lineOverride))), source: 'line' };
  }
  if (item.itemDiscount !== undefined && item.itemDiscount !== null && Number.isFinite(item.itemDiscount)) {
    return { discountPct: Math.min(100, Math.max(0, round2(item.itemDiscount))), source: 'item' };
  }
  const cat = categories.find((c) => c.id.toUpperCase() === item.category.toUpperCase());
  const catDisc = cat ? cat.defaultDiscount : 0;
  return { discountPct: Math.min(100, Math.max(0, round2(catDisc))), source: 'category' };
}

export function buildQuotationLine(
  item: BeltItem,
  qty: number,
  categories: Category[],
  lineDiscountOverride?: number | null
): QuotationLine {
  const { discountPct, source } = resolveDiscount(item, categories, lineDiscountOverride);
  const netRate = calculateNetRate(item.listPrice, discountPct);
  const safeQty = Math.max(0, qty);
  return {
    itemId: item.id,
    category: item.category,
    size: item.size,
    qty: safeQty,
    listPrice: round2(item.listPrice),
    discountPct,
    discountSource: source,
    netRate,
    amount: round2(netRate * safeQty),
  };
}

export function computeTotals(
  lines: QuotationLine[],
  gstEnabled: boolean,
  gstPct: number
): { subtotal: number; gstAmount: number; total: number } {
  const subtotal = round2(lines.reduce((sum, l) => sum + l.amount, 0));
  const safeGstPct = gstEnabled && Number.isFinite(gstPct) ? Math.max(0, Math.min(100, gstPct)) : 0;
  const gstAmount = gstEnabled ? round2(subtotal * (safeGstPct / 100)) : 0;
  const total = round2(subtotal + gstAmount);
  return { subtotal, gstAmount, total };
}

export function formatINR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatNumber(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

/**
 * Normalize belt size search queries so "B50", "b 50", "B-50", "b_50" all match "B 50".
 */
export function normalizeSizeKey(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function parseSizeNumber(size: string): number {
  const match = size.match(/([0-9]+(?:\.[0-9]+)?)/);
  return match ? Number(match[1]) : 0;
}

export function matchesBeltSearch(item: BeltItem, rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return true;
  const key = normalizeSizeKey(q);
  const itemKey = normalizeSizeKey(item.size);
  if (itemKey === key) return true;
  if (itemKey.startsWith(key)) return true;
  if (itemKey.includes(key)) return true;
  return item.category.toUpperCase().includes(q.toUpperCase()) && itemKey.includes(key);
}

export function sortItems(items: BeltItem[]): BeltItem[] {
  return [...items].sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    if (a.sizeNum !== b.sizeNum) return a.sizeNum - b.sizeNum;
    return a.size.localeCompare(b.size);
  });
}

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
