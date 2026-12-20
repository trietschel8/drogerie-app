import Dexie, { type Table } from 'dexie';

export type Unit = 'ml' | 'g' | 'Stück';
export type Rating = '' | 'gern' | 'okay' | 'nein' | 'unvertraeglich';
export type ItemState = 'open' | 'sealed' | 'used';

export interface Product {
  id?: number;
  name: string;
  brand: string;
  category: string;
  size?: number | null;
  unit: Unit;
  store: string;
  price?: number | null;
  rating: Rating;
  staple: boolean;
  /** Mindestbestand: so viele ungeöffnete Exemplare sollen immer da sein */
  minSealed: number;
  /** Nachkaufen, wenn das offene Exemplar unter diesen Füllstand fällt (Prozent) */
  thresholdPct: number | null;
  paoMonths?: number | null;
  ean?: string;
  notes: string;
  image?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Item {
  id?: number;
  productId: number;
  state: ItemState;
  location: string;
  /** Füllstand 0–100 */
  fill: number;
  /** Mindesthaltbarkeitsdatum YYYY-MM-DD */
  bestBefore?: string;
  /** Öffnungsdatum YYYY-MM-DD */
  openedAt?: string;
  addedAt: string;
  usedAt?: string;
}

export interface FillEvent {
  id?: number;
  itemId: number;
  productId: number;
  at: number;
  fill: number;
}

export interface ShopEntry {
  id?: number;
  productId?: number;
  text: string;
  store: string;
  qty: number;
  checked: boolean;
  auto: boolean;
  createdAt: number;
}

export interface Settings {
  categories: string[];
  locations: string[];
  stores: string[];
  expiryWindowDays: number;
  leadDays: number;
  aiEnabled: boolean;
  apiKey: string;
  model: string;
  avoidIngredients: string[];
  notifyRestock: boolean;
  notifyExpiry: boolean;
  weeklyCheck: boolean;
  lastWeeklyCheck: number | null;
  lastBackup: number | null;
  lastNotified: string | null;
  migrations?: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  categories: [
    'Haarpflege', 'Hautpflege', 'Mund/Zahn', 'Dusche/Bad', 'Deo', 'Rasur', 'Bartpflege', 'Make-up',
    'Sonnenschutz', 'Hygiene', 'Medizin/Apotheke', 'Haushalt/Reinigung', 'Wäsche', 'Sonstiges',
  ],
  locations: ['Bad', 'Gäste-WC', 'Küche', 'Keller', 'Reisetasche'],
  stores: ['dm', 'Rossmann', 'Müller', 'Apotheke', 'Supermarkt', 'Online'],
  expiryWindowDays: 30,
  leadDays: 7,
  aiEnabled: false,
  apiKey: '',
  model: 'claude-haiku-5-5',
  avoidIngredients: [],
  notifyRestock: true,
  notifyExpiry: true,
  weeklyCheck: false,
  lastWeeklyCheck: null,
  lastBackup: null,
  lastNotified: null,
};

class DrogerieDB extends Dexie {
  products!: Table<Product, number>;
  items!: Table<Item, number>;
  fills!: Table<FillEvent, number>;
  shopping!: Table<ShopEntry, number>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super('drogerie');
    this.version(1).stores({
      products: '++id, name, brand, category, store, ean',
      items: '++id, productId, state, location',
      fills: '++id, itemId, productId, at',
      shopping: '++id, productId, store, auto',
      kv: 'key',
    });
  }
}

export const db = new DrogerieDB();

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

/** Neue Standard-Kategorien auch bei bestehenden Installationen ergänzen (einmalig) */
export async function migrateSettings() {
  const s = await getSettings();
  const done = s.migrations ?? [];
  if (done.includes('bartpflege')) return;
  const cats = [...s.categories];
  if (!cats.includes('Bartpflege')) {
    const i = cats.indexOf('Rasur');
    cats.splice(i >= 0 ? i + 1 : cats.length, 0, 'Bartpflege');
  }
  await saveSettings({ categories: cats, migrations: [...done, 'bartpflege'] });
}

export async function saveSettings(patch: Partial<Settings>) {
  const cur = await getSettings();
  await db.kv.put({ key: 'settings', value: { ...cur, ...patch } });
}
