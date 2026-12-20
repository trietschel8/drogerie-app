import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type ShopEntry } from '../db';
import { bringText, checkoutShopping, shoppingText, stockWarning, syncShopping } from '../logic';
import { Header } from '../components';
import { useNav, useSettings } from '../hooks';

export function Shopping() {
  const nav = useNav();
  const settings = useSettings();
  const entries = useLiveQuery(() => db.shopping.toArray(), []);
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const [text, setText] = useState('');
  const [store, setStore] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    syncShopping(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.leadDays]);

  const match = products.find((p) => p.name.toLowerCase() === text.trim().toLowerCase());
  useEffect(() => {
    if (match) stockWarning(match.id!).then(setWarning);
    else setWarning(null);
  }, [match]);

  if (!entries) return null;
  const groups = new Map<string, ShopEntry[]>();
  for (const e of [...entries].sort((a, b) => Number(a.checked) - Number(b.checked) || a.text.localeCompare(b.text, 'de'))) {
    groups.set(e.store, [...(groups.get(e.store) ?? []), e]);
  }
  const order = [...settings.stores];
  const sorted = [...groups.entries()].sort((a, b) => {
    const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const checkedCount = entries.filter((e) => e.checked).length;

  const add = async () => {
    const t = text.trim();
    if (!t) return;
    await db.shopping.add({
      productId: match?.id, text: match ? [match.brand, match.name].filter(Boolean).join(' ') : t,
      store: store || match?.store || 'Sonstiges', qty: 1, checked: false, auto: false, createdAt: Date.now(),
    });
    setText('');
  };

  const share = async () => {
    const t = await shoppingText();
    if (!t) return nav.toast('Die Liste ist leer.');
    if (navigator.share) {
      try { await navigator.share({ text: `Einkaufsliste\n\n${t}` }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    await navigator.clipboard.writeText(`Einkaufsliste\n\n${t}`);
    nav.toast('Liste kopiert');
  };

  const copyForBring = async () => {
    if (!entries?.some((e) => !e.checked)) return nav.toast('Die Liste ist leer.');
    const ok = 'Kopiert. In Bring oben ins Suchfeld tippen, gedrückt halten und „Einsetzen“ wählen.';
    try {
      // Safari erlaubt das Kopieren nur direkt beim Tippen, deshalb ClipboardItem mit Promise
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const blob = bringText().then((t) => new Blob([t], { type: 'text/plain' }));
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      } else {
        await navigator.clipboard.writeText(await bringText());
      }
      nav.toast(ok);
    } catch {
      nav.toast('Kopieren hat nicht geklappt. Bitte noch einmal tippen.');
    }
  };

  return (
    <div className="screen">
      <Header title="Einkauf" right={<button className="icon-btn" onClick={share} aria-label="Liste teilen">⇪</button>} />
      <div className="content">
        <div className="addbar">
          <input placeholder="Etwas hinzufügen …" list="shop-products" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <datalist id="shop-products">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
          <select value={store} onChange={(e) => setStore(e.target.value)} aria-label="Geschäft">
            <option value="">{match?.store || 'Geschäft'}</option>
            {settings.stores.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button className="btn primary" onClick={add} disabled={!text.trim()}>+</button>
        </div>
        {warning && <p className="warn">{warning}</p>}

        {entries.some((e) => !e.checked) && (
          <button className="btn block bring" onClick={copyForBring}>Liste für Bring kopieren</button>
        )}
        {entries.length === 0 && <p className="muted center">Nichts zu kaufen. Produkte, die knapp werden, erscheinen hier automatisch.</p>}

        {sorted.map(([s, list]) => (
          <section key={s}>
            <h2>{s} <span className="count">{list.filter((e) => !e.checked).length}</span></h2>
            {list.map((e) => (
              <div key={e.id} className={`shop-row ${e.checked ? 'checked' : ''}`}>
                <button className="check" aria-label={e.checked ? 'Haken entfernen' : 'Abhaken'} onClick={() => db.shopping.update(e.id!, { checked: !e.checked })}>
                  {e.checked ? '✓' : ''}
                </button>
                <span className="shop-text" onClick={() => db.shopping.update(e.id!, { checked: !e.checked })}>
                  {e.text}
                  {e.auto && <small> automatisch</small>}
                </span>
                <div className="qty">
                  <button onClick={() => (e.qty > 1 ? db.shopping.update(e.id!, { qty: e.qty - 1 }) : db.shopping.delete(e.id!))} aria-label="weniger">−</button>
                  <span>{e.qty}</span>
                  <button onClick={() => db.shopping.update(e.id!, { qty: e.qty + 1 })} aria-label="mehr">+</button>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
      {checkedCount > 0 && (
        <div className="actionbar">
          {!confirm ? (
            <button className="btn primary block" onClick={() => setConfirm(true)}>{checkedCount} gekauft – einbuchen</button>
          ) : (
            <>
              <button className="btn" onClick={() => setConfirm(false)}>Abbrechen</button>
              <button className="btn primary" onClick={async () => {
                const n = await checkoutShopping(settings.locations[0] ?? '');
                setConfirm(false);
                nav.toast(n ? `${n} Exemplar${n > 1 ? 'e' : ''} als Vorrat eingebucht` : 'Liste aktualisiert');
                syncShopping(settings);
              }}>Ja, in den Vorrat</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
