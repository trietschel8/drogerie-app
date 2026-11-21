import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from '../db';
import {
  addSealed, daysUntil, deleteProduct, expiryStatus, formatDate, inDays, isSensitive, itemExpiry, openItem, reachText,
  setFill, stockWarning, summarize,
} from '../logic';
import { FillButtons, Header, Thumb } from '../components';
import { useNav, useSettings } from '../hooks';
import { compressImage } from '../services/image';

const STATE = { open: 'Geöffnet', sealed: 'Ungeöffnet', used: 'Aufgebraucht' } as const;
const RATING: Record<string, string> = { gern: 'gerne wieder', okay: 'okay', nein: 'nicht mehr kaufen', unvertraeglich: 'vertrage ich nicht' };

export function ProductDetail({ id }: { id: number }) {
  const nav = useNav();
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const product = await db.products.get(id);
    const items = await db.items.where('productId').equals(id).toArray();
    const fills = await db.fills.where('productId').equals(id).toArray();
    return { product, items, fills };
  }, [id]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data) return null;
  const { product, items, fills } = data;
  if (!product) {
    return (
      <div className="screen"><Header title="Produkt" back /><div className="content"><p>Nicht gefunden.</p></div></div>
    );
  }
  const s = summarize(product, items.filter((i) => i.state !== 'used'), fills, settings);
  const active = items.filter((i) => i.state !== 'used').sort((a, b) => (a.state === b.state ? 0 : a.state === 'open' ? -1 : 1));
  const used = items.filter((i) => i.state === 'used');
  const history = [...fills].sort((a, b) => b.at - a.at).slice(0, 8);
  const lifespans = used.filter((i) => i.openedAt && i.usedAt)
    .map((i) => (new Date(i.usedAt!).getTime() - new Date(i.openedAt!).getTime()) / 86_400_000);
  const avgLife = lifespans.length ? Math.round(lifespans.reduce((a, b) => a + b, 0) / lifespans.length) : null;

  const fillByPhoto = async (item: Item, file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const { estimateFill } = await import('../services/ai');
      const r = await estimateFill(await compressImage(file, 1024, 0.8), settings);
      if (r.fillPercent == null) nav.toast('Füllstand auf dem Foto nicht erkennbar. Bitte antippen.');
      else {
        const v = Math.max(5, Math.round(r.fillPercent / 5) * 5);
        await setFill(item, v);
        nav.toast(`Füllstand ${v} % (Sicherheit: ${r.fillConfidence ?? 'unbekannt'})`);
      }
    } catch (e) {
      nav.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <Header title={product.name} back right={
        <button className="icon-btn" onClick={() => nav.push({ kind: 'form', productId: id })} aria-label="Bearbeiten">✎</button>
      } />
      <div className="content">
        <div className="detail-head">
          <Thumb src={product.image} name={product.name} />
          <div>
            <div className="row-title">{product.name}</div>
            <div className="muted">{[product.brand, product.category, product.size ? `${product.size} ${product.unit}` : ''].filter(Boolean).join(' · ')}</div>
            <div className="muted">{[product.store, product.price ? `${product.price.toFixed(2).replace('.', ',')} €` : '', RATING[product.rating]].filter(Boolean).join(' · ')}</div>
            {product.staple && <span className="badge staple">★ Stammprodukt</span>}
          </div>
        </div>

        {s.needsRestock && <p className="warn">Nachkaufen: {s.reason}</p>}
        {s.daysLeft != null && <p className="info">{reachText(s.daysLeft)} (inkl. Vorrat)</p>}
        {s.hamster.length > 0 && (
          <p className="warn">
            {s.hamster.length} Vorratsexemplar{s.hamster.length > 1 ? 'e werden' : ' wird'} wahrscheinlich nicht vor dem MHD aufgebraucht.
          </p>
        )}
        {product.notes && <p className="notes">{product.notes}</p>}

        <h2>Exemplare</h2>
        {active.length === 0 && <p className="muted">Keine Exemplare zu Hause.</p>}
        {active.map((it) => {
          const exp = itemExpiry(it, product);
          const st = expiryStatus(exp, settings.expiryWindowDays);
          return (
            <div key={it.id} className={`card ${st === 'expired' ? 'expired' : ''}`}>
              <div className="card-head">
                <b>{STATE[it.state]}</b>
                <select className="small" value={it.location} onChange={(e) => db.items.update(it.id!, { location: e.target.value })}>
                  {[...new Set([it.location, ...settings.locations])].filter(Boolean).map((l) => <option key={l}>{l}</option>)}
                </select>
              </div>
              <div className="muted">
                {it.openedAt && it.state === 'open' && `geöffnet ${formatDate(it.openedAt)} · `}
                {it.bestBefore && `MHD ${formatDate(it.bestBefore)} · `}
                {exp ? (
                  <span className={`badge ${st} ${isSensitive(product) && st !== 'ok' ? 'strong' : ''}`}>
                    {st === 'expired' ? `abgelaufen ${inDays(daysUntil(exp))}` : `haltbar bis ${formatDate(exp)}`}
                  </span>
                ) : 'kein Ablaufdatum'}
              </div>
              {it.state === 'open' ? (
                <>
                  <FillButtons item={it} />
                  {settings.aiEnabled && (
                    <label className="btn small-btn">
                      {busy ? 'Schätze …' : 'Füllstand per Foto'}
                      <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => fillByPhoto(it, e.target.files?.[0])} />
                    </label>
                  )}
                </>
              ) : (
                <div className="inline">
                  <button className="btn" onClick={() => openItem(it)}>Öffnen</button>
                  <input type="date" value={it.bestBefore ?? ''} aria-label="MHD" onChange={(e) => db.items.update(it.id!, { bestBefore: e.target.value || undefined })} />
                  <button className="btn ghost" onClick={() => db.items.delete(it.id!)} aria-label="Exemplar entfernen">Entfernen</button>
                </div>
              )}
            </div>
          );
        })}

        <div className="inline">
          <button className="btn" onClick={async () => {
            const warn = await stockWarning(id);
            await addSealed(id, 1, active[0]?.location || settings.locations[0] || '');
            nav.toast(warn ? `+1 eingebucht. ${warn}` : '+1 ungeöffnet eingebucht');
          }}>+1 Vorrat</button>
          <button className="btn" onClick={async () => {
            const warn = await stockWarning(id);
            const exists = await db.shopping.where('productId').equals(id).first();
            if (!exists) {
              await db.shopping.add({ productId: id, text: [product.brand, product.name].filter(Boolean).join(' '), store: product.store || 'Sonstiges', qty: 1, checked: false, auto: false, createdAt: Date.now() });
            }
            nav.toast(exists ? 'Steht schon auf der Einkaufsliste' : warn ? `Auf die Liste gesetzt. Hinweis: ${warn}` : 'Auf die Einkaufsliste gesetzt');
          }}>Auf Einkaufsliste</button>
        </div>

        {(history.length > 0 || avgLife) && <h2>Verlauf</h2>}
        {avgLife != null && <p className="muted">Ein Exemplar hält bei dir im Schnitt {avgLife} Tage ({lifespans.length}× aufgebraucht).</p>}
        <ul className="history">
          {history.map((h) => (
            <li key={h.id}><span>{new Date(h.at).toLocaleDateString('de-DE')}</span><span>{h.fill === 0 ? 'aufgebraucht' : `${h.fill} %`}</span></li>
          ))}
        </ul>

        <div className="danger-zone">
          {!confirmDelete ? (
            <button className="btn ghost danger" onClick={() => setConfirmDelete(true)}>Produkt löschen</button>
          ) : (
            <div className="inline">
              <span>Wirklich löschen?</span>
              <button className="btn danger" onClick={async () => { await deleteProduct(id); nav.toast('Gelöscht'); nav.pop(); }}>Ja, löschen</button>
              <button className="btn" onClick={() => setConfirmDelete(false)}>Abbrechen</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
