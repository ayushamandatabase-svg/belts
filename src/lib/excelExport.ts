import * as XLSX from 'xlsx';
import { BeltItem, Category, Quotation } from '../types';
import { formatShortDate, resolveDiscount, calculateNetRate } from './pricing';

function stamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function exportItemsExcel(items: BeltItem[], categories: Category[], format: 'xlsx' | 'csv' = 'xlsx'): void {
  const rows = items.map((item) => {
    const { discountPct, source } = resolveDiscount(item, categories);
    const netRate = calculateNetRate(item.listPrice, discountPct);
    return {
      Category: item.category,
      Size: item.size,
      'List Price (INR)': item.listPrice,
      'Discount %': discountPct,
      'Discount Source': source,
      'Net Rate (INR)': netRate,
      'Stock Qty': item.stockQty,
      'Low Stock Level': item.lowStockLevel,
      'Stock Status': item.stockQty <= 0 ? 'Out of Stock' : item.stockQty <= item.lowStockLevel ? 'Low Stock' : 'In Stock',
      Note: item.note || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Items & Stock');
  if (format === 'csv') {
    XLSX.writeFile(wb, `MD_Sales_Items_Stock_${stamp()}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, `MD_Sales_Items_Stock_${stamp()}.xlsx`);
  }
}

export function exportQuotationsExcel(quotations: Quotation[], format: 'xlsx' | 'csv' = 'xlsx'): void {
  const summaryRows = quotations.map((q) => ({
    'Quotation No': q.number,
    Date: formatShortDate(q.date),
    Customer: q.customerName || 'Cash / Counter',
    Mobile: q.customerMobile || '',
    Status: q.status,
    Items: q.lines.length,
    'Total Qty': q.lines.reduce((s, l) => s + l.qty, 0),
    'Subtotal (INR)': q.subtotal,
    'GST %': q.gstEnabled ? q.gstPct : 0,
    'GST Amount (INR)': q.gstAmount,
    'Total (INR)': q.total,
  }));

  const lineRows = quotations.flatMap((q) =>
    q.lines.map((l) => ({
      'Quotation No': q.number,
      Date: formatShortDate(q.date),
      Status: q.status,
      Customer: q.customerName || 'Cash / Counter',
      Category: l.category,
      Size: l.size,
      Qty: l.qty,
      'List Price (INR)': l.listPrice,
      'Discount %': l.discountPct,
      'Net Rate (INR)': l.netRate,
      'Amount (INR)': l.amount,
    }))
  );

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Quotations');
  if (format === 'xlsx') {
    const wsLines = XLSX.utils.json_to_sheet(lineRows);
    XLSX.utils.book_append_sheet(wb, wsLines, 'Quotation Lines');
    XLSX.writeFile(wb, `MD_Sales_Quotations_${stamp()}.xlsx`);
  } else {
    XLSX.writeFile(wb, `MD_Sales_Quotations_${stamp()}.csv`, { bookType: 'csv' });
  }
}

export function exportFullBackupExcel(items: BeltItem[], categories: Category[], quotations: Quotation[]): void {
  const wb = XLSX.utils.book_new();

  const itemRows = items.map((item) => {
    const { discountPct } = resolveDiscount(item, categories);
    return {
      Category: item.category,
      Size: item.size,
      'List Price (INR)': item.listPrice,
      'Item Discount Override %': item.itemDiscount ?? '',
      'Effective Discount %': discountPct,
      'Net Rate (INR)': calculateNetRate(item.listPrice, discountPct),
      'Stock Qty': item.stockQty,
      'Low Stock Level': item.lowStockLevel,
      Note: item.note || '',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Items & Stock');

  const catRows = categories.map((c) => ({
    Category: c.name,
    'Default Discount %': c.defaultDiscount,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), 'Categories');

  const qRows = quotations.map((q) => ({
    'Quotation No': q.number,
    Date: formatShortDate(q.date),
    Customer: q.customerName || 'Cash / Counter',
    Mobile: q.customerMobile || '',
    Status: q.status,
    'Subtotal (INR)': q.subtotal,
    'GST Amount (INR)': q.gstAmount,
    'Total (INR)': q.total,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qRows), 'Quotations');

  XLSX.writeFile(wb, `MD_Sales_Full_Export_${stamp()}.xlsx`);
}
