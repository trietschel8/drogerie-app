import { lazy, Suspense, useCallback, useState } from 'react';
import { db, type Product } from '../db';
import { addSealed, lastLocation, stockWarning } from '../logic';
import { Header } from '../components';
import { useNav, useSettings } from '../hooks';
const Scanner = lazy(() => import('./Scanner').then((m) => ({ default: m.Scanner })));
import { lookupEAN } from '../services/off';
import { compressImage } from '../services/image';

type Step = 'choose' | 'scan' | 'photo' | 'busy' | 'known';

export function AddFlow() {
  const nav = useNav();
  const settings = useSettings();
  const [step, setStep] = useState<Step>('choose');
  const [busyText, setBusyText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [known, setKnown] = useState<{ product: Product; warning: string | null; location: string } | null>(null);
  const [bestBefore, setBestBefore] = useState('');

  const onCode = useCallback(async (ean: string) => {
    setStep('busy');
    setBusyText('Suche Barcode …');
    const local = await db.products.where('ean').equals(ean).first();
    if (local) {
      const warning = await stockWarning(local.id!);
      const location = await lastLocation(local.id!, settings.locations[0] ?? '');
      setKnown({ product: local, warning, location });
      setStep('known');
      return;
    }
    if (!navigator.onLine) {
      nav.toast('Offline: bitte Angaben selbst eintragen.');
      nav.replace({ kind: 'form', prefill: { ean } });
      return;
    }
    const r = await lookupEAN(ean);
    if (!r) {
      nav.toast('Barcode nicht in der freien Datenbank. Bitte kurz selbst ausfüllen.');
      nav.replace({ kind: 'form', prefill: { ean } });
      return;
    }
    nav.replace({ kind: 'form', prefill: { ...r, ean, uncertain: r.category ? [] : ['category'] } });
  }, [nav, settings.locations]);

  const addPhoto = async (files: FileList | null) => {
    if (!files) return;
    const list = await Promise.all([...files].map((f) => compressImage(f, 1280, 0.8)));
    setPhotos((old) => [...old, ...list].slice(0, 4));
  };

  const recognize = async () => {
    setError('');
    const small = await compressImage(photos[0]);
    if (!settings.aiEnabled) {
      nav.replace({ kind: 'form', prefill: { image: small } });
      return;
    }
    setStep('busy');
    setBusyText('KI liest das Etikett …');
    try {
      const { recognizeProduct } = await import('../services/ai');
      const r = await recognizeProduct(photos, settings);
      nav.replace({
        kind: 'form',
        prefill: {
          name: r.name,
          brand: r.brand,
          category: settings.categories.includes(r.category) ? r.category : '',
          size: r.size,
          unit: r.unit,
          bestBefore: r.bestBefore,
          paoMonths: r.paoMonths,
          fill: r.fillPercent != null ? Math.round(r.fillPercent / 5) * 5 : null,
          fillConfidence: r.fillPercent != null ? r.fillConfidence : null,
          askFill: r.fillPercent == null,
          uncertain: r.uncertainFields,
          avoidFound: r.avoidedIngredientsFound,
          image: small,
        },
      });
    } catch (e) {
      setError((e as Error).message || 'Erkennung fehlgeschlagen.');
      setStep('photo');
    }
  };

  return (
    <div className="screen">
      <Header title="Produkt erfassen" back />
      <div className="content">
        {step === 'choose' && (
          <div className="choices">
            <button className="choice" onClick={() => setStep('scan')}>
              <span className="choice-icon">▥</span>
              <span><b>Barcode scannen</b><small>kostenlos, lädt Name, Marke und Bild</small></span>
            </button>
            <button className="choice" onClick={() => setStep('photo')}>
              <span className="choice-icon">📷</span>
              <span>
                <b>Foto</b>
                <small>{settings.aiEnabled ? 'KI erkennt Marke, Name, Menge, MHD' : 'Foto speichern, Angaben selbst eintragen (KI ist aus)'}</small>
              </span>
            </button>
            <button className="choice" onClick={() => nav.replace({ kind: 'form' })}>
              <span className="choice-icon">✎</span>
              <span><b>Manuell</b><small>nur der Name ist Pflicht</small></span>
            </button>
          </div>
        )}

        {step === 'scan' && <Suspense fallback={<div className="busy"><div className="spinner" /></div>}><Scanner onCode={onCode} /></Suspense>}

        {step === 'photo' && (
          <div className="stack">
            {error && <p className="warn">{error}</p>}
            <div className="photos">
              {photos.map((src, i) => (
                <div key={i} className="photo">
                  <img src={src} alt="" />
                  <button className="icon-btn" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label="Foto entfernen">✕</button>
                </div>
              ))}
            </div>
            <label className={`btn block ${photos.length ? '' : 'primary big'}`}>
              {photos.length ? '+ Weiteres Foto (z. B. Rückseite)' : 'Kamera öffnen'}
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => addPhoto(e.target.files)} />
            </label>
            {photos.length > 0 && (
              <button className="btn primary block big" onClick={recognize}>
                {settings.aiEnabled ? 'Erkennen' : 'Weiter'}
              </button>
            )}
          </div>
        )}

        {step === 'busy' && (
          <div className="busy">
            <div className="spinner" />
            <p>{busyText}</p>
          </div>
        )}

        {step === 'known' && known && (
          <div className="stack">
            <p className="info">
              <b>{known.product.name}</b> ist schon erfasst.
            </p>
            {known.warning && <p className="warn">{known.warning}</p>}
            <label className="field">
              <span>Lagerort</span>
              <select value={known.location} onChange={(e) => setKnown({ ...known, location: e.target.value })}>
                {[...new Set([known.location, ...settings.locations])].filter(Boolean).map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            <label className="field">
              <span>MHD (optional)</span>
              <input type="date" value={bestBefore} onChange={(e) => setBestBefore(e.target.value)} />
            </label>
            <button className="btn primary block big" onClick={async () => {
              await addSealed(known.product.id!, 1, known.location, bestBefore || undefined);
              nav.toast(`+1 „${known.product.name}“ im Vorrat`);
              nav.reset();
            }}>+1 ungeöffnet einbuchen</button>
            <button className="btn block" onClick={() => { setKnown(null); setStep('scan'); }}>Nächsten Barcode scannen</button>
            <button className="btn block ghost" onClick={() => nav.replace({ kind: 'product', id: known.product.id! })}>Produkt ansehen</button>
          </div>
        )}
      </div>
    </div>
  );
}
