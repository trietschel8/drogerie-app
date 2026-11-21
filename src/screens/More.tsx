import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveSettings } from '../db';
import { ChipEditor, Header } from '../components';
import { useNav, useSettings } from '../hooks';
import { exportCSV, exportJSON, importJSON } from '../services/backup';
import { MODELS } from '../services/models';
import { notificationsSupported, requestPermission } from '../services/notify';

export function More() {
  const nav = useNav();
  const s = useSettings();
  const [open, setOpen] = useState<string>('');
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const perm = notificationsSupported() ? Notification.permission : 'unsupported';

  const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
    <section className="settings-section">
      <button className="settings-head" onClick={() => setOpen(open === id ? '' : id)} aria-expanded={open === id}>
        <span>{title}</span><span>{open === id ? '−' : '+'}</span>
      </button>
      {open === id && <div className="settings-body">{children}</div>}
    </section>
  );

  return (
    <div className="screen">
      <Header title="Mehr" />
      <div className="content">
        {Section({ id: 'backup', title: 'Backup & Export', children: (
          <>
            <p className="muted">Letztes Backup: {s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('de-DE') : 'noch nie'}.
              Deine Daten liegen nur auf diesem iPhone. Sichere sie regelmäßig, z. B. in „Dateien“ oder iCloud Drive.</p>
            <button className="btn primary block" onClick={() => exportJSON().then(() => nav.toast('Backup erstellt')).catch(() => {})}>Backup speichern (JSON, mit Bildern)</button>
            <button className="btn block" onClick={() => exportCSV().catch(() => {})}>Bestand als Tabelle (CSV)</button>
            <button className="btn block" onClick={() => fileRef.current?.click()}>Backup wiederherstellen …</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => setImportFile(e.target.files?.[0] ?? null)} />
            {importFile && (
              <div className="warn">
                <p>Achtung: Alle aktuellen Daten werden durch „{importFile.name}“ ersetzt.</p>
                <div className="inline">
                  <button className="btn danger" onClick={async () => {
                    try { const n = await importJSON(importFile); nav.toast(`${n} Produkte wiederhergestellt`); }
                    catch (err) { nav.toast((err as Error).message); }
                    setImportFile(null);
                  }}>Ersetzen</button>
                  <button className="btn" onClick={() => setImportFile(null)}>Abbrechen</button>
                </div>
              </div>
            )}
          </>
        ) })}

        {Section({ id: 'lists', title: 'Kategorien, Lagerorte, Geschäfte', children: (
          <>
            <h3>Lagerorte</h3>
            <ChipEditor values={s.locations} onChange={(v) => saveSettings({ locations: v })} placeholder="z. B. Badschrank" />
            <h3>Geschäfte</h3>
            <ChipEditor values={s.stores} onChange={(v) => saveSettings({ stores: v })} placeholder="z. B. Budni" />
            <h3>Kategorien</h3>
            <ChipEditor values={s.categories} onChange={(v) => saveSettings({ categories: v })} placeholder="z. B. Baby" />
          </>
        ) })}

        {Section({ id: 'rules', title: 'Haltbarkeit & Nachkauf', children: (
          <>
            <label className="field"><span>„Läuft bald ab“ zeigen ab</span>
              <select value={s.expiryWindowDays} onChange={(e) => saveSettings({ expiryWindowDays: Number(e.target.value) })}>
                {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} Tagen vorher</option>)}
              </select>
            </label>
            <label className="field"><span>Auf die Einkaufsliste setzen, wenn es nur noch reicht für</span>
              <select value={s.leadDays} onChange={(e) => saveSettings({ leadDays: Number(e.target.value) })}>
                {[3, 7, 14, 21].map((d) => <option key={d} value={d}>{d} Tage</option>)}
              </select>
            </label>
            <p className="muted">Die Reichweite berechnet die App aus deinen Füllstand-Updates und wie lange frühere Exemplare gehalten haben.</p>
          </>
        ) })}

        {Section({ id: 'notify', title: 'Erinnerungen', children: (
          <>
            {perm === 'unsupported' && <p className="muted">Mitteilungen gehen auf dem iPhone erst, wenn die App zum Home-Bildschirm hinzugefügt ist (ab iOS 16.4).</p>}
            {perm === 'default' && <button className="btn primary block" onClick={async () => { const r = await requestPermission(); nav.toast(r === 'granted' ? 'Mitteilungen erlaubt' : 'Mitteilungen nicht erlaubt'); }}>Mitteilungen erlauben</button>}
            {perm === 'denied' && <p className="muted">Mitteilungen sind in den iPhone-Einstellungen blockiert.</p>}
            <label className="toggle"><input type="checkbox" checked={s.notifyRestock} onChange={(e) => saveSettings({ notifyRestock: e.target.checked })} /><span>Nachkauf fällig</span></label>
            <label className="toggle"><input type="checkbox" checked={s.notifyExpiry} onChange={(e) => saveSettings({ notifyExpiry: e.target.checked })} /><span>Läuft bald ab</span></label>
            <label className="toggle"><input type="checkbox" checked={s.weeklyCheck} onChange={(e) => saveSettings({ weeklyCheck: e.target.checked })} /><span>Wöchentlich: „Füllstände kurz prüfen?“</span></label>
            <button className="btn block" onClick={() => nav.push({ kind: 'check' })}>Schnell-Durchgang jetzt starten</button>
            <p className="muted">Hinweis: Ohne eigenen Server kann eine Web-App keine Mitteilungen schicken, solange sie geschlossen ist. Die App erinnert dich deshalb einmal täglich beim Öffnen und zeigt die Zahl der Nachkäufe am App-Symbol.</p>
          </>
        ) })}

        {Section({ id: 'ai', title: 'KI-Fotoerkennung (optional)', children: (
          <>
            <p className="muted">Standardmäßig aus und kostenlos. Wenn du sie einschaltest, werden nur die Fotos zur Erkennung an Anthropic (Claude) geschickt. Kosten mit Haiku: unter 0,1 Cent pro Foto, abgerechnet über dein eigenes Guthaben bei console.anthropic.com.</p>
            <label className="toggle"><input type="checkbox" checked={s.aiEnabled} onChange={(e) => saveSettings({ aiEnabled: e.target.checked })} /><span>Fotoerkennung einschalten</span></label>
            <label className="field"><span>API-Key</span>
              <input type="password" autoComplete="off" placeholder="sk-ant-…" value={keyDraft ?? s.apiKey} onChange={(e) => setKeyDraft(e.target.value)}
                onBlur={() => { if (keyDraft != null) { saveSettings({ apiKey: keyDraft.trim() }); setKeyDraft(null); } }} />
            </label>
            <label className="field"><span>Modell</span>
              <select value={s.model} onChange={(e) => saveSettings({ model: e.target.value })}>
                {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <button className="btn block" disabled={testing || !(keyDraft ?? s.apiKey)} onClick={async () => {
              setTesting(true);
              const key = (keyDraft ?? s.apiKey).trim();
              await saveSettings({ apiKey: key });
              setKeyDraft(null);
              try { const { testKey } = await import('../services/ai'); await testKey({ ...s, apiKey: key }); nav.toast('Verbindung klappt ✓'); }
              catch (e) { nav.toast(`Fehler: ${(e as Error).message.slice(0, 120)}`); }
              setTesting(false);
            }}>{testing ? 'Teste …' : 'Verbindung testen'}</button>
            <h3>Inhaltsstoffe, die ich meiden will</h3>
            <ChipEditor values={s.avoidIngredients} onChange={(v) => saveSettings({ avoidIngredients: v })} placeholder="z. B. Limonene" />
          </>
        ) })}

        {Section({ id: 'stats', title: 'Statistik', children: <Stats /> })}

        <p className="muted center small">Drogerie · Version 1.0 · Alle Daten bleiben auf diesem Gerät.</p>
      </div>
    </div>
  );
}

function Stats() {
  const data = useLiveQuery(async () => ({ products: await db.products.toArray(), items: await db.items.toArray() }), []);
  if (!data) return null;
  const pmap = new Map(data.products.map((p) => [p.id, p]));
  const byMonth = new Map<string, number>();
  const byCat = new Map<string, number>();
  const life = new Map<string, number[]>();
  for (const i of data.items) {
    const p = pmap.get(i.productId);
    if (!p) continue;
    if (p.price) {
      const m = i.addedAt.slice(0, 7);
      byMonth.set(m, (byMonth.get(m) ?? 0) + p.price);
      byCat.set(p.category || 'ohne', (byCat.get(p.category || 'ohne') ?? 0) + p.price);
    }
    if (i.state === 'used' && i.openedAt && i.usedAt) {
      const d = (new Date(i.usedAt).getTime() - new Date(i.openedAt).getTime()) / 86_400_000;
      const k = p.category || p.name;
      life.set(k, [...(life.get(k) ?? []), d]);
    }
  }
  const eur = (n: number) => n.toFixed(2).replace('.', ',') + ' €';
  const months = [...byMonth.entries()].sort().reverse().slice(0, 6);
  return (
    <>
      <h3>Ausgaben pro Monat</h3>
      {months.length ? <ul className="history">{months.map(([m, v]) => <li key={m}><span>{m.split('-').reverse().join('/')}</span><span>{eur(v)}</span></li>)}</ul>
        : <p className="muted">Trage bei Produkten einen Preis ein, dann erscheinen hier deine Ausgaben.</p>}
      {byCat.size > 0 && <><h3>Ausgaben nach Kategorie</h3><ul className="history">{[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <li key={c}><span>{c}</span><span>{eur(v)}</span></li>)}</ul></>}
      <h3>So lange hält es bei dir</h3>
      {life.size ? <ul className="history">{[...life.entries()].map(([k, v]) => <li key={k}><span>{k}</span><span>Ø {Math.round(v.reduce((a, b) => a + b, 0) / v.length)} Tage</span></li>)}</ul>
        : <p className="muted">Sobald du Produkte als leer markierst, siehst du hier, wie lange sie halten.</p>}
    </>
  );
}
