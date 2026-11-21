import { useEffect, useRef, useState } from 'react';
import { db, saveSettings, type Item, type Product } from '../db';
import { FillButtons, Header, Thumb } from '../components';
import { useNav } from '../hooks';

/** Wöchentlicher Schnell-Durchgang: Produkt für Produkt, Füllstand antippen oder wischen */
export function QuickCheck() {
  const nav = useNav();
  const [list, setList] = useState<{ item: Item; product: Product }[] | null>(null);
  const [idx, setIdx] = useState(0);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    (async () => {
      const items = await db.items.where('state').equals('open').toArray();
      const products = new Map((await db.products.toArray()).map((p) => [p.id, p]));
      setList(items.filter((i) => products.has(i.productId)).map((item) => ({ item, product: products.get(item.productId)! })));
    })();
  }, []);

  const next = () => setIdx((i) => i + 1);
  useEffect(() => {
    if (list && idx >= list.length) saveSettings({ lastWeeklyCheck: Date.now() });
  }, [idx, list]);

  if (!list) return null;
  const cur = list[idx];
  return (
    <div className="screen">
      <Header title="Füllstände prüfen" back />
      <div className="content"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current != null && Math.abs(e.changedTouches[0].clientX - touchX.current) > 60) next();
          touchX.current = null;
        }}>
        {!cur ? (
          <div className="empty">
            <p className="big-emoji">✅</p>
            <h2>Fertig!</h2>
            <p className="muted">{list.length} Produkte geprüft.</p>
            <button className="btn primary block" onClick={nav.pop}>Zurück</button>
          </div>
        ) : (
          <div className="check-card">
            <p className="muted center">{idx + 1} von {list.length} · wischen zum Überspringen</p>
            <Thumb src={cur.product.image} name={cur.product.name} />
            <h2 className="center">{cur.product.name}</h2>
            <p className="muted center">{[cur.product.brand, cur.item.location].filter(Boolean).join(' · ')} · aktuell {cur.item.fill} %</p>
            <FillButtons key={cur.item.id} item={cur.item} onDone={next} />
            <button className="btn block ghost" onClick={next}>Unverändert – weiter</button>
          </div>
        )}
      </div>
    </div>
  );
}
