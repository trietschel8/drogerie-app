import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

function makeReader() {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
}

export function Scanner({ onCode }: { onCode: (ean: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const done = useRef(false);

  useEffect(() => {
    let controls: IScannerControls | undefined;
    let cancelled = false;
    const reader = makeReader();
    reader
      .decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }, video.current!, (result) => {
        if (result && !done.current) {
          done.current = true;
          navigator.vibrate?.(60);
          controls?.stop();
          onCode(result.getText());
        }
      })
      .then((c) => {
        controls = c;
        if (cancelled) c.stop();
      })
      .catch(() => setError('Kamera nicht verfügbar. Erlaube den Kamerazugriff oder gib die Nummer unten ein.'));
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [onCode]);

  const fromPhoto = async (file?: File) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const r = await makeReader().decodeFromImageUrl(url);
      onCode(r.getText());
    } catch {
      setError('Auf dem Foto wurde kein Barcode gefunden.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="scanner">
      <div className="scanner-view">
        <video ref={video} playsInline muted />
        <div className="scanner-frame" />
      </div>
      {error ? <p className="warn">{error}</p> : <p className="muted center">Barcode in den Rahmen halten</p>}
      <label className="btn block">
        Barcode stattdessen fotografieren
        <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => fromPhoto(e.target.files?.[0])} />
      </label>
      <div className="inline">
        <input inputMode="numeric" placeholder="EAN von Hand eingeben" value={manual} onChange={(e) => setManual(e.target.value.replace(/\D/g, ''))} />
        <button className="btn" disabled={manual.length < 8} onClick={() => onCode(manual)}>OK</button>
      </div>
    </div>
  );
}
