# Versionshinweise

## 1.1.0 · Architecture Intelligence Update · 19. Dezember 2026

Diese Ausgabe erweitert das bestehende React- und TypeScript-Projekt von 1.0.0. Produktionsdateien, Quellcode, Lockfile, Starter, automatische Tests und Dokumentation sind zusammen im Release-Archiv enthalten.

### Korrekturen

- Exakte TypeScript-Aliase funktionieren ohne Wildcard-Suffix. Die Auflösung berücksichtigt alternative Ziele, Basispfade, geerbte Konfigurationen, lokale Pakete, Exports und Imports sowie statische Vite-Zuordnungen. Fehlende lokale Ziele bleiben offen.
- ZIP-Inventur, Wurzelbestimmung und Ausschlussregeln gehen dem Analysebudget voraus. Ausgeschlossene große Build-Dateien blockieren dadurch keinen ansonsten gültigen Import. Das Projektprotokoll nennt ausgelassene Dateien und Gründe.
- Die API-Karte trennt gleichnamige Routen verschiedener Anwendungen und Handler. Mehrdeutige Zuordnungen bleiben sichtbar.
- Lexikalische Bereiche, Closures, Funktionsreferenzen, Instanzmethoden und getrennte HTML-Modulskripte werden differenzierter behandelt. Besitzer und Signaturen stabilisieren IDs gleichnamiger Methoden.
- Große Diagramme werden über aufklappbare Gruppen erschlossen. Die Ergebnisliste der Textsuche unterstützt mehr als 1.000 Treffer.

### Architektur und Bedienung

- Acht Detailstufen, rekursive Gruppen, Bündelung, räumlicher Index und zusätzliche Layouts. Die SVG-Ausgabe bleibt editierbar. Kamera und Auswahl sind pro Tab getrennt. Knoten können gemeinsam verschoben und fixiert werden.
- Teilgraphen, Zurücknavigation, geteilte Karten- und Codeansicht, verschiebbares Analysepanel, überarbeiteter Inspektor und lokale Arbeitsstände.
- Projekte mit manuellen und optional automatischen Snapshots, Mehrdatei-Aktualisierung, Ausschlüssen, zwei Analyseprofilen, GitHub-Aktualisierung sowie JSON-Transfer eines Standes.
- Strukturvergleich bis zur Symbolebene mit Monaco Diff Editor und Änderungsbericht als Markdown, PDF oder JSON.

### Analyse und Werkzeuge

- Relationship Explorer mit belegten Wegen und Alternativen, visuelle Graphabfragen, JS/TS-Kontrollfluss, Wertquellen und Verwendungen sowie Architekturregeln mit JSON-Editor.
- Optionaler lokaler TypeChecker, zusätzliche React-, Next.js-, Python- und Datenbankmuster sowie Parser für Vue, Svelte und SCSS. Der Dateistatus trennt AST-Analyse, Teilanalyse, reinen Text und Parserfehler.
- Persistenter Textindex, seitenweise Treffer, Fuzzy- und Präfixsuche, Verlauf, Favoriten, Cachebudget mit LRU-Bereinigung und gezielte Wiederverwendung sicherer Verknüpfungen.
- Lokale Agentenaufträge aus Befunden. Der optionale Assistent kann das Projektprofil, Regeln, Pfade und Unterschiede berücksichtigen. Externe Modellaufrufe verlangen weiterhin die Freigabe der angezeigten Daten.

### Aktualisierung und Grenzen

Vor dem Wechsel die Originalquellen separat sichern. Am gleichen Browserursprung erhält die Datenbank die gespeicherten Arbeitsstände und erneuert den Parser-Cache. Alte Arbeitsstände enthalten alte Graphen. Beide Seiten eines Vergleichs möglichst mit Version 1.1 neu analysieren. Bei einem bereits installierten Build alle alten Tabs schließen, den neuen Server starten, neu laden und die Aktualisierung des Offline-Caches abwarten.

Dynamische Bindungen, Framework-Laufzeitlogik und Datenflüsse bleiben partiell. Die automatische Modulgruppierung nutzt Heuristiken. Das Cachebudget begrenzt den RAM des Browsers nicht. Für die Ergebnisse einschließlich langsamerer Messfälle siehe [Prüfbericht](docs/PRUEFBERICHT.md), [Benchmarks](docs/BENCHMARKS.md) und [technische Referenz](docs/INTELLIGENCE.md).

## 1.0.0 · Interactive Software Architecture Explorer · 19. Dezember 2026

Erste Veröffentlichung mit Projektimport, statischer Analyse, zehn Kartenansichten, Inspektor, Monaco, lokalen Arbeitsständen und Export. Die [Release-Seite](https://github.com/Mister-EGT/code-atlas/releases/tag/v1.0.0) enthält den startfertigen Stand. Der [ursprüngliche Prüfbericht](https://github.com/Mister-EGT/code-atlas/blob/v1.0.0/docs/PRUEFBERICHT.md) dokumentiert die getesteten Funktionen.
