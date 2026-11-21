import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext } from 'react';
import { db, DEFAULT_SETTINGS, type Settings } from './db';
import { summarize, type Summary } from './logic';
import type { Prefill } from './screens/ProductForm';

export function useSettings(): Settings {
  const row = useLiveQuery(() => db.kv.get('settings'), []);
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export function useSummaries(): Summary[] | undefined {
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const [products, items, fills] = await Promise.all([
      db.products.toArray(),
      db.items.where('state').anyOf('open', 'sealed').toArray(),
      db.fills.toArray(),
    ]);
    return { products, items, fills };
  }, []);
  if (!data) return undefined;
  const sums = data.products.map((p) => summarize(p, data.items, data.fills, settings));
  sums.sort((a, b) => a.product.name.localeCompare(b.product.name, 'de'));
  return sums;
}

export type View =
  | { kind: 'add' }
  | { kind: 'form'; productId?: number; prefill?: Prefill }
  | { kind: 'product'; id: number }
  | { kind: 'check' };

export interface Nav {
  push: (v: View) => void;
  pop: () => void;
  replace: (v: View) => void;
  reset: () => void;
  toast: (msg: string) => void;
  fillSheet: (productId: number) => void;
}

export const NavContext = createContext<Nav>(null as unknown as Nav);
export const useNav = () => useContext(NavContext);
