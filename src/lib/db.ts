import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BeltItem,
  Category,
  FirmSettings,
  Quotation,
  QuotationLine,
  RateDiffRow,
  StockHistoryEntry,
  StockReason,
} from '../types';
import {
  DEFAULT_SEED_CATEGORIES,
  HINDON_PRICE_LIST_LABEL,
  HINDON_SEED_ITEMS,
  makeItemId,
} from '../data/hindonPriceList';
import { db, handleFirestoreError, OperationType } from './firebase';
import { parseSizeNumber, round2, sortItems } from './pricing';

export const DEFAULT_SETTINGS: FirmSettings = {
  firmName: 'MD SALES CORPORATION',
  address: '',
  mobile: '',
  gstin: '',
  gstEnabled: false,
  gstPct: 18,
  nextQuotationSeq: 1,
  seededFromPdf: false,
  priceListLabel: HINDON_PRICE_LIST_LABEL,
  updatedAt: new Date().toISOString(),
};

function settingsRef(uid: string) {
  return doc(db, 'users', uid, 'meta', 'settings');
}

function categoriesCol(uid: string) {
  return collection(db, 'users', uid, 'categories');
}

function itemsCol(uid: string) {
  return collection(db, 'users', uid, 'items');
}

function quotationsCol(uid: string) {
  return collection(db, 'users', uid, 'quotations');
}

function stockHistoryCol(uid: string) {
  return collection(db, 'users', uid, 'stockHistory');
}

function cleanItemForWrite(item: BeltItem): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: item.id,
    category: item.category,
    size: item.size,
    sizeNum: item.sizeNum,
    listPrice: round2(item.listPrice),
    stockQty: item.stockQty,
    lowStockLevel: item.lowStockLevel,
    updatedAt: item.updatedAt || new Date().toISOString(),
  };
  if (item.itemDiscount !== undefined && item.itemDiscount !== null) {
    payload.itemDiscount = round2(item.itemDiscount);
  }
  if (item.note) {
    payload.note = item.note.slice(0, 200);
  }
  return payload;
}

function makeHistoryId(): string {
  return `sh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeQuoteNumber(seq: number): string {
  return `Q-${String(seq).padStart(4, '0')}`;
}

export async function loadOrSeedWorkspace(uid: string): Promise<{
  settings: FirmSettings;
  categories: Category[];
  items: BeltItem[];
  quotations: Quotation[];
  stockHistory: StockHistoryEntry[];
  justSeeded: boolean;
}> {
  const sPath = `users/${uid}/meta/settings`;
  let settings: FirmSettings;
  let justSeeded = false;

  try {
    const snap = await getDoc(settingsRef(uid));
    if (snap.exists()) {
      settings = snap.data() as FirmSettings;
    } else {
      settings = { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() };
      await setDoc(settingsRef(uid), settings);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, sPath);
  }

  // Seed all 600 Hindon V-belt items ONCE when seededFromPdf is false
  if (!settings.seededFromPdf) {
    const now = new Date().toISOString();
    try {
      const catBatch = writeBatch(db);
      for (const cat of DEFAULT_SEED_CATEGORIES) {
        catBatch.set(doc(categoriesCol(uid), cat.id), cat);
      }
      await catBatch.commit();

      // Split 600 items into chunks of 300 (Firestore batch limit is 500)
      for (let i = 0; i < HINDON_SEED_ITEMS.length; i += 300) {
        const chunk = HINDON_SEED_ITEMS.slice(i, i + 300);
        const batch = writeBatch(db);
        for (const seed of chunk) {
          const id = makeItemId(seed.category, seed.size);
          const item: BeltItem = {
            id,
            category: seed.category,
            size: seed.size,
            sizeNum: seed.sizeNum,
            listPrice: seed.listPrice,
            stockQty: 0,
            lowStockLevel: 5,
            note: seed.note,
            updatedAt: now,
          };
          batch.set(doc(itemsCol(uid), id), cleanItemForWrite(item));
        }
        await batch.commit();
      }

      settings = {
        ...settings,
        seededFromPdf: true,
        priceListLabel: HINDON_PRICE_LIST_LABEL,
        updatedAt: now,
      };
      await updateDoc(settingsRef(uid), {
        seededFromPdf: true,
        priceListLabel: HINDON_PRICE_LIST_LABEL,
        updatedAt: now,
      });
      justSeeded = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/items`);
    }
  }

  let categories: Category[] = [];
  try {
    const snap = await getDocs(query(categoriesCol(uid), orderBy('sortOrder', 'asc'), limit(50)));
    categories = snap.docs.map((d) => d.data() as Category);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/categories`);
  }

  let items: BeltItem[] = [];
  try {
    const snap = await getDocs(query(itemsCol(uid), limit(1500)));
    items = sortItems(snap.docs.map((d) => d.data() as BeltItem));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/items`);
  }

  let quotations: Quotation[] = [];
  try {
    const snap = await getDocs(query(quotationsCol(uid), orderBy('seq', 'desc'), limit(250)));
    quotations = snap.docs.map((d) => d.data() as Quotation);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/quotations`);
  }

  let stockHistory: StockHistoryEntry[] = [];
  try {
    const snap = await getDocs(query(stockHistoryCol(uid), orderBy('date', 'desc'), limit(250)));
    stockHistory = snap.docs.map((d) => d.data() as StockHistoryEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/stockHistory`);
  }

  return { settings, categories, items, quotations, stockHistory, justSeeded };
}

export async function saveSettings(uid: string, settings: FirmSettings): Promise<FirmSettings> {
  const next: FirmSettings = {
    ...settings,
    firmName: settings.firmName.trim() || 'MD SALES CORPORATION',
    address: settings.address.trim(),
    mobile: settings.mobile.trim(),
    gstin: settings.gstin.trim().toUpperCase(),
    gstPct: Math.max(0, Math.min(100, Number(settings.gstPct) || 0)),
    updatedAt: new Date().toISOString(),
  };
  try {
    await updateDoc(settingsRef(uid), {
      firmName: next.firmName,
      address: next.address,
      mobile: next.mobile,
      gstin: next.gstin,
      gstEnabled: next.gstEnabled,
      gstPct: next.gstPct,
      updatedAt: next.updatedAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/meta/settings`);
  }
  return next;
}

export async function saveCategory(uid: string, category: Category, isNew: boolean): Promise<void> {
  const path = `users/${uid}/categories/${category.id}`;
  try {
    if (isNew) {
      await setDoc(doc(categoriesCol(uid), category.id), category);
    } else {
      await updateDoc(doc(categoriesCol(uid), category.id), {
        name: category.name,
        defaultDiscount: round2(category.defaultDiscount),
        sortOrder: category.sortOrder,
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function saveItem(uid: string, item: BeltItem, isNew: boolean): Promise<void> {
  const path = `users/${uid}/items/${item.id}`;
  const updated: BeltItem = { ...item, updatedAt: new Date().toISOString() };
  try {
    if (isNew) {
      await setDoc(doc(itemsCol(uid), item.id), cleanItemForWrite(updated));
    } else {
      await updateDoc(doc(itemsCol(uid), item.id), {
        category: updated.category,
        size: updated.size,
        sizeNum: updated.sizeNum,
        listPrice: round2(updated.listPrice),
        stockQty: updated.stockQty,
        lowStockLevel: updated.lowStockLevel,
        itemDiscount: updated.itemDiscount ?? null,
        note: updated.note ? updated.note.slice(0, 200) : null,
        updatedAt: updated.updatedAt,
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteItem(uid: string, itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(itemsCol(uid), itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/items/${itemId}`);
  }
}

export async function adjustItemStock(
  uid: string,
  item: BeltItem,
  delta: number,
  reason: StockReason,
  note: string,
  quotationNumber: string | null = null
): Promise<{ updatedItem: BeltItem; historyEntry: StockHistoryEntry }> {
  const now = new Date().toISOString();
  const historyId = makeHistoryId();
  let updatedItem: BeltItem = item;
  let historyEntry: StockHistoryEntry = {
    id: historyId,
    itemId: item.id,
    category: item.category,
    size: item.size,
    qtyChange: delta,
    previousQty: item.stockQty,
    newQty: item.stockQty + delta,
    reason,
    note: note.slice(0, 240),
    quotationNumber,
    date: now,
  };

  try {
    await runTransaction(db, async (tx) => {
      const iRef = doc(itemsCol(uid), item.id);
      const snap = await tx.get(iRef);
      if (!snap.exists()) throw new Error('Item no longer exists.');
      const current = snap.data() as BeltItem;
      const newQty = round2(current.stockQty + delta);
      updatedItem = { ...current, stockQty: newQty, updatedAt: now };
      historyEntry = {
        id: historyId,
        itemId: current.id,
        category: current.category,
        size: current.size,
        qtyChange: delta,
        previousQty: current.stockQty,
        newQty,
        reason,
        note: note.slice(0, 240),
        quotationNumber,
        date: now,
      };
      tx.update(iRef, { stockQty: newQty, updatedAt: now });
      tx.set(doc(stockHistoryCol(uid), historyId), historyEntry);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/items/${item.id}`);
  }

  return { updatedItem, historyEntry };
}

export async function bulkAddStock(
  uid: string,
  changes: Array<{ item: BeltItem; qtyToAdd: number }>,
  mode: 'add' | 'set'
): Promise<{ updatedItems: BeltItem[]; historyEntries: StockHistoryEntry[] }> {
  const now = new Date().toISOString();
  const updatedItems: BeltItem[] = [];
  const historyEntries: StockHistoryEntry[] = [];

  try {
    const batch = writeBatch(db);
    for (const { item, qtyToAdd } of changes) {
      const newQty = mode === 'add' ? round2(item.stockQty + qtyToAdd) : round2(qtyToAdd);
      const delta = round2(newQty - item.stockQty);
      if (delta === 0) continue;

      const updated: BeltItem = { ...item, stockQty: newQty, updatedAt: now };
      updatedItems.push(updated);
      batch.update(doc(itemsCol(uid), item.id), { stockQty: newQty, updatedAt: now });

      const hId = makeHistoryId();
      const entry: StockHistoryEntry = {
        id: hId,
        itemId: item.id,
        category: item.category,
        size: item.size,
        qtyChange: delta,
        previousQty: item.stockQty,
        newQty,
        reason: 'bulk_entry',
        note: mode === 'add' ? `Bulk stock added (+${delta})` : `Bulk stock set to ${newQty}`,
        quotationNumber: null,
        date: now,
      };
      historyEntries.push(entry);
      batch.set(doc(stockHistoryCol(uid), hId), entry);
    }
    if (historyEntries.length > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/items`);
  }

  return { updatedItems, historyEntries };
}

/**
 * Atomic quotation creation: assigns auto quotation number, saves quotation,
 * deducts exact stock for every line, and writes stock history entries.
 * Never deducts twice because the transaction runs once per new quotation.
 */
export async function createQuotationAtomic(
  uid: string,
  payload: {
    customerName: string;
    customerMobile: string;
    lines: QuotationLine[];
    subtotal: number;
    gstEnabled: boolean;
    gstPct: number;
    gstAmount: number;
    total: number;
  }
): Promise<{
  quotation: Quotation;
  nextSeq: number;
  updatedItems: BeltItem[];
  historyEntries: StockHistoryEntry[];
}> {
  const now = new Date().toISOString();
  const qId = `qt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Consolidate qty per itemId in case same item appears more than once
  const qtyByItem = new Map<string, number>();
  for (const l of payload.lines) {
    qtyByItem.set(l.itemId, round2((qtyByItem.get(l.itemId) || 0) + l.qty));
  }

  let quotation!: Quotation;
  let nextSeq = 1;
  const updatedItems: BeltItem[] = [];
  const historyEntries: StockHistoryEntry[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const sRef = settingsRef(uid);
      const sSnap = await tx.get(sRef);
      if (!sSnap.exists()) throw new Error('Settings missing.');
      const curSettings = sSnap.data() as FirmSettings;
      const seq = curSettings.nextQuotationSeq || 1;
      nextSeq = seq + 1;
      const qNumber = makeQuoteNumber(seq);

      // Read all affected items first (Firestore requires reads before writes in tx)
      const itemSnaps = new Map<string, BeltItem>();
      for (const itemId of qtyByItem.keys()) {
        const snap = await tx.get(doc(itemsCol(uid), itemId));
        if (snap.exists()) {
          itemSnaps.set(itemId, snap.data() as BeltItem);
        }
      }

      quotation = {
        id: qId,
        number: qNumber,
        seq,
        date: now,
        customerName: payload.customerName.trim().slice(0, 140),
        customerMobile: payload.customerMobile.trim().slice(0, 30),
        lines: payload.lines,
        subtotal: round2(payload.subtotal),
        gstEnabled: payload.gstEnabled,
        gstPct: payload.gstPct,
        gstAmount: round2(payload.gstAmount),
        total: round2(payload.total),
        status: 'saved',
        createdAt: now,
        updatedAt: now,
      };

      tx.set(doc(quotationsCol(uid), qId), quotation);
      tx.update(sRef, { nextQuotationSeq: nextSeq, updatedAt: now });

      for (const [itemId, qtyDeduct] of qtyByItem.entries()) {
        const current = itemSnaps.get(itemId);
        if (!current) continue;
        const newQty = round2(current.stockQty - qtyDeduct);
        const updated: BeltItem = { ...current, stockQty: newQty, updatedAt: now };
        updatedItems.push(updated);
        tx.update(doc(itemsCol(uid), itemId), { stockQty: newQty, updatedAt: now });

        const hId = makeHistoryId();
        const entry: StockHistoryEntry = {
          id: hId,
          itemId: current.id,
          category: current.category,
          size: current.size,
          qtyChange: -qtyDeduct,
          previousQty: current.stockQty,
          newQty,
          reason: 'quotation_saved',
          note: `Sold on ${qNumber}${quotation.customerName ? ` (${quotation.customerName})` : ''}`,
          quotationNumber: qNumber,
          date: now,
        };
        historyEntries.push(entry);
        tx.set(doc(stockHistoryCol(uid), hId), entry);
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/quotations/${qId}`);
  }

  return { quotation, nextSeq, updatedItems, historyEntries };
}

/**
 * Atomic quotation edit: adjusts stock by ONLY the difference (newQty - oldQty).
 */
export async function updateQuotationAtomic(
  uid: string,
  original: Quotation,
  payload: {
    customerName: string;
    customerMobile: string;
    lines: QuotationLine[];
    subtotal: number;
    gstEnabled: boolean;
    gstPct: number;
    gstAmount: number;
    total: number;
  }
): Promise<{
  quotation: Quotation;
  updatedItems: BeltItem[];
  historyEntries: StockHistoryEntry[];
}> {
  const now = new Date().toISOString();
  const updatedItems: BeltItem[] = [];
  const historyEntries: StockHistoryEntry[] = [];
  let updatedQuote!: Quotation;

  try {
    await runTransaction(db, async (tx) => {
      const qRef = doc(quotationsCol(uid), original.id);
      const qSnap = await tx.get(qRef);
      if (!qSnap.exists()) throw new Error('Quotation not found.');
      const liveQuote = qSnap.data() as Quotation;
      if (liveQuote.status === 'cancelled') {
        throw new Error('Cancelled quotations cannot be edited.');
      }

      const oldMap = new Map<string, number>();
      for (const l of liveQuote.lines) {
        oldMap.set(l.itemId, round2((oldMap.get(l.itemId) || 0) + l.qty));
      }
      const newMap = new Map<string, number>();
      for (const l of payload.lines) {
        newMap.set(l.itemId, round2((newMap.get(l.itemId) || 0) + l.qty));
      }

      const allIds = new Set<string>([...oldMap.keys(), ...newMap.keys()]);
      const deltaMap = new Map<string, number>();
      for (const id of allIds) {
        const diff = round2((newMap.get(id) || 0) - (oldMap.get(id) || 0));
        if (diff !== 0) deltaMap.set(id, diff);
      }

      const itemSnaps = new Map<string, BeltItem>();
      for (const id of deltaMap.keys()) {
        const snap = await tx.get(doc(itemsCol(uid), id));
        if (snap.exists()) {
          itemSnaps.set(id, snap.data() as BeltItem);
        }
      }

      updatedQuote = {
        ...liveQuote,
        customerName: payload.customerName.trim().slice(0, 140),
        customerMobile: payload.customerMobile.trim().slice(0, 30),
        lines: payload.lines,
        subtotal: round2(payload.subtotal),
        gstEnabled: payload.gstEnabled,
        gstPct: payload.gstPct,
        gstAmount: round2(payload.gstAmount),
        total: round2(payload.total),
        updatedAt: now,
      };

      tx.update(qRef, {
        date: updatedQuote.date,
        customerName: updatedQuote.customerName,
        customerMobile: updatedQuote.customerMobile,
        lines: updatedQuote.lines,
        subtotal: updatedQuote.subtotal,
        gstEnabled: updatedQuote.gstEnabled,
        gstPct: updatedQuote.gstPct,
        gstAmount: updatedQuote.gstAmount,
        total: updatedQuote.total,
        updatedAt: now,
      });

      // If quotation sold MORE (diff > 0), stock goes DOWN by diff. If LESS (diff < 0), stock returns.
      for (const [itemId, soldDiff] of deltaMap.entries()) {
        const current = itemSnaps.get(itemId);
        if (!current) continue;
        const stockChange = -soldDiff;
        const newQty = round2(current.stockQty + stockChange);
        const updated: BeltItem = { ...current, stockQty: newQty, updatedAt: now };
        updatedItems.push(updated);
        tx.update(doc(itemsCol(uid), itemId), { stockQty: newQty, updatedAt: now });

        const hId = makeHistoryId();
        const entry: StockHistoryEntry = {
          id: hId,
          itemId: current.id,
          category: current.category,
          size: current.size,
          qtyChange: stockChange,
          previousQty: current.stockQty,
          newQty,
          reason: 'quotation_edited',
          note: `Adjusted on edit of ${liveQuote.number} (qty ${oldMap.get(itemId) || 0} → ${newMap.get(itemId) || 0})`,
          quotationNumber: liveQuote.number,
          date: now,
        };
        historyEntries.push(entry);
        tx.set(doc(stockHistoryCol(uid), hId), entry);
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/quotations/${original.id}`);
  }

  return { quotation: updatedQuote, updatedItems, historyEntries };
}

/**
 * Atomic quotation cancellation: checks status is still 'saved' inside transaction
 * so stock is NEVER returned twice.
 */
export async function cancelQuotationAtomic(
  uid: string,
  quotation: Quotation
): Promise<{
  cancelledQuote: Quotation;
  updatedItems: BeltItem[];
  historyEntries: StockHistoryEntry[];
}> {
  const now = new Date().toISOString();
  const updatedItems: BeltItem[] = [];
  const historyEntries: StockHistoryEntry[] = [];
  let cancelledQuote!: Quotation;

  try {
    await runTransaction(db, async (tx) => {
      const qRef = doc(quotationsCol(uid), quotation.id);
      const qSnap = await tx.get(qRef);
      if (!qSnap.exists()) throw new Error('Quotation not found.');
      const liveQuote = qSnap.data() as Quotation;
      if (liveQuote.status === 'cancelled') {
        throw new Error('This quotation is already cancelled.');
      }

      const qtyByItem = new Map<string, number>();
      for (const l of liveQuote.lines) {
        qtyByItem.set(l.itemId, round2((qtyByItem.get(l.itemId) || 0) + l.qty));
      }

      const itemSnaps = new Map<string, BeltItem>();
      for (const itemId of qtyByItem.keys()) {
        const snap = await tx.get(doc(itemsCol(uid), itemId));
        if (snap.exists()) itemSnaps.set(itemId, snap.data() as BeltItem);
      }

      cancelledQuote = { ...liveQuote, status: 'cancelled', updatedAt: now };
      tx.update(qRef, { status: 'cancelled', updatedAt: now });

      for (const [itemId, qtyReturn] of qtyByItem.entries()) {
        const current = itemSnaps.get(itemId);
        if (!current) continue;
        const newQty = round2(current.stockQty + qtyReturn);
        const updated: BeltItem = { ...current, stockQty: newQty, updatedAt: now };
        updatedItems.push(updated);
        tx.update(doc(itemsCol(uid), itemId), { stockQty: newQty, updatedAt: now });

        const hId = makeHistoryId();
        const entry: StockHistoryEntry = {
          id: hId,
          itemId: current.id,
          category: current.category,
          size: current.size,
          qtyChange: qtyReturn,
          previousQty: current.stockQty,
          newQty,
          reason: 'quotation_cancelled',
          note: `Stock returned from cancelled ${liveQuote.number}`,
          quotationNumber: liveQuote.number,
          date: now,
        };
        historyEntries.push(entry);
        tx.set(doc(stockHistoryCol(uid), hId), entry);
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/quotations/${quotation.id}`);
  }

  return { cancelledQuote, updatedItems, historyEntries };
}

/**
 * Applies confirmed PDF rate updates.
 * ONLY updates listPrice on existing items, or adds new items with stockQty=0.
 * NEVER modifies stockQty, itemDiscount, or deletes missing items.
 */
export async function applyRateUpdates(
  uid: string,
  rows: RateDiffRow[],
  existingCategories: Category[],
  priceListLabel?: string
): Promise<{
  updatedCount: number;
  addedCount: number;
  newCategories: Category[];
}> {
  const now = new Date().toISOString();
  const selected = rows.filter(
    (r) => r.selected && (r.status === 'changed' || r.status === 'new') && r.newPrice !== null
  );

  const catSet = new Set(existingCategories.map((c) => c.id.toUpperCase()));
  const newCategories: Category[] = [];
  let maxOrder = existingCategories.reduce((m, c) => Math.max(m, c.sortOrder), 0);

  for (const r of selected) {
    const code = r.category.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code && !catSet.has(code)) {
      catSet.add(code);
      maxOrder += 1;
      newCategories.push({ id: code, name: code, defaultDiscount: 0, sortOrder: maxOrder });
    }
  }

  let updatedCount = 0;
  let addedCount = 0;

  try {
    if (newCategories.length > 0) {
      const catBatch = writeBatch(db);
      for (const cat of newCategories) {
        catBatch.set(doc(categoriesCol(uid), cat.id), cat);
      }
      await catBatch.commit();
    }

    for (let i = 0; i < selected.length; i += 350) {
      const chunk = selected.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const r of chunk) {
        if (r.status === 'changed' && r.itemId && r.newPrice !== null) {
          batch.update(doc(itemsCol(uid), r.itemId), {
            listPrice: round2(r.newPrice),
            updatedAt: now,
          });
          updatedCount += 1;
        } else if (r.status === 'new' && r.newPrice !== null) {
          const cat = r.category.trim().toUpperCase();
          const id = makeItemId(cat, r.size);
          const item: BeltItem = {
            id,
            category: cat,
            size: r.size,
            sizeNum: parseSizeNumber(r.size),
            listPrice: round2(r.newPrice),
            stockQty: 0,
            lowStockLevel: 5,
            updatedAt: now,
          };
          batch.set(doc(itemsCol(uid), id), cleanItemForWrite(item));
          addedCount += 1;
        }
      }
      await batch.commit();
    }

    if (priceListLabel && selected.length > 0) {
      await updateDoc(settingsRef(uid), {
        priceListLabel: priceListLabel.slice(0, 160),
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/items`);
  }

  return { updatedCount, addedCount, newCategories };
}
