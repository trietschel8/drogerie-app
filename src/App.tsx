import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavContext, type Nav, type View } from './hooks';
import { FillSheet } from './components';
import { Home } from './screens/Home';
import { Inventory } from './screens/Inventory';
import { Shopping } from './screens/Shopping';
import { More } from './screens/More';
import { AddFlow } from './screens/AddFlow';
import { ProductForm } from './screens/ProductForm';
import { ProductDetail } from './screens/ProductDetail';
import { QuickCheck } from './screens/QuickCheck';
import { runChecks } from './services/notify';

type Tab = 'start' | 'bestand' | 'einkauf' | 'mehr';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'start', label: 'Start', icon: '⌂' },
  { id: 'bestand', label: 'Bestand', icon: '☰' },
  { id: 'einkauf', label: 'Einkauf', icon: '🛒' },
  { id: 'mehr', label: 'Mehr', icon: '⚙' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('start');
  const [stack, setStack] = useState<View[]>([]);
  const [toast, setToast] = useState('');
  const [sheet, setSheet] = useState<number | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), Math.max(3500, toast.length * 70));
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    runChecks().catch(() => {});
    const onVis = () => document.visibilityState === 'visible' && runChecks().catch(() => {});
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Zurück-Wischgeste / Browser-Zurück: Tiefe steht im History-Eintrag
  const depth = useRef(0);
  depth.current = stack.length;
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const d = (e.state as { depth?: number } | null)?.depth ?? 0;
      setStack((s) => s.slice(0, d));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const push = useCallback((v: View) => {
    history.pushState({ depth: depth.current + 1 }, '');
    setStack((s) => [...s, v]);
    window.scrollTo(0, 0);
  }, []);
  const pop = useCallback(() => {
    if (depth.current > 0) history.back();
  }, []);
  const replace = useCallback((v: View) => setStack((s) => [...s.slice(0, -1), v]), []);
  const reset = useCallback(() => {
    if (depth.current > 0) history.go(-depth.current);
  }, []);

  const nav: Nav = useMemo(() => ({ push, pop, replace, reset, toast: setToast, fillSheet: setSheet }), [push, pop, replace, reset]);
  const top = stack[stack.length - 1];

  let screen;
  if (top) {
    switch (top.kind) {
      case 'add': screen = <AddFlow key={stack.length} />; break;
      case 'form': screen = <ProductForm key={`${stack.length}-${top.productId ?? 'new'}`} productId={top.productId} prefill={top.prefill} />; break;
      case 'product': screen = <ProductDetail key={top.id} id={top.id} />; break;
      case 'check': screen = <QuickCheck />; break;
    }
  } else {
    screen =
      tab === 'start' ? <Home goTab={setTab} /> :
      tab === 'bestand' ? <Inventory /> :
      tab === 'einkauf' ? <Shopping /> : <More />;
  }

  return (
    <NavContext.Provider value={nav}>
      <div className="app">
        {screen}
        {!top && (
          <nav className="tabbar">
            {TABS.slice(0, 2).map((t) => (
              <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
                <span className="tab-icon">{t.icon}</span>{t.label}
              </button>
            ))}
            <button className="fab" onClick={() => push({ kind: 'add' })} aria-label="Produkt erfassen">+</button>
            {TABS.slice(2).map((t) => (
              <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
                <span className="tab-icon">{t.icon}</span>{t.label}
              </button>
            ))}
          </nav>
        )}
        {sheet != null && <FillSheet productId={sheet} onClose={() => setSheet(null)} />}
        {toast && <div className="toast" role="status" onClick={() => setToast('')}>{toast}</div>}
      </div>
    </NavContext.Provider>
  );
}
