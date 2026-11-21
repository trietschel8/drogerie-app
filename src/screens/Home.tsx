import { Header, ProductRow } from '../components';
import { useNav, useSettings, useSummaries } from '../hooks';
import type { Summary } from '../logic';

export function Home({ goTab }: { goTab: (t: 'bestand' | 'einkauf' | 'mehr') => void }) {
  const nav = useNav();
  const settings = useSettings();
  const sums = useSummaries();
  if (!sums) return null;
  const withStock = sums.filter((s) => s.open.length + s.sealed.length > 0);
  const restock = sums.filter((s) => s.needsRestock);
  const expired = sums.filter((s) => s.nextExpiry?.status === 'expired');
  const soon = sums.filter((s) => s.nextExpiry?.status === 'soon');
  const low = sums.filter((s) => s.lowFill && !s.needsRestock);
  const hamster = sums.filter((s) => s.hamster.length);
  const backupDue = sums.length > 0 && (!settings.lastBackup || Date.now() - settings.lastBackup > 30 * 86_400_000);
  const weeklyDue = settings.weeklyCheck && sums.some((s) => s.open.length) && (settings.lastWeeklyCheck ?? 0) < Date.now() - 7 * 86_400_000;

  const section = (title: string, list: Summary[], cls = '') =>
    list.length > 0 && (
      <section className={cls}>
        <h2>{title} <span className="count">{list.length}</span></h2>
        {list.slice(0, 6).map((s) => <ProductRow key={s.product.id} s={s} onOpen={() => nav.push({ kind: 'product', id: s.product.id! })} />)}
        {list.length > 6 && <button className="btn ghost block" onClick={() => goTab('bestand')}>Alle anzeigen</button>}
      </section>
    );

  return (
    <div className="screen">
      <Header title="Drogerie" />
      <div className="content">
        {sums.length === 0 ? (
          <div className="empty">
            <p className="big-emoji">🧴</p>
            <h2>Noch nichts erfasst</h2>
            <p className="muted">Tippe unten auf <b>+</b> und scanne den Barcode deines ersten Produkts.</p>
          </div>
        ) : (
          <>
            <div className="stats">
              <button className="stat" onClick={() => goTab('bestand')}><b>{withStock.length}</b><span>Produkte</span></button>
              <button className="stat warn-stat" onClick={() => goTab('einkauf')}><b>{restock.length}</b><span>nachkaufen</span></button>
              <div className="stat"><b>{soon.length + expired.length}</b><span>läuft ab</span></div>
              <div className="stat"><b>{low.length}</b><span>fast leer</span></div>
            </div>
            {backupDue && (
              <button className="banner" onClick={() => goTab('mehr')}>
                💾 {settings.lastBackup ? 'Dein letztes Backup ist über 30 Tage alt.' : 'Du hast noch kein Backup gemacht.'} Jetzt sichern?
              </button>
            )}
            {weeklyDue && (
              <button className="banner" onClick={() => nav.push({ kind: 'check' })}>✋ Füllstände kurz prüfen? Dauert eine Minute.</button>
            )}
            {section('Abgelaufen', expired, 'alert')}
            {section('Nachkaufen', restock)}
            {section(`Läuft in ${settings.expiryWindowDays} Tagen ab`, soon)}
            {section('Fast leer', low)}
            {section('Zu viel Vorrat (läuft vorher ab)', hamster)}
          </>
        )}
      </div>
    </div>
  );
}
