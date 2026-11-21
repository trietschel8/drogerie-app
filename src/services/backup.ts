import { db, saveSettings } from '../db';
import { todayISO } from '../logic';

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function shareOrDownload(name: string, content: string, type: string) {
  const file = new File([content], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  download(name, content, type);
}

export async function exportJSON() {
  const data = {
    app: 'drogerie',
    version: 1,
    exportedAt: new Date().toISOString(),
    products: await db.products.toArray(),
    items: await db.items.toArray(),
    fills: await db.fills.toArray(),
    shopping: await db.shopping.toArray(),
    kv: await db.kv.toArray(),
  };
  await shareOrDownload(`drogerie-backup-${todayISO()}.json`, JSON.stringify(data), 'application/json');
  await saveSettings({ lastBackup: Date.now() });
}

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportCSV() {
  const products = await db.products.toArray();
  const items = await db.items.toArray();
  const header = ['Produkt', 'Marke', 'Kategorie', 'Menge', 'Einheit', 'Geschäft', 'Preis', 'Bewertung', 'Stammprodukt',
    'Mindestbestand', 'PAO (Monate)', 'EAN', 'Status', 'Lagerort', 'Füllstand %', 'MHD', 'Geöffnet am', 'Aufgebraucht am', 'Notizen'];
  const state = { open: 'geöffnet', sealed: 'ungeöffnet', used: 'aufgebraucht' } as const;
  const rows = [header];
  for (const p of products) {
    const its = items.filter((i) => i.productId === p.id);
    const base = [p.name, p.brand, p.category, p.size, p.unit, p.store, p.price, p.rating, p.staple ? 'ja' : 'nein',
      p.minSealed, p.paoMonths, p.ean];
    if (!its.length) rows.push([...base, '', '', '', '', '', '', p.notes].map(String));
    for (const i of its) {
      rows.push([...base, state[i.state], i.location, i.fill, i.bestBefore, i.openedAt, i.usedAt, p.notes].map((v) => (v == null ? '' : String(v))));
    }
  }
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n');
  await shareOrDownload(`drogerie-bestand-${todayISO()}.csv`, csv, 'text/csv');
}

export async function importJSON(file: File): Promise<number> {
  const data = JSON.parse(await file.text());
  if (data.app !== 'drogerie' || !Array.isArray(data.products)) throw new Error('Das ist keine Sicherung dieser App.');
  await db.transaction('rw', [db.products, db.items, db.fills, db.shopping, db.kv], async () => {
    await Promise.all([db.products.clear(), db.items.clear(), db.fills.clear(), db.shopping.clear(), db.kv.clear()]);
    await db.products.bulkAdd(data.products);
    await db.items.bulkAdd(data.items ?? []);
    await db.fills.bulkAdd(data.fills ?? []);
    await db.shopping.bulkAdd(data.shopping ?? []);
    await db.kv.bulkAdd(data.kv ?? []);
  });
  return data.products.length;
}
