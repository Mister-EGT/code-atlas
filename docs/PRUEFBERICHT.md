# Prüfbericht für Code Atlas 1.1.0

**Releaseprüfung vom 19. Dezember 2026.** Die automatischen Prüfungen erfolgten unter Linux x86-64 mit Node.js 24.24.0, Python 3.12.16, Playwright 1.62.0, Chromium 141.0.7390.0 und WebKit 26.5. Die beiden verglichenen Produktionsstände sind Code Atlas 1.0.0 aus dem Originalarchiv und der mitgelieferte Build 1.1.0. Das Programm wurde aus dem vorhandenen Quellstand weiterentwickelt.

## Ergebnis

| Prüfung | Umfang | Ergebnis |
| --- | --- | --- |
| Saubere Installation | `npm ci` aus dem aktualisierten Lockfile, 155 installierte Pakete | Bestanden |
| Produktionsbuild | Strict-TypeScript, Vite 8.2.2, Lizenztexte und Offline-Manifest | Bestanden |
| Bestehende Vitest-Prüfungen | 30 Tests in `analysis.test.ts` | 30 bestanden |
| Regressionen | 11 Tests in `regression.test.ts` | Auf 1.0.0 alle elf reproduziert, auf 1.1.0 alle elf bestanden |
| Weitere neue Analysen | 24 Tests in `intelligence.test.ts` | 24 bestanden |
| Playwright | Produktionsbuild, Touch, Offline, Werkzeuge, Suche, Vergleiche, Exporte | Getestete Abläufe in Chromium und WebKit bestanden |
| Lokales Git | Branch, Tag und Commit eines erzeugten Git-Projekts, unveränderte lokale Änderungen | Bestanden |
| Eigenanalyse | Import von `src` und Validierung des exportierten Modells in Chromium | Bestanden |
| Archivprüfung | Entpacken, Integrität, Version, lokale Dokumentverweise, Serverstart, Offline-Neustart | In Chromium und WebKit bestanden |
| Benchmarks | Acht Fälle, je drei Läufe pro Version | Abgeschlossen, gemischte Leistungsentwicklung |

Die 65 Vitest-Tests zählen ausschließlich die drei TypeScript-Testdateien. Browser-, Git-, Archiv- und Benchmarkläufe sind separat erfasst. Die [Testausgabe](evidence/tests-1.1.txt) enthält die einzelnen Vitest-Namen und die bestätigten Browserabläufe. Lokale temporäre Pfade wurden vereinheitlicht. Die [ursprünglichen Fehlermeldungen](evidence/regression-1.0.txt) und die [Archivprüfung](evidence/archive.txt) liegen separat bei.

## Vorher und nachher

Die neuen Regressionen wurden vor den Reparaturen gegen den Ausgangsstand ausgeführt. Sie prüfen beobachtbare Folgen. Bei Beziehungen werden je nach Fall auch Richtung, Ziel, Zuordnungssicherheit oder Zeilennummern geprüft.

| Ursprünglicher Befund | Abnahme in 1.1.0 |
| --- | --- |
| Exakter Alias konnte beim Zugriff auf `length` abbrechen | Import, gebundener Funktionsaufruf und Position stimmen |
| Verschachtelte Konfigurationen und alternative Pfade wurden übergangen | `extends`, Wildcard-Fallback und reines `baseUrl` führen zur lokalen Datei |
| Fehlender lokaler Alias erschien als gesichertes Paket | Ziel bleibt offen |
| Workspace, private Paket-Imports oder Vite-Ziel fehlten | Test bindet die vorhandenen Projektdateien |
| Ausgeschlossene 17-MiB-JavaScript-Datei blockierte ZIP | Import der relevanten Quelle erfolgreich |
| Gleichnamige Endpunkte in zwei Anwendungen verschmolzen | Getrennte Endpunkte und zugehörige Verbraucher |
| HTML-Modulskripte teilten unbeabsichtigt Bindungen | Sichtbarkeit bleibt getrennt, Verweis aus dem zweiten Modul offen |
| `var` wurde außerhalb eines Blocks nicht gefunden | `var` bleibt in der Funktion erreichbar, `let` bleibt lokal |
| Alias und geerbte Methode wurden nicht zugeordnet | Ziele des Testfalls korrekt gebunden |
| Eine zusätzliche Klasse veränderte Methoden-IDs | Bestehende gleichnamige Methoden behalten ihre IDs |
| Nur 90 von 360 Knoten waren in der Projektion vertreten | Alle 360 unmittelbar oder in aufklappbaren Gruppen enthalten |

Zusätzliche Fälle prüfen unter anderem gleichnamige Router, Host und Parameter, statische gegenüber Instanzmethoden, CommonJS-Exports, TypeScript-Methoden über Modulgrenzen, Closures, Positionsangaben, Kontrollfluss, Datenbezüge, SFC-Parser, Unterbrechungen durch `finally`, Strukturwechsel, Regeln und Datentransfer. Bei einem dichten Graphen mit 50 Dateien ergeben die gruppenübergreifenden Bündel und die jeweils aufgeklappten internen Verbindungen zusammen wieder alle 1.225 Importe. Ein Test vergleicht den gezielt aktualisierten Graphen mit einer vollständigen Verknüpfung. Die LRU-Prüfung mit fake-indexeddb kontrolliert, dass die Cachebereinigung die gespeicherten Arbeitsstände erhält.

## Browserprüfung des Produktionsbuilds

- `tests/browser.py` prüft unter Chromium den Start, alle zehn Hauptansichten, Inspektor, Impact, Kontextmenü, Monaco-Sprung zur Zeile, Befehle, Layout, Filter, Vollbild, Themenwechsel und acht Exporte. Weitere Schritte betreffen ZIP-Import, Ausschlüsse, IndexedDB, Vergleich, Suche, Python-WASM und inkrementelle Aktualisierung. GitHub- und Modellantworten stammen aus kontrollierten Testantworten. Die Modellabfrage verlangt eine einmalige Freigabe und lässt den optionalen Quelltextblock im geprüften Fall aus.
- `tests/webkit.py` und die Touch-Schritte der Chromium-Prüfung testen Ansichten von 1.024 mal 768, 820 mal 1.180, 390 mal 844 und 320 mal 660 CSS-Pixeln mit Touch-Eingaben.
- `tests/gestures.py` bestätigt in beiden Engines, dass gemeinsam verschobene Knoten ihre relativen Positionen behalten und Layout und Arbeitsbereich nach dem Wechsel erhalten bleiben. Eine über das Chromium DevTools Protocol eingespeiste Zwei-Finger-Geste löste den semantischen Ebenenwechsel aus. Dieser Mehrfingertest wurde nur in Chromium durchgeführt.
- `tests/upgrade.py` prüft in beiden Engines getrennte Tabkameras, Layouts, Split-Ansicht, Fixierung, Pfadbelege, Teilgraph, Abfragen, Kontrollfluss, Regelprüfung, Handoff, Versionshistorie, Importprotokoll, TypeScript-Profil, mehrere aktualisierte Dateien, Monaco-Vergleich sowie Downloads in JSON, Markdown und PDF. Die Suche zeigt 1.100 Treffer bis zur sechsten Seite. Nach Offline-Neuladen folgen der Import von 340 verknüpften Dateien, das Öffnen einer Gruppe, Rücknavigation und die unabhängige Analyse von Vue, Svelte und SCSS.
- Im ersten Versuch verhinderte die Offline-Emulation von Playwright mit dem eingesetzten WPE-WebKit die Navigation auch bei aktivem Service Worker. Deshalb wurde für diesen Test der HTTP-Server einschließlich des Sockets vor dem Neuladen beendet. Dieser Lauf bestand. Im Chromium-Upgrade-Test war die Netzwerkemulation aktiv.
- `tests/release_check.py` prüft die CRCs des ZIPs und die Vollständigkeit des Offline-Manifests mit 48 Produktionsressourcen. Der Test entpackt das Paket in einen temporären Ordner und startet den enthaltenen `start.py` auf einem freien Port. Nach vollständiger Aktivierung des Service Workers wird der Server beendet. Beide Browser zeigen nach dem Neuladen wieder die elf Knoten des Beispielprojekts und das Analysemenü.

### Selbstanalyse

`tests/self_check.py` wählte den gesamten realen Quellordner der Version 1.1.0 im Browser. Der Lauf erfasste 50 Dateien, 8.492 Elemente und 22.303 Beziehungen. Die Anwendung meldete 1.224 ms für die Analyse und 272 ms für die Darstellung. Dies ist ein einzelner Funktionslauf. Der Test exportierte den Graphen als JSON, prüfte auf Fehlerbefunde und bestätigte die Verbindung von `main.tsx` zu `App.tsx` sowie eine exakt aufgelöste JSX-Verwendung von `Inspector`. Daraus folgt keine vollständige Prüfung aller 22.303 Beziehungen.

Der Projektzustand, die importbezogenen Abläufe und der Lebenszyklus der Analyse liegen inzwischen in `useProject`. Tabellen- und Kartenansichten teilen sich Navigation und Tabverwaltung. Panels, Befehle und Dialoge sind eigene Module. `App.tsx` umfasst nach der Formatierung 961 Zeilen und bleibt die Kompositionsstelle.

## Leistung und Speicher

Die [Benchmarkübersicht](BENCHMARKS.md) enthält acht Testfälle, Methode, beide Messreihen und Links zu den Rohdaten. Besonders deutlich wird die Abwägung bei 2.000 Dateien und beim echten React-Quellstand. Für die erstmalige Analyse der 2.000 Dateien fiel der Median von 2.369 auf 1.173 ms. Beim React-Projekt stieg er von 567 auf 713 ms, bei der HTML-Einzeldatei von 423 auf 510 ms. Der ermittelte RSS-Spitzenwert der Browserprozesse lag im Median in allen acht Fällen über dem Ausgangsstand.

`tests/storage_probe.py` untersuchte OPFS getrennt von der Anwendung. Chromium schrieb im gemessenen Einzellauf 8 MiB in 95 ms und las die geprüften Daten in 45 ms zurück. Im hier installierten WebKit war die geprüfte Schnittstelle nicht verfügbar. Die [Protokolldatei](evidence/opfs.json) beschreibt die konkrete Testumgebung. Die produktive Persistenz verwendet IndexedDB. Die Verfügbarkeit von OPFS in einer bestimmten Safari-Version lässt sich aus dieser Probe nicht ableiten.

## Verbleibende Grenzen

- Kein physisches iPad, kein Start in a-Shell und kein Windows-11-Rechner in der Testumgebung. WebKit unter Linux deckt die Geräteintegration, Hintergrundpausen und Speichergrenzen eines realen iPads nur teilweise ab. Der Windows-Starter wurde geprüft, aber nicht mit cmd.exe ausgeführt.
- Keine Anfragen mit echten API-Schlüsseln und keine Live-Abnahme eines Modellanbieters oder eines öffentlichen GitHub-Repositories. Erreichbarkeit, Browserfreigaben und Ratenlimits der Anbieter bleiben umgebungsabhängig.
- Vite meldet externe Node-Module und eine interne `eval`-Stelle im mitgelieferten Web-Tree-sitter-Laufzeitpaket. Die getesteten WASM-Parser liefen im Browser und offline. Die App startet bei der normalen Projektanalyse keine Projektprogramme, Installationsskripte oder Build-Konfigurationen.
- Statische Auswertung kann dynamische Aufrufe, Datenwege, Framework-Konventionen und Abhängigkeiten über unvollständige Quellen übersehen. Es gibt keine Garantie für vollständige Alias-, ORM- oder Laufzeitauflösung. Manuelle Überprüfung anhand der Belege bleibt notwendig.
- Kein Belastungstest an allen Importobergrenzen, kein Beweis eines festen maximalen RAM-Verbrauchs und keine umfassende Kompatibilitätsprüfung aller Geräte, Sprachen und Layoutkombinationen. Tests mit größeren realen Fremdprojekten sind weiterhin sinnvoll.

Die Befehle für die Wiederholung stehen in der [README](../README.md). Die [technische Referenz](INTELLIGENCE.md) dokumentiert die Grenzen der Verfahren im Einzelnen.
