import { db, type FillEvent, type Item, type Product, type Settings } from './db';

const DAY = 86_400_000;

export function todayISO(d = new Date()): string {
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function parseISO(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1 + months, d);
  return todayISO(dt);
}

export function daysUntil(iso: string): number {
  return Math.round((parseISO(iso) - parseISO(todayISO())) / DAY);
}

export function formatDate(iso?: string): string {
  if (!iso) return '–';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export function inDays(days: number): string {
  if (days < 0) return days === -1 ? 'seit gestern' : `seit ${-days} Tagen`;
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days < 14) return `in ${days} Tagen`;
  if (days < 60) return `in ${Math.round(days / 7)} Wochen`;
  return `in ${Math.round(days / 30)} Monaten`;
}

export function reachText(days: number): string {
  if (days < 1) return 'fast aufgebraucht';
  if (days < 14) return `reicht noch ca. ${Math.round(days)} Tage`;
  if (days < 60) return `reicht noch ca. ${Math.round(days / 7)} Wochen`;
  return `reicht noch ca. ${Math.round(days / 30)} Monate`;
}

/** Ablaufdatum: MHD bzw. Öffnungsdatum + PAO, es gilt das frühere */
export function itemExpiry(item: Item, product: Product): string | undefined {
  const dates: string[] = [];
  if (item.bestBefore) dates.push(item.bestBefore);
  if (item.state === 'open' && item.openedAt && product.paoMonths) {
    dates.push(addMonths(item.openedAt, product.paoMonths));
  }
  if (!dates.length) return undefined;
  return dates.sort()[0];
}

export type ExpiryStatus = 'expired' | 'soon' | 'ok' | 'none';

export function expiryStatus(iso: string | undefined, windowDays: number): ExpiryStatus {
  if (!iso) return 'none';
  const d = daysUntil(iso);
  if (d < 0) return 'expired';
  if (d <= windowDays) return 'soon';
  return 'ok';
}

export function isSensitive(p: Product): boolean {
  return /medizin|apotheke|sonnen/i.test(p.category) || /sonnen|spf|lsf/i.test(p.name);
}

export function noRebuy(p: Product): boolean {
  return p.rating === 'nein' || p.rating === 'unvertraeglich';
}

/** Verbrauch in Prozent pro Tag, aus Füllstandsverlauf und aufgebrauchten Exemplaren */
export function consumptionRate(items: Item[], fills: FillEvent[]): number | null {
  const rates: number[] = [];
  for (const it of items) {
    if (it.state === 'used' && it.openedAt && it.usedAt) {
      const days = (parseISO(it.usedAt) - parseISO(it.openedAt)) / DAY;
      if (days >= 1) rates.push(100 / days);
      continue;
    }
    if (it.state !== 'open') continue;
    const ev = fills.filter((f) => f.itemId === it.id).sort((a, b) => a.at - b.at);
    const start = it.openedAt ? parseISO(it.openedAt) : ev[0]?.at;
    if (start == null) continue;
    const startFill = it.openedAt ? 100 : ev[0].fill;
    const last = ev[ev.length - 1];
    if (!last) continue;
    const days = (last.at - start) / DAY;
    const drop = startFill - last.fill;
    if (days >= 2 && drop >= 10) rates.push(drop / days);
  }
  if (!rates.length) return null;
  // jüngere Werte stärker gewichten: einfacher Mittelwert der letzten 3
  const recent = rates.slice(-3);
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

export interface Summary {
  product: Product;
  open: Item[];
  sealed: Item[];
  /** niedrigster Füllstand eines offenen Exemplars */
  fill: number | null;
  rate: number | null;
  daysLeft: number | null;
  needsRestock: boolean;
  restockQty: number;
  reason: string;
  nextExpiry?: { date: string; days: number; status: ExpiryStatus; item: Item };
  hamster: Item[];
  lowFill: boolean;
}

export function summarize(
  product: Product,
  allItems: Item[],
  fills: FillEvent[],
  settings: Settings,
): Summary {
  const items = allItems.filter((i) => i.productId === product.id);
  const open = items.filter((i) => i.state === 'open').sort((a, b) => a.fill - b.fill);
  const sealed = items
    .filter((i) => i.state === 'sealed')
    .sort((a, b) => (a.bestBefore ?? '9999').localeCompare(b.bestBefore ?? '9999'));
  const fill = open.length ? open[0].fill : null;
  const rate = consumptionRate(items, fills.filter((f) => f.productId === product.id));
  const openTotal = open.reduce((s, i) => s + i.fill, 0);
  const daysLeftOpen = rate && open.length ? openTotal / rate : null;
  const daysLeft = rate ? (openTotal + sealed.length * 100) / rate : null;

  let needsRestock = false;
  let reason = '';
  let restockQty = 1;
  const minSealed = Math.max(product.minSealed || 0, product.staple ? 1 : 0);
  if (!noRebuy(product)) {
    if (sealed.length < minSealed) {
      needsRestock = true;
      restockQty = minSealed - sealed.length;
      reason = minSealed === 1 ? 'kein Vorrat mehr' : `nur ${sealed.length} von ${minSealed} im Vorrat`;
    } else if (sealed.length === 0) {
      if (product.thresholdPct != null && fill != null && fill <= product.thresholdPct) {
        needsRestock = true;
        reason = `Füllstand unter ${product.thresholdPct} %`;
      } else if (daysLeftOpen != null && daysLeftOpen <= settings.leadDays) {
        needsRestock = true;
        reason = reachText(daysLeftOpen);
      } else if (product.staple && open.length === 0) {
        needsRestock = true;
        reason = 'nichts mehr da';
      }
    }
  }

  let nextExpiry: Summary['nextExpiry'];
  for (const it of [...open, ...sealed]) {
    const date = itemExpiry(it, product);
    if (!date) continue;
    if (!nextExpiry || date < nextExpiry.date) {
      nextExpiry = { date, days: daysUntil(date), status: expiryStatus(date, settings.expiryWindowDays), item: it };
    }
  }

  // Hamster-Warnung: Vorräte, die vor ihrem MHD voraussichtlich nicht aufgebraucht werden
  const hamster: Item[] = [];
  if (rate) {
    let used = openTotal;
    for (const s of sealed) {
      const end = (used + 100) / rate;
      if (s.bestBefore && daysUntil(s.bestBefore) < end) hamster.push(s);
      used += 100;
    }
  }

  return {
    product, open, sealed, fill, rate, daysLeft, needsRestock, restockQty, reason, nextExpiry, hamster,
    lowFill: fill != null && fill <= 25,
  };
}

export async function loadAll() {
  const [products, items, fills] = await Promise.all([
    db.products.toArray(),
    db.items.where('state').anyOf('open', 'sealed').toArray(),
    db.fills.toArray(),
  ]);
  return { products, items, fills };
}

export async function lastLocation(productId: number, fallback: string): Promise<string> {
  const items = await db.items.where('productId').equals(productId).toArray();
  items.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  return items[0]?.location || fallback;
}

// ---------- Aktionen ----------

export async function setFill(item: Item, fill: number) {
  if (fill <= 0) return consumeItem(item);
  await db.items.update(item.id!, { fill });
  await db.fills.add({ itemId: item.id!, productId: item.productId, at: Date.now(), fill });
}

/** Exemplar aufgebraucht: ausbuchen, Vorratsexemplar rückt nach. Gibt das nachgerückte Exemplar zurück. */
export async function consumeItem(item: Item): Promise<Item | null> {
  const today = todayISO();
  await db.items.update(item.id!, { state: 'used', fill: 0, usedAt: today });
  await db.fills.add({ itemId: item.id!, productId: item.productId, at: Date.now(), fill: 0 });
  const rest = await db.items.where('productId').equals(item.productId).toArray();
  if (rest.some((i) => i.state === 'open')) return null;
  const sealed = rest
    .filter((i) => i.state === 'sealed')
    .sort((a, b) => (a.bestBefore ?? '9999').localeCompare(b.bestBefore ?? '9999'));
  const next = sealed[0];
  if (!next) return null;
  return openItem(next, item.location);
}

export async function openItem(item: Item, location?: string): Promise<Item> {
  const patch = { state: 'open' as const, openedAt: todayISO(), fill: 100, location: location || item.location };
  await db.items.update(item.id!, patch);
  await db.fills.add({ itemId: item.id!, productId: item.productId, at: Date.now(), fill: 100 });
  return { ...item, ...patch };
}

export async function addSealed(productId: number, qty: number, location: string, bestBefore?: string) {
  const today = todayISO();
  for (let i = 0; i < qty; i++) {
    await db.items.add({ productId, state: 'sealed', location, fill: 100, bestBefore, addedAt: today });
  }
}

export async function deleteProduct(id: number) {
  await db.transaction('rw', db.products, db.items, db.fills, db.shopping, async () => {
    await db.items.where('productId').equals(id).delete();
    await db.fills.where('productId').equals(id).delete();
    await db.shopping.where('productId').equals(id).delete();
    await db.products.delete(id);
  });
}

/** Warnung, wenn schon genug Vorrat da ist */
export async function stockWarning(productId: number): Promise<string | null> {
  const p = await db.products.get(productId);
  if (!p) return null;
  const items = await db.items.where('productId').equals(productId).toArray();
  const sealed = items.filter((i) => i.state === 'sealed').length;
  if (sealed >= Math.max(1, p.minSealed || 0)) {
    return `Du hast bereits ${sealed} ungeöffnete${sealed === 1 ? 's Exemplar' : ''} „${p.name}“ im Vorrat.`;
  }
  return null;
}

// ---------- Einkaufsliste ----------

export async function syncShopping(settings: Settings) {
  const { products, items, fills } = await loadAll();
  const entries = await db.shopping.toArray();
  const needs = new Map<number, Summary>();
  for (const p of products) {
    const s = summarize(p, items, fills, settings);
    if (s.needsRestock) needs.set(p.id!, s);
  }
  for (const e of entries) {
    if (e.auto && !e.checked && e.productId != null && !needs.has(e.productId)) await db.shopping.delete(e.id!);
  }
  for (const [pid, s] of needs) {
    if (entries.some((e) => e.productId === pid)) continue;
    await db.shopping.add({
      productId: pid,
      text: [s.product.brand, s.product.name].filter(Boolean).join(' '),
      store: s.product.store || 'Sonstiges',
      qty: s.restockQty,
      checked: false,
      auto: true,
      createdAt: Date.now(),
    });
  }
}

/** Abgehakte Einträge einbuchen. Gibt die Zahl eingebuchter Exemplare zurück. */
export async function checkoutShopping(defaultLocation: string): Promise<number> {
  const done = (await db.shopping.toArray()).filter((e) => e.checked);
  let n = 0;
  for (const e of done) {
    if (e.productId != null && (await db.products.get(e.productId))) {
      const loc = await lastLocation(e.productId, defaultLocation);
      await addSealed(e.productId, e.qty, loc);
      n += e.qty;
    }
    await db.shopping.delete(e.id!);
  }
  return n;
}

export async function shoppingText(): Promise<string> {
  const entries = (await db.shopping.toArray()).filter((e) => !e.checked);
  const byStore = new Map<string, string[]>();
  for (const e of entries) {
    const list = byStore.get(e.store) ?? [];
    list.push(`- ${e.qty > 1 ? e.qty + '× ' : ''}${e.text}`);
    byStore.set(e.store, list);
  }
  return [...byStore.entries()].map(([s, l]) => `${s}:\n${l.join('\n')}`).join('\n\n');
}

/** Für Bring: ein Artikel pro Zeile, ohne Überschriften */
export async function bringText(): Promise<string> {
  const entries = (await db.shopping.toArray()).filter((e) => !e.checked);
  return entries.map((e) => (e.qty > 1 ? `${e.text} (${e.qty}x)` : e.text)).join('\n');
}
