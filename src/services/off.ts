import type { Unit } from '../db';
import { fetchImage } from './image';

export interface LookupResult {
  name: string;
  brand: string;
  size?: number;
  unit?: Unit;
  paoMonths?: number;
  category?: string;
  image?: string;
  source: string;
}

const HOSTS = [
  ['openbeautyfacts', 'Open Beauty Facts'],
  ['openfoodfacts', 'Open Food Facts'],
  ['openproductsfacts', 'Open Products Facts'],
] as const;

const CATEGORY_HINTS: [RegExp, string][] = [
  [/beard|bart/i, 'Bartpflege'],
  [/shampoo|conditioner|hair|haar|spülung/i, 'Haarpflege'],
  [/tooth|zahn|mouth|mund|dental/i, 'Mund/Zahn'],
  [/shower|dusch|bath|bad|soap|seife/i, 'Dusche/Bad'],
  [/deodorant|deo|antiperspirant/i, 'Deo'],
  [/shav|rasier|razor/i, 'Rasur'],
  [/sun|sonnen|spf/i, 'Sonnenschutz'],
  [/make-?up|mascara|lipstick|lippen|foundation|nail|nagel/i, 'Make-up'],
  [/cream|creme|lotion|skin|haut|face|gesicht|body/i, 'Hautpflege'],
  [/deterg|wasch|laundry|wäsche/i, 'Wäsche'],
  [/clean|reinig|spül|dish/i, 'Haushalt/Reinigung'],
];

export function parseQuantity(q?: string): { size?: number; unit?: Unit } {
  if (!q) return {};
  const m = q.replace(',', '.').match(/([\d.]+)\s*(ml|l|g|kg|stück|stk|st)\b/i);
  if (!m) return {};
  let size = parseFloat(m[1]);
  const u = m[2].toLowerCase();
  if (u === 'l') size *= 1000;
  if (u === 'kg') size *= 1000;
  const unit: Unit = u === 'ml' || u === 'l' ? 'ml' : u === 'g' || u === 'kg' ? 'g' : 'Stück';
  return { size, unit };
}

export async function lookupEAN(ean: string): Promise<LookupResult | null> {
  const fields = 'product_name,product_name_de,brands,image_front_url,image_url,quantity,categories_tags,periods_after_opening';
  for (const [host, label] of HOSTS) {
    try {
      const res = await fetch(`https://world.${host}.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=${fields}`);
      if (!res.ok) continue;
      const data = await res.json();
      if (data.status !== 1 || !data.product) continue;
      const p = data.product;
      const name: string = p.product_name_de || p.product_name || '';
      if (!name && !p.brands) continue;
      const tags = (p.categories_tags ?? []).join(' ') + ' ' + name;
      const category = CATEGORY_HINTS.find(([re]) => re.test(tags))?.[1];
      const pao = String(p.periods_after_opening ?? '').match(/(\d+)/);
      const imgUrl = p.image_front_url || p.image_url;
      return {
        name,
        brand: String(p.brands ?? '').split(',')[0].trim(),
        ...parseQuantity(p.quantity),
        paoMonths: pao ? Number(pao[1]) : undefined,
        category,
        image: imgUrl ? await fetchImage(imgUrl) : undefined,
        source: label,
      };
    } catch {
      /* nächste Datenbank versuchen */
    }
  }
  return null;
}
