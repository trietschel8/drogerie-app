import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Product, type Rating, type Unit } from '../db';
import { addSealed, stockWarning, todayISO } from '../logic';
import { Header } from '../components';
import { FILL_STEPS } from '../components';
import { useNav, useSettings } from '../hooks';
import { compressImage } from '../services/image';

export interface Prefill {
  name?: string;
  brand?: string;
  category?: string;
  size?: number | null;
  unit?: Unit | null;
  paoMonths?: number | null;
  ean?: string;
  image?: string;
  bestBefore?: string | null;
  fill?: number | null;
  fillConfidence?: string | null;
  uncertain?: string[];
  avoidFound?: string[];
  source?: string;
  /** Füllstand wurde nicht automatisch geschätzt */
  askFill?: boolean;
}

const RATINGS: { value: Rating; label: string }[] = [
  { value: '', label: '–' },
  { value: 'gern', label: 'gerne wieder' },
  { value: 'okay', label: 'okay' },
  { value: 'nein', label: 'nicht mehr kaufen' },
  { value: 'unvertraeglich', label: 'vertrage ich nicht' },
];

const PAO = [null, 3, 6, 9, 12, 18, 24, 36];

export function ProductForm({ productId, prefill }: { productId?: number; prefill?: Prefill }) {
  const nav = useNav();
  const settings = useSettings();
  const existing = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const isEdit = productId != null;
  const pf = prefill ?? {};
  const unc = new Set(pf.uncertain ?? []);

  const [p, setP] = useState<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>({
    name: pf.name ?? '',
    brand: pf.brand ?? '',
    category: pf.category ?? '',
    size: pf.size ?? null,
    unit: pf.unit ?? 'ml',
    store: '',
    price: null,
    rating: '',
    staple: false,
    minSealed: 0,
    thresholdPct: null,
    paoMonths: pf.paoMonths ?? null,
    ean: pf.ean ?? '',
    notes: '',
    image: pf.image,
  });
  const [openCount, setOpenCount] = useState(1);
  const [sealedCount, setSealedCount] = useState(0);
  const [location, setLocation] = useState('');
  const [bestBefore, setBestBefore] = useState(pf.bestBefore ?? '');
  const [openedAt, setOpenedAt] = useState(todayISO());
  const [fill, setFill] = useState<number>(pf.fill ?? 100);
  const [fillTouched, setFillTouched] = useState(pf.fill != null);
  const [more, setMore] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    db.products.get(productId).then((prod) => {
      if (prod) {
        const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = prod;
        setP(rest);
      }
    });
  }, [isEdit, productId]);

  useEffect(() => {
    if (!location && settings.locations.length) setLocation(settings.locations[0]);
  }, [settings.locations, location]);

  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]) => setP((old) => ({ ...old, [k]: v }));
  const match = !isEdit && p.name.trim()
    ? existing.find((e) => e.name.toLowerCase() === p.name.trim().toLowerCase() && (!p.brand || e.brand.toLowerCase() === p.brand.toLowerCase()))
    : undefined;
  const cls = (field: string) => (unc.has(field) ? 'field uncertain' : 'field');

  const addToExisting = async () => {
    if (!match) return;
    const warn = await stockWarning(match.id!);
    await addSealed(match.id!, Math.max(1, sealedCount + openCount), location, bestBefore || undefined);
    nav.toast(warn ? `Eingebucht. Hinweis: ${warn}` : `Bei „${match.name}“ eingebucht.`);
    nav.reset();
  };

  const save = async (next: boolean) => {
    if (!p.name.trim()) return;
    setSaving(true);
    const now = Date.now();
    const clean = { ...p, name: p.name.trim(), brand: p.brand.trim(), updatedAt: now };
    if (isEdit) {
      await db.products.update(productId, clean);
      nav.toast('Gespeichert');
      nav.pop();
      return;
    }
    const id = await db.products.add({ ...clean, createdAt: now });
    const today = todayISO();
    for (let i = 0; i < openCount; i++) {
      const f = i === 0 ? fill : 100;
      const itemId = await db.items.add({
        productId: id, state: 'open', location, fill: f, bestBefore: bestBefore || undefined, openedAt, addedAt: today,
      });
      await db.fills.add({ itemId, productId: id, at: now, fill: f });
    }
    await addSealed(id, sealedCount, location, bestBefore || undefined);
    nav.toast(`„${clean.name}“ gespeichert`);
    if (next) nav.replace({ kind: 'add' });
    else nav.reset();
  };

  const brands = [...new Set(existing.map((e) => e.brand).filter(Boolean))];

  return (
    <div className="screen">
      <Header title={isEdit ? 'Produkt bearbeiten' : 'Neues Produkt'} back />
      <div className="content form">
        {pf.source && <p className="info">Daten aus {pf.source}. Bitte kurz prüfen.</p>}
        {unc.size > 0 && <p className="info uncertain-note">Gelb markierte Felder sind unsicher erkannt.</p>}
        {pf.avoidFound && pf.avoidFound.length > 0 && (
          <p className="warn">⚠ Enthält Inhaltsstoffe, die du meiden willst: {pf.avoidFound.join(', ')}</p>
        )}

        <div className="photo-field">
          {p.image ? <img src={p.image} alt="" /> : <div className="thumb placeholder big">📷</div>}
          <label className="btn">
            {p.image ? 'Foto ändern' : 'Foto hinzufügen'}
            <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) set('image', await compressImage(f));
            }} />
          </label>
        </div>

        <label className={cls('name')}>
          <span>Name *</span>
          <input value={p.name} list="names" autoFocus={!pf.name} onChange={(e) => set('name', e.target.value)} placeholder="z. B. Repair Shampoo" />
          <datalist id="names">{existing.map((e) => <option key={e.id} value={e.name} />)}</datalist>
        </label>

        {match && (
          <div className="info">
            „{match.name}“ gibt es schon.
            <button className="btn primary block" onClick={addToExisting}>Stattdessen dort +1 einbuchen</button>
          </div>
        )}

        <label className={cls('brand')}>
          <span>Marke</span>
          <input value={p.brand} list="brands" onChange={(e) => set('brand', e.target.value)} />
          <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        </label>

        <label className={cls('category')}>
          <span>Kategorie</span>
          <select value={p.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">–</option>
            {[...new Set([...settings.categories, p.category].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>

        <div className="two">
          <label className={cls('size')}>
            <span>Füllmenge</span>
            <input inputMode="decimal" value={p.size ?? ''} onChange={(e) => set('size', e.target.value ? Number(e.target.value.replace(',', '.')) : null)} />
          </label>
          <label className="field">
            <span>Einheit</span>
            <select value={p.unit} onChange={(e) => set('unit', e.target.value as Unit)}>
              <option>ml</option><option>g</option><option>Stück</option>
            </select>
          </label>
        </div>

        {!isEdit && (
          <fieldset className="box">
            <legend>Bestand</legend>
            <div className="two">
              <Stepper label="Geöffnet" value={openCount} onChange={setOpenCount} />
              <Stepper label="Ungeöffnet" value={sealedCount} onChange={setSealedCount} />
            </div>
            <label className="field">
              <span>Lagerort</span>
              <select value={location} onChange={(e) => setLocation(e.target.value)}>
                {settings.locations.map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            {openCount > 0 && (
              <div className={`field ${pf.askFill && !fillTouched ? 'uncertain' : ''}`}>
                <span>Füllstand {pf.fillConfidence ? `(KI-Schätzung, Sicherheit ${pf.fillConfidence})` : ''}</span>
                {pf.askFill && !fillTouched && <small>Nicht vom Foto erkennbar. Wie voll ist es ungefähr?</small>}
                <div className="fillbtns">
                  {FILL_STEPS.filter((s) => s.value > 0).map((s) => (
                    <button key={s.label} type="button" className={`fillbtn ${fill === s.value ? 'active' : ''}`}
                      onClick={() => { setFill(s.value); setFillTouched(true); }}>{s.label}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="two">
              <label className={cls('bestBefore')}>
                <span>MHD</span>
                <input type="date" value={bestBefore} onChange={(e) => setBestBefore(e.target.value)} />
              </label>
              {openCount > 0 && (
                <label className="field">
                  <span>Geöffnet am</span>
                  <input type="date" value={openedAt} onChange={(e) => setOpenedAt(e.target.value)} />
                </label>
              )}
            </div>
          </fieldset>
        )}

        <label className={cls('paoMonths')}>
          <span>Haltbar nach dem Öffnen (PAO-Symbol)</span>
          <select value={p.paoMonths ?? ''} onChange={(e) => set('paoMonths', e.target.value ? Number(e.target.value) : null)}>
            {PAO.map((m) => <option key={String(m)} value={m ?? ''}>{m ? `${m} Monate` : 'unbekannt'}</option>)}
          </select>
        </label>

        {!more && <button className="btn block ghost" onClick={() => setMore(true)}>Weitere Angaben (Geschäft, Nachkauf, Bewertung …)</button>}
        {more && (
          <>
            <label className="field">
              <span>Bevorzugtes Geschäft</span>
              <select value={p.store} onChange={(e) => set('store', e.target.value)}>
                <option value="">–</option>
                {[...new Set([...settings.stores, p.store].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Preis (€)</span>
              <input inputMode="decimal" value={p.price ?? ''} onChange={(e) => set('price', e.target.value ? Number(e.target.value.replace(',', '.')) : null)} />
            </label>
            <label className="toggle">
              <input type="checkbox" checked={p.staple} onChange={(e) => set('staple', e.target.checked)} />
              <span>Stammprodukt – darf nie ausgehen</span>
            </label>
            <div className="two">
              <Stepper label="Mindestens ungeöffnet im Vorrat" value={p.minSealed} onChange={(v) => set('minSealed', v)} />
              <label className="field">
                <span>Nachkaufen unter</span>
                <select value={p.thresholdPct ?? ''} onChange={(e) => set('thresholdPct', e.target.value ? Number(e.target.value) : null)}>
                  <option value="">automatisch</option>
                  {[10, 20, 30, 50].map((v) => <option key={v} value={v}>{v} %</option>)}
                </select>
              </label>
            </div>
            <div className="field">
              <span>Bewertung</span>
              <div className="segmented wrap">
                {RATINGS.map((r) => (
                  <button key={r.value} type="button" className={p.rating === r.value ? 'active' : ''} onClick={() => set('rating', r.value)}>{r.label}</button>
                ))}
              </div>
            </div>
            <label className="field">
              <span>Notizen</span>
              <textarea rows={3} value={p.notes} onChange={(e) => set('notes', e.target.value)} />
            </label>
            <label className="field">
              <span>EAN / Barcode</span>
              <input inputMode="numeric" value={p.ean ?? ''} onChange={(e) => set('ean', e.target.value)} />
            </label>
          </>
        )}
      </div>
      <div className="actionbar">
        {!isEdit && <button className="btn" disabled={!p.name.trim() || saving} onClick={() => save(true)}>Speichern & nächstes</button>}
        <button className="btn primary" disabled={!p.name.trim() || saving} onClick={() => save(false)}>Speichern</button>
      </div>
    </div>
  );
}

export function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="stepper">
        <button type="button" onClick={() => onChange(Math.max(0, value - 1))} aria-label="weniger">−</button>
        <output>{value}</output>
        <button type="button" onClick={() => onChange(value + 1)} aria-label="mehr">+</button>
      </div>
    </div>
  );
}
