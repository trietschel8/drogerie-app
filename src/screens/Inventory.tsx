import { useMemo, useState } from 'react';
import { Header, ProductRow } from '../components';
import { useNav, useSettings, useSummaries } from '../hooks';
import type { Summary } from '../logic';

type Status = '' | 'open' | 'sealed' | 'low' | 'expired' | 'empty';

export function Inventory() {
  const nav = useNav();
  const settings = useSettings();
  const sums = useSummaries();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [loc, setLoc] = useState('');
  const [store, setStore] = useState('');
  const [status, setStatus] = useState<Status>('');
  const [byLocation, setByLocation] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    if (!sums) return [];
    const needle = q.trim().toLowerCase();
    return sums.filter((s) => {
      const p = s.product;
      if (needle && !`${p.name} ${p.brand} ${p.category} ${p.notes}`.toLowerCase().includes(needle)) return false;
      if (cat && p.category !== cat) return false;
      if (store && p.store !== store) return false;
      if (loc && ![...s.open, ...s.sealed].some((i) => i.location === loc)) return false;
      const has = s.open.length + s.sealed.length > 0;
      switch (status) {
        case 'open': return s.open.length > 0;
        case 'sealed': return s.sealed.length > 0;
        case 'low': return s.lowFill;
        case 'expired': return s.nextExpiry?.status === 'expired';
        case 'empty': return !has;
        default: return has || needle.length > 0;
      }
    });
  }, [sums, q, cat, loc, store, status]);

  const groups = useMemo(() => {
    if (!byLocation) return [['', filtered]] as [string, Summary[]][];
    const m = new Map<string, Summary[]>();
    for (const s of filtered) {
      const locs = new Set([...s.open, ...s.sealed].map((i) => i.location || 'ohne Lagerort'));
      if (!locs.size) locs.add('nicht zu Hause');
      for (const l of locs) m.set(l, [...(m.get(l) ?? []), s]);
    }
    const order = [...settings.locations, 'ohne Lagerort', 'nicht zu Hause'];
    return [...m.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [filtered, byLocation, settings.locations]);

  if (!sums) return null;
  const activeFilters = [cat, loc, store, status].filter(Boolean).length;
  const allStores = [...new Set([...settings.stores, ...sums.map((s) => s.product.store)].filter(Boolean))];

  return (
    <div className="screen">
      <Header title="Bestand" />
      <div className="content">
        <div className="searchbar">
          <input type="search" placeholder="Suchen (Name, Marke …)" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className={`btn ${activeFilters ? 'primary' : ''}`} onClick={() => setShowFilters(!showFilters)}>
            Filter{activeFilters ? ` (${activeFilters})` : ''}
          </button>
        </div>
        <div className="segmented">
          <button className={!byLocation ? 'active' : ''} onClick={() => setByLocation(false)}>A–Z</button>
          <button className={byLocation ? 'active' : ''} onClick={() => setByLocation(true)}>nach Lagerort</button>
        </div>
        {showFilters && (
          <div className="filters">
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Alle Kategorien</option>
              {settings.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={loc} onChange={(e) => setLoc(e.target.value)}>
              <option value="">Alle Lagerorte</option>
              {settings.locations.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={store} onChange={(e) => setStore(e.target.value)}>
              <option value="">Alle Geschäfte</option>
              {allStores.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              <option value="">Alles zu Hause</option>
              <option value="open">In Gebrauch</option>
              <option value="sealed">Im Vorrat</option>
              <option value="low">Fast leer</option>
              <option value="expired">Abgelaufen</option>
              <option value="empty">Nicht mehr da</option>
            </select>
            {activeFilters > 0 && <button className="btn ghost" onClick={() => { setCat(''); setLoc(''); setStore(''); setStatus(''); }}>Zurücksetzen</button>}
          </div>
        )}
        {filtered.length === 0 && (
          <p className="muted center">{q ? `„${q}“ hast du nicht zu Hause.` : 'Keine Produkte gefunden.'}</p>
        )}
        {groups.map(([g, list]) => (
          <section key={g}>
            {g && <h2>{g} <span className="count">{list.length}</span></h2>}
            {list.map((s) => <ProductRow key={s.product.id} s={s} onOpen={() => nav.push({ kind: 'product', id: s.product.id! })} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
