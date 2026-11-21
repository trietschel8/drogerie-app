# Drogerie – mein Vorrat

Progressive Web App, um Drogerieprodukte zu Hause zu verwalten: Bestand, Lagerort, Füllstand,
Haltbarkeit, Nachkauf und Einkaufsliste. Alle Daten bleiben lokal auf dem Gerät (IndexedDB).

## Funktionen

- **Erfassen** per Barcode (kostenlos über Open Beauty Facts / Open Food Facts), per Foto
  (optional mit KI-Erkennung über die Claude API) oder manuell. Bekannte Barcodes buchen nur +1 ein.
- **Füllstand** in zwei Tipps direkt aus der Liste (voll / ¾ / ½ / ¼ / fast leer / leer).
  „Leer“ bucht das Exemplar aus, ein Vorratsexemplar rückt mit heutigem Öffnungsdatum nach.
- **Nachkauf**: Mindestbestand, Füllstand-Schwelle, Stammprodukte und Verbrauchsprognose
  („reicht noch ca. 3 Wochen“). Produkte mit „nicht mehr kaufen“ werden nie vorgeschlagen.
- **Einkaufsliste** nach Geschäft, automatisch und manuell, abhaken und als Vorrat einbuchen, als Text teilen.
- **Haltbarkeit**: früheres Datum aus MHD und Öffnungsdatum + PAO; „läuft bald ab“, „abgelaufen“,
  deutliche Warnung bei Medizin und Sonnenschutz, Hinweis auf zu viel Vorrat.
- **Erinnerungen**: Zähler am App-Symbol, tägliche Mitteilung beim Öffnen, wöchentlicher Schnell-Durchgang.
- **Backup**: JSON (inkl. Bilder) und CSV, Wiederherstellen, Erinnerung nach 30 Tagen.
- Extras: zu meidende Inhaltsstoffe, Ausgaben- und Verbrauchsstatistik, Stapel-Erfassung („Speichern & nächstes“).

## Auf dem iPhone installieren

1. Die Adresse der App in **Safari** öffnen (nicht in Chrome, sonst fehlt die Installation).
2. Unten auf das **Teilen-Symbol** (Quadrat mit Pfeil nach oben) tippen.
3. **„Zum Home-Bildschirm“** wählen und „Hinzufügen“ tippen.
4. Die App ab jetzt immer über das neue Symbol starten. Nur so bleiben die Daten dauerhaft
   gespeichert und Mitteilungen funktionieren.
5. Beim ersten Barcode-Scan den Kamerazugriff erlauben.
6. Optional unter **Mehr → Erinnerungen** auf „Mitteilungen erlauben“ tippen.

## KI-Fotoerkennung einrichten (optional, kostenpflichtig)

1. Auf <https://console.anthropic.com> ein Konto anlegen und unter „Billing“ ein kleines Guthaben
   aufladen (z. B. 5 $ reichen für tausende Fotos mit Haiku).
2. Unter „API Keys“ einen Schlüssel erzeugen und kopieren (beginnt mit `sk-ant-`).
3. In der App unter **Mehr → KI-Fotoerkennung** einschalten, Schlüssel einfügen, „Verbindung testen“.

Der Schlüssel bleibt nur auf dem Gerät. Fotos werden nur zur Erkennung an Anthropic gesendet.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm run build    # Produktionsbuild nach dist/
```

Veröffentlichung: Jeder Push auf `main` baut und veröffentlicht die App über GitHub Pages
(`.github/workflows/deploy.yml`). In den Repository-Einstellungen unter „Pages“ als Quelle
„GitHub Actions“ wählen.

Technik: React, TypeScript, Vite, Dexie (IndexedDB), vite-plugin-pwa, ZXing (Barcode), Anthropic SDK.
