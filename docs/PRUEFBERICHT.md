# Prüfbericht für Code Atlas 1.0.0

## Ergebnis

Die Prüfung vom 19. Dezember 2026 lief in einer Linux-x86-64-Umgebung mit Node.js 24.24.0, Python 3.12 und Playwright 1.62.0. Für die Browserläufe diente der fertig gebaute Ordner `dist` auf einer Loopback-Adresse. Die Browser waren Chromium 141.0.7390.0 und WebKit 26.5 im Headless-Modus.

| Prüfung | Beobachtung |
| --- | --- |
| Neuinstallation aus `package-lock.json` | Erfolgreich mit `npm ci --offline` aus dem vorbereiteten lokalen npm-Cache |
| TypeScript und Formatierung | Strict-Modus einschließlich Prüfung ungenutzter Variablen und Parameter, Prettier-Prüfung bestanden |
| Vitest | 30 von 30 Fällen bestanden |
| Produktionsbuild | Vite, Lizenztexte und Cache-Liste erstellt |
| Chromium Desktop | 10 Analyseansichten, Inspektor, Impact, Kontextmenü, Projektbaum, Filter, Layouts, Suche, Befehlspalette, Theme und Monaco geprüft |
| Exporte | SVG und GraphML als XML geparst, PDF- und PNG-Kennung geprüft, JSON eingelesen, Mermaid, Markdown und CSV heruntergeladen |
| Versionen | Basis-ZIP geladen und entfernte Datei aus der Vergleichskarte im ursprünglichen Quellstand geöffnet |
| Lokaler Git-Helfer | Tag, Branch und Commit-ID auf ein temporäres Git-Repository angewendet. Überprüft, dass lokale Änderungen erhalten blieben. |
| Offlinebetrieb | Nach aktivem Service Worker Browserkontext offline gesetzt. Neuladen, Wiederherstellung, Monaco, Vergleich, Python-WASM, Suche und PDF-Export funktionierten. |
| Aktualisierung | Python-Datei offline ersetzt, inkrementelle Verarbeitung erfasst, Unterschied zur Basis angezeigt |
| GitHub | Import mit kontrollierten Antworten für öffentliche Commit-, Baum- und Rohdatei-Abfragen geprüft |
| Modellintegration | Lokale Testantwort über eine abgefangene HTTP-Anfrage. Zustimmung vor dem Senden, einmalige Verwendung und fehlender Quelltextblock geprüft. Kein produktiver Modellaufruf. |
| Eigener Quellordner | 26 Dateien, 4.591 Elemente, 10.566 Beziehungen. Keine Parserfehler. Import von `App.tsx` und JSX-Bezug zum Inspektor nachgewiesen. |
| Touch-Bedienung | In Chromium und WebKit jeweils 1.024 × 768, 820 × 1.180, 390 × 844 und 320 × 660. Auswahl, Inspektor, Ansichtswechsel, Zoomschaltfläche, Filter, Importdialog und Dokumentbreite geprüft. |

Die Browserprüfungen kontrollieren unerwartete Konsolen- und Seitenfehler. Die Tests ersetzen keine vollständige Prüfung aller Browserkonfigurationen. WebKit auf Linux ist kein physisches iPad. Die tatsächliche Installation auf dem Home-Bildschirm, a-Shell, Windows-Dateidialoge, mehrstündige Nutzung, Live-GitHub-Ratenlimits, CORS eines realen Modellservers und alle Mehrfingergesten sind nicht praktisch abgedeckt.

Beim Build meldet Vite dynamische Codepfade und für Browser ausgelagerte Node-Module in der Tree-sitter-Laufzeit. Die eingebundenen WASM-Grammatiken werden als eigene statische Assets ausgeliefert. Der Browserlauf hat die Python-Grammatik auch offline geladen. Importierter Projekttext wird den Parsern als Zeichenkette übergeben. Er wird nicht als ausführbares Modul geladen.

## Bekannte Sollbeziehungen

| Testprojekt | Konkreter Prüfpunkt |
| --- | --- |
| HTML mit 12.000 zusätzlichen Textzeilen | Definition von `submitOrder` auf Zeile 12.005, Inline-Klick, `send`, Request und CSS-Variable |
| React mit TypeScript | Umbenannter Re-Export für Button, JSX-Props und Handler, korrekt verwendeter Typimport |
| Next.js | `/api/users` zum GET-Handler in `app/api/users/route.ts`, Pfadalias zum Datenmodul, dynamischer Request bleibt offen |
| Python | Relativer Import mit Alias, Vererbung, Methode und SQL-Tabellenzugriff |
| Importzyklus | Drei Dateien in genau einer stark zusammenhängenden Komponente, Verbraucherdistanzen eins und zwei |
| Beispielprojekt | Event `click` zu `submitOrder`, zwei Funktionsaufrufe, plausible POST-Route, Python-Handler, Tabellenzugriff auf `orders` |
| Aktualisierung | Python-Quelltext mit Unicode und mehrzeiliger Änderung. Namen, Zeilenbereiche, Typen und Komplexität entsprechen einem vollständigen Neulauf. |

## Messwerte

Die folgende Tabelle enthält jeweils **einen** Lauf des ausgelieferten Builds. Sie dokumentiert reproduzierbare Testeingaben und Messmethoden. Die Werte hängen vom Gerät, Browserzustand und der Form des Graphen ab.

| Testfall | Dateien | Zeilen | Cache-Treffer | Import und Analyse | Darstellung | Knoten sichtbar | JS-Heap | Browser-RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kleine TS-Kette | 20 | 120 | 0 | 165 ms | 27 ms | 20 | 8,9 MiB | 509 MiB |
| Mittlere TS-Kette | 400 | 2.400 | 0 | 574 ms | 37 ms | 20 | 7,9 MiB | 554 MiB |
| Große TS-Kette | 2.000 | 12.000 | 0 | 1.914 ms | 82 ms | 90 | 15,9 MiB | 640 MiB |
| Große TS-Kette, eine Datei geändert | 2.000 | 12.000 | 1.999 | 694 ms | 218 ms | 90 | 40,3 MiB | 656 MiB |
| HTML mit 2.001 Funktionen | 1 | 14.005 | 0 | 364 ms | 34 ms | 18 | 45,6 MiB | 673 MiB |

Der eigene Quellordner benötigte in einem separaten Test 535 ms für den Import samt Analyse und 61 ms für die erste Darstellung. Der erneute große TypeScript-Import zeigt die Wirkung der zwischengespeicherten Einheiten. Die Darstellung kann dabei trotzdem länger dauern.

### Messmethode

- `tests/benchmark.py` erzeugt ZIPs im Speicher und übergibt sie über die reguläre Importfunktion. Die TypeScript-Reihen haben sechs Zeilen je Datei. Je 20 Dateien bilden einen Ordner. Der HTML-Test kombiniert 12.000 Textabsätze, CSS, einen Button und eine lange JavaScript-Aufrufkette.
- Der Test verwendet ein Chromium-Fenster mit 1.440 × 920 CSS-Pixeln. Alle fünf Durchläufe finden hintereinander im selben Browserkontext statt. Die kalten Dateisätze unterscheiden sich im Inhalt. Beim vierten Lauf ändert sich genau eine Datei.
- „Import und Analyse“ beginnt vor dem Einlesen des ZIPs und endet nach der Übernahme der verknüpften Graphdaten aus dem Worker. Die Zeit für die synthetische ZIP-Erzeugung ist ausgeschlossen.
- „Darstellung“ läuft von der Übergabe des neuen Projekts an den UI-Zustand bis zum zweiten Animationsframe nach dem React-Commit. Enthalten sind unter anderem Indizierung im UI, Projektion, Layout und Browserplanung. Die Angabe ist keine GPU-Zeit oder FPS-Messung.
- „JS-Heap“ ist eine Momentaufnahme über das Chrome DevTools Protocol nach der Darstellung. Worker-Heaps und WASM-Speicher sind dabei nicht vollständig enthalten.
- „Browser-RSS“ ist der größte in Abständen von rund 25 ms erfasste Summenwert des residenten Speichers der Chromium-Prozesse. Das schließt die Browsergrundlast ein, zählt gemeinsam genutzte Seiten teilweise mehrfach und trennt vorherige Durchläufe nicht heraus. Die Zahl ist keine präzise Angabe des ausschließlich von Code Atlas belegten Speichers.
- Die Rohdaten stehen in [benchmark.json](benchmark.json). Das Ausführen von `python3 tests/benchmark.py` erzeugt eine neue Datei unter `test-results`.

Die TS-Ketten sind bewusst klein pro Datei. Für sehr große Frameworkprojekte, stark vernetzten generierten Code oder extrem lange minifizierte Zeilen lassen sich aus diesen Messungen keine verlässlichen Obergrenzen ableiten.

