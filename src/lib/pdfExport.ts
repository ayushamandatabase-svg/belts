import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FirmSettings, Quotation } from '../types';
import { formatNumber, formatShortDate } from './pricing';

/**
 * Generates a clean customer-copy Quotation PDF.
 * NEVER includes stock quantities or internal notes.
 */
export function generateQuotationPDF(quotation: Quotation, settings: FirmSettings): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.firmName || 'MD SALES CORPORATION', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (settings.address) {
    doc.text(settings.address.replace(/\n/g, ', '), 14, 21, { maxWidth: 125 });
  }
  const contactLine = [
    settings.mobile ? `Mob: ${settings.mobile}` : '',
    settings.gstin ? `GSTIN: ${settings.gstin}` : '',
  ]
    .filter(Boolean)
    .join('   |   ');
  if (contactLine) {
    doc.text(contactLine, 14, 28);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('QUOTATION', pageWidth - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No: ${quotation.number}`, pageWidth - 14, 22, { align: 'right' });
  doc.text(`Date: ${formatShortDate(quotation.date)}`, pageWidth - 14, 28, { align: 'right' });

  // Customer info strip
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 41, pageWidth - 28, 20, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CUSTOMER DETAILS', 18, 47);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(quotation.customerName || 'Cash / Counter Customer', 18, 54);

  if (quotation.customerMobile) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Mobile: ${quotation.customerMobile}`, pageWidth - 18, 54, { align: 'right' });
  }

  if (quotation.status === 'cancelled') {
    doc.setTextColor(185, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('CANCELLED', pageWidth - 18, 47, { align: 'right' });
  }

  // Line items table — Customer copy shows NO stock figures
  const body = quotation.lines.map((line, index) => [
    String(index + 1),
    line.size,
    String(line.qty),
    `Rs. ${formatNumber(line.listPrice)}`,
    `${formatNumber(line.discountPct, line.discountPct % 1 === 0 ? 0 : 2)}%`,
    `Rs. ${formatNumber(line.netRate)}`,
    `Rs. ${formatNumber(line.amount)}`,
  ]);

  autoTable(doc, {
    startY: 67,
    head: [['#', 'Size', 'Qty', 'List Price', 'Disc %', 'Net Rate', 'Amount']],
    body,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
      halign: 'right',
    },
    styles: {
      fontSize: 9,
      cellPadding: 3,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      halign: 'right',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left', fontStyle: 'bold', cellWidth: 28 },
      2: { halign: 'center', cellWidth: 16 },
      3: { cellWidth: 28 },
      4: { cellWidth: 20 },
      5: { cellWidth: 30 },
      6: { fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  const totalQty = quotation.lines.reduce((s, l) => s + l.qty, 0);

  // Summary block
  let y = Math.min(finalY + 8, 250);
  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Total Items: ${quotation.lines.length}   |   Total Qty: ${totalQty} pcs`, 14, y + 6);

  const boxX = pageWidth - 92;
  const boxW = 78;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  const boxH = quotation.gstEnabled ? 28 : 18;
  doc.roundedRect(boxX, y - 2, boxW, boxH, 2, 2, 'FD');

  if (quotation.gstEnabled) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Subtotal:', boxX + 4, y + 5);
    doc.text(`Rs. ${formatNumber(quotation.subtotal)}`, boxX + boxW - 4, y + 5, { align: 'right' });

    doc.text(`GST (${quotation.gstPct}%):`, boxX + 4, y + 12);
    doc.text(`Rs. ${formatNumber(quotation.gstAmount)}`, boxX + boxW - 4, y + 12, { align: 'right' });

    doc.setDrawColor(203, 213, 225);
    doc.line(boxX + 4, y + 16, boxX + boxW - 4, y + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Grand Total:', boxX + 4, y + 23);
    doc.text(`Rs. ${formatNumber(quotation.total)}`, boxX + boxW - 4, y + 23, { align: 'right' });
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Total:', boxX + 4, y + 9);
    doc.text(`Rs. ${formatNumber(quotation.total)}`, boxX + boxW - 4, y + 9, { align: 'right' });
  }

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Prices subject to prior sale and revision without notice.', 14, y + boxH + 10);
  doc.text(`For ${settings.firmName || 'MD SALES CORPORATION'}`, pageWidth - 14, y + boxH + 16, { align: 'right' });

  return doc;
}

export function downloadQuotationPDF(quotation: Quotation, settings: FirmSettings): void {
  const doc = generateQuotationPDF(quotation, settings);
  const safeName = `${quotation.number}_${(quotation.customerName || 'Customer').replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`;
  doc.save(safeName);
}

/**
 * Builds clean WhatsApp text message (NO stock figures).
 */
export function buildWhatsAppText(quotation: Quotation, settings: FirmSettings): string {
  const lines: string[] = [
    `*${settings.firmName || 'MD SALES CORPORATION'}*`,
    settings.address ? settings.address : '',
    settings.mobile ? `Mob: ${settings.mobile}` : '',
    settings.gstin ? `GSTIN: ${settings.gstin}` : '',
    '',
    `*QUOTATION ${quotation.number}*`,
    `Date: ${formatShortDate(quotation.date)}`,
    `Customer: ${quotation.customerName || 'Walk-in Customer'}`,
    '',
    'Items:',
  ].filter((l, i) => l !== '' || i === 4 || i === 8);

  quotation.lines.forEach((line, idx) => {
    lines.push(
      `${idx + 1}. ${line.size} x ${line.qty} @ ₹${formatNumber(line.netRate)} (${line.discountPct}% off) = ₹${formatNumber(line.amount)}`
    );
  });

  lines.push('');
  if (quotation.gstEnabled) {
    lines.push(`Subtotal: ₹${formatNumber(quotation.subtotal)}`);
    lines.push(`GST (${quotation.gstPct}%): ₹${formatNumber(quotation.gstAmount)}`);
  }
  lines.push(`*Total: ₹${formatNumber(quotation.total)}*`);
  lines.push('');
  lines.push('Thank you for your business.');

  return lines.join('\n');
}

export function buildWhatsAppUrl(quotation: Quotation, settings: FirmSettings): string {
  const text = encodeURIComponent(buildWhatsAppText(quotation, settings));
  const rawPhone = (quotation.customerMobile || '').replace(/\D/g, '');
  if (rawPhone.length === 10) {
    return `https://wa.me/91${rawPhone}?text=${text}`;
  }
  if (rawPhone.length > 10) {
    return `https://wa.me/${rawPhone}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}
