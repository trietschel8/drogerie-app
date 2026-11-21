import { useEffect, useState, type ReactNode } from 'react';
import { db, type Item } from './db';
import { consumeItem, openItem, setFill, type Summary, inDays, isSensitive } from './logic';
import { useNav } from './hooks';

export const FILL_STEPS: { label: string; value: number }[] = [
  { label: 'voll', value: 100 },
  { label: '¾', value: 75 },
  { label: '½', value: 50 },
  { label: '¼', value: 25 },
  { label: 'fast leer', value: 10 },
  { label: 'leer', value: 0 },
];

export function FillBar({ fill, onClick }: { fill: number | null; onClick?: () => void }) {
  const cls = fill == null ? 'none' : fill <= 10 ? 'crit' : fill <= 25 ? 'low' : 'ok';
  return (
    <button type="button" className={`fillbar ${cls}`} onClick={onClick} aria-label="Füllstand ändern">
      <span className="fillbar-track">
        <span className="fillbar-value" style={{ width: `${fill ?? 0}%` }} />
      </span>
      <span className="fillbar-label">{fill == null ? 'Vorrat' : `${fill} %`}</span>
    </button>
  );
}

export function FillButtons({ item, onDone }: { item: Item; onDone?: (v: number) => void }) {
  const nav = useNav();
  return (
    <div className="fillbtns">
      {FILL_STEPS.map((s) => (
        <button
          key={s.label}
          type="button"
          className={`fillbtn ${s.value === 0 ? 'is-empty' : ''} ${Math.abs(item.fill - s.value) < 6 ? 'active' : ''}`}
          onClick={async () => {
            if (s.value === 0) {
              const next = await consumeItem(item);
              nav.toast(next ? 'Ausgebucht. Ein Vorratsexemplar ist jetzt geöffnet.' : 'Ausgebucht.');
            } else {
              await setFill(item, s.value);
            }
            onDone?.(s.value);
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Schnell-Füllstand aus der Liste: 1. Tipp öffnet, 2. Tipp setzt */
export function FillSheet({ productId, onClose }: { productId: number; onClose: () => void }) {
  const [data, setData] = useState<{ name: string; items: Item[] } | null>(null);
  useEffect(() => {
    (async () => {
      const p = await db.products.get(productId);
      const items = await db.items.where('productId').equals(productId).toArray();
      setData({ name: p?.name ?? '', items: items.filter((i) => i.state !== 'used') });
    })();
  }, [productId]);
  if (!data) return null;
  const open = data.items.filter((i) => i.state === 'open');
  const sealed = data.items.filter((i) => i.state === 'sealed');
  return (
    <Sheet title={data.name} onClose={onClose}>
      {open.map((it) => (
        <div key={it.id} className="sheet-item">
          {open.length > 1 && <div className="muted">Geöffnet · {it.location}</div>}
          <FillButtons item={it} onDone={onClose} />
        </div>
      ))}
      {!open.length && sealed.length > 0 && (
        <button
          className="btn primary block"
          onClick={async () => {
            await openItem(sealed[0]);
            onClose();
          }}
        >
          Vorratsexemplar öffnen ({sealed.length} da)
        </button>
      )}
      {!open.length && !sealed.length && <p className="muted">Nichts mehr da.</p>}
    </Sheet>
  );
}

export function Thumb({ src, name }: { src?: string; name: string }) {
  return src ? (
    <img className="thumb" src={src} alt="" loading="lazy" />
  ) : (
    <div className="thumb placeholder" aria-hidden>{name.slice(0, 1).toUpperCase()}</div>
  );
}

export function ExpiryBadge({ s }: { s: Summary }) {
  const e = s.nextExpiry;
  if (!e || e.status === 'ok' || e.status === 'none') return null;
  const strong = isSensitive(s.product);
  return (
    <span className={`badge ${e.status} ${strong ? 'strong' : ''}`}>
      {strong ? '⚠ ' : ''}
      {e.status === 'expired' ? 'abgelaufen' : `läuft ${inDays(e.days)} ab`}
    </span>
  );
}

export function ProductRow({ s, onOpen }: { s: Summary; onOpen: () => void }) {
  const nav = useNav();
  const p = s.product;
  return (
    <div className="row">
      <button className="row-main" onClick={onOpen}>
        <Thumb src={p.image} name={p.name} />
        <span className="row-text">
          <span className="row-title">{p.name}</span>
          <span className="row-sub">
            {[p.brand, `${s.open.length} offen · ${s.sealed.length} Vorrat`].filter(Boolean).join(' · ')}
          </span>
          <span className="row-badges">
            <ExpiryBadge s={s} />
            {s.needsRestock && <span className="badge restock">nachkaufen</span>}
            {p.staple && <span className="badge staple">★</span>}
          </span>
        </span>
      </button>
      <FillBar fill={s.fill} onClick={() => nav.fillSheet(p.id!)} />
    </div>
  );
}

export function ChipEditor({ values, onChange, placeholder }: { values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (t && !values.includes(t)) onChange([...values, t]);
    setText('');
  };
  return (
    <div>
      <div className="chips">
        {values.map((v) => (
          <span className="chip" key={v}>
            {v}
            <button aria-label={`${v} entfernen`} onClick={() => onChange(values.filter((x) => x !== v))}>✕</button>
          </span>
        ))}
      </div>
      <div className="inline">
        <input value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add}>Hinzufügen</button>
      </div>
    </div>
  );
}

export function Header({ title, back, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const nav = useNav();
  return (
    <header className="topbar">
      {back ? <button className="icon-btn" onClick={nav.pop} aria-label="Zurück">‹</button> : <span className="spacer" />}
      <h1>{title}</h1>
      {right ?? <span className="spacer" />}
    </header>
  );
}
