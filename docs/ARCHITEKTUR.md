# Architektur und Erweiterung

Details zu Resolver, Kontrollfluss, Suchindex, Architekturregeln, Protokollen und den Grenzen der Verfahren stehen in [INTELLIGENCE.md](INTELLIGENCE.md). Messwerte und Prüfprotokolle sind in [BENCHMARKS.md](BENCHMARKS.md) und [PRUEFBERICHT.md](PRUEFBERICHT.md) verlinkt.

## Entscheidungen

Code Atlas trennt Quelltext, parserabhängige Syntaxbäume, dateibezogene Befunde, den verbundenen Projektgraphen und die jeweils sichtbare Teilmenge. Dadurch kann derselbe Quellstand als Aufrufgraph, Dateikarte oder Versionsvergleich erscheinen. Importierte Projekte werden als Daten verarbeitet. Es gibt weder einen npm-Installationsschritt für den untersuchten Code noch eine Ausführungsumgebung für ihn.

Die Oberfläche ist mit React, TypeScript im Strict-Modus und Vite umgesetzt. Lokaler React-Zustand hält Auswahl, Tabs, Filter, Dialoge und Panelgrößen. Eine zusätzliche globale Zustandsbibliothek ist für diese Version entbehrlich. IndexedDB verwaltet Arbeitsbereiche und serialisierbare Parsergebnisse. Der In-Memory-Index verwendet Maps und Arrays.

| Schicht | Eigene Module | Eingabe und Ausgabe |
| --- | --- | --- |
| Einlesen | `src/storage/import.ts` | FileList, ZIP oder GitHub-Revision zu sortierten `Source`-Objekten |
| Parallelisierung | `src/analysis/pipeline.ts`, `worker.ts` | Einleseauftrag, Dateipakete, Fortschritt, Abbruch, Verknüpfungs- und Suchaufträge |
| Parser | `parsers.ts`, `javascript.ts`, `web.ts`, `native.ts`, `sql.ts`, `sfc.ts` | Quelltext zu einer `Unit` je Datei |
| Gemeinsames Modell | `src/analysis/model.ts` | Symbole, offene Referenzen, Importbindungen, Kanten, Befunde und Indizes |
| Verknüpfung | `resolution.ts`, `link.ts`, `endpoints.ts`, `semantic.ts`, `incremental.ts`, `quality.ts` | Projektgraph, Projektprofil, Metriken und Hinweise |
| Auswertung | `inspect.ts`, `search.ts`, `explorer.ts`, `report.ts`, `control.ts` | Auswirkung, Pfade, Regeln, Kontrollfluss, Architekturvergleich, Berichte und Suchtreffer |
| Projektion | `src/graph/project.ts`, `clusters.ts` | Ansicht, Gruppierung, Filter, Visualisierung von Unterschieden |
| Geometrie | `src/graph/layout.ts` | Knotenboxen und gerichtete Verbindungswege |
| Darstellung | `src/App.tsx`, `src/ui`, `src/style.css` | Kartenkamera, Projektbaum, Monaco, Dialoge, Panels und Tastatur |
| Lokaler Zustand | `src/storage/db.ts` | Quellstände, Parser-Cache und Ansichtspräferenzen |
| Ausgabe | `src/storage/export.ts` | Editierbare Karte, Bild, Projektmodell und Dokumentation |
| Auslieferung | `scripts/offline.mjs`, `scripts/notices.mjs`, `start.py` | Service Worker, Lizenztexte und optionaler Loopback-Dateiserver |

## Analyseablauf

```mermaid
flowchart TD
  A["Lokale Auswahl"] --> C["Einlese-Worker"]
  B["Öffentliche Git-Revision"] --> C
  C --> D["Pfadregeln und Limits"]
  D --> E["Dateipakete"]
  E --> F{"Cache-Treffer?"}
  F -->|Ja| I["Dateibefunde"]
  F -->|Nein| G{"Sprache"}
  G --> H["Babel, parse5, PostCSS"]
  G --> J["Tree-sitter WASM"]
  G --> K["Konfiguration oder SQL"]
  H --> I
  J --> I
  K --> I
  I --> L["Auflösung und Qualität"]
  L --> M["Projektgraph"]
  M --> N["Karte und Inspektor"]
  M --> O["Auswirkungsanalyse"]
  M --> P["Vergleich und Export"]
  M --> Q["Arbeitsbereich"]
```

Ein `AbortController` beendet die zu einem Auftrag gehörenden Worker. Ist ein Auftrag überholt, darf sein Ergebnis den neueren Import nicht ersetzen. Der bislang geöffnete Stand bleibt bei einem Abbruch erhalten.

Der Import und die Dateianalyse melden die Zahl bearbeiteter Dateien. Die Fortschrittsanzeige reserviert für das Einlesen die ersten 20 Prozent und für die Syntaxanalyse die folgenden 65 Prozent. Die restliche Phase umfasst die Verknüpfung und Qualitätsprüfung. Diese Phasen sind gewichtet. Die Prozentanzeige ist keine Vorhersage der verbleibenden Zeit.

### Datenmodell

- `Source` enthält den relativen Pfad und den auf LF normalisierten Quelltext.
- `Unit` ist das Parserergebnis einer einzelnen Datei. Es enthält `Item`-Einträge, Importbindungen, zunächst ungebundene `Ref`-Verweise, Exporte, Projektmetadaten und lokale Hinweise.
- `Item` definiert eine ID, den Namen, den Typ, den Quellort und optional den lexikalischen Elternknoten. Funktionen können Parameter, Dokumentation, eine Rückgabetypangabe oder den ersten erfassten Rückgabeausdruck enthalten.
- `Edge` enthält Ursprung, Ziel, Beziehungstyp, Zuordnungssicherheit, Belegpfad, Belegzeile und optional ein Detail wie einen HTTP-Methodennamen. Quellzeilen und Spalten beginnen bei eins. Bei mehreren Inline-Blöcken kann die Spaltenangabe für HTML-Attribute nur näherungsweise stimmen.
- `Graph` fasst Elemente, Beziehungen, Hinweise und Projektprofil zusammen. `indexGraph` erzeugt gerichtete Nachbarschaftslisten, einen Dateiindex und einen Eltern-Kind-Index.
- `Visual` enthält ausschließlich die für eine bestimmte Karte aufbereiteten Knoten und Kanten. Zusammenfassungen halten die Anzahl, die Beziehungstypen und einen repräsentativen Beleg. Exporte des vollständigen Modells greifen auf `Graph` zurück.

Dateien erhalten ihren relativen Pfad als ID. Bei Symbolen kodiert die ID den einbettenden Knoten einschließlich Klasse oder Funktion, ggf. den Modulskriptkontext, Symboltyp, Namen und die erkannte Signatur. Nur bei verbleibenden Kollisionen ist ein Zähler nötig. Das zusätzliche Feld `identity` enthält den Projektnamen und die ID. Damit ein Vergleich verschieden benannter Importe möglich ist, bleiben IDs innerhalb der Graphen relativ. `qualified` beschreibt den Namen samt Elternkette. `fingerprint` verdichtet die Struktur für den Vergleich. Externe Pakete, offene Ziele und Endpunkte besitzen eigene Knoten. Ein Pfad an einem solchen Knoten kann die erste Verwendung statt der Definition bezeichnen.

## Parser und Reichweite

| Sprache | Verfahren | Erfasste Strukturen und Grenzen |
| --- | --- | --- |
| JavaScript, TypeScript, JSX, TSX | Babel-AST mit TypeScript- und JSX-Plugins | Funktionen, Pfeilfunktionen, Methoden, Klassen, Interfaces, Typaliase, Parameter, ausgewählte Variablenzugriffe, Importe, Exporte, Re-Exports, JSX-Tags, Props, Listener und API-Muster. Die Anwendung führt keine vollständige Typinferenz aus. |
| HTML | parse5 mit Quellpositionen | Skripte und Styles werden als Text in ihre jeweiligen Parser gegeben. Verknüpfte lokale Skripte und Stylesheets werden als Importziele aufgenommen. Inline-Events und Klassen oder IDs sind verknüpfbar. |
| CSS | PostCSS-AST | Regeln, Selektoren, `@import`, `@media`, benutzerdefinierte Eigenschaften und `var()`. Keine Auswertung der Kaskade oder der Layoutbedingungen zur Laufzeit. |
| Python | Tree-sitter WASM | Funktionen, Methoden, Klassen, einfache Vererbung, Parameter, Variablen, direkte und relative Importe, Aliasnamen, Aufrufe, ausgewählte HTTP-Dekoratoren und SQL-Strings. Dynamische Modulpfade und Metaklassen bleiben begrenzt. |
| Java, C, C++, Go, Rust und Shell | Eigene Tree-sitter-Grammatik je Sprache, gemeinsamer Besucher | Deklarationen, ausgewählte Aufrufe und je Sprache erkennbare Import- oder Include-Formen. Kein Präprozessor, Klassenpfad, Linker, Makroexpander oder Shell-Interpreter. |
| SQL | Kleiner eigener Lexer mit Tokenlauf | Häufige Tabellen-, Fremdschlüssel- und Zugriffsmuster. Kommentare und einfache Literale werden übersprungen. Komplexe Dialekte, dynamisches SQL, CTEs und Aliasauflösung sind nur begrenzt abgedeckt. |
| JSON und JSONC, YAML, TOML | jsonc-parser, yaml, smol-toml | Schlüssel auf oberster Ebene, ausgewählte Paket- und Workspace-Metadaten, TypeScript-Pfadzuordnungen. Verschachtelte Konfigurationen werden nicht vollständig semantisch interpretiert. |
| Vue und Svelte | Vue Compiler DOM und Svelte Compiler, Babel und Stylesheet-Parser | Syntaxbäume der Komponenten, Skripte und ausgewählte Templatebezüge. Teilanalyse ohne Ausführung der Komponenten. |
| SCSS | postcss-scss | Selektoren und Variablen im Syntaxbaum, keine Ausführung von Sass oder Auflösung aller Mixins. |

Weitere Textformate wie Markdown, PHP, C#, Kotlin und Swift können als Dateien im Such- und Quelltextbestand vorkommen. Für diese Formate ist keine Sprachanalyse implementiert. Die Dateiansicht weist den jeweiligen Analysestatus aus.

### Auflösung und Unsicherheit

Babel-Knoten werden mit ihrem lexikalischen Kontext besucht. Erst nach der Erfassung der Deklarationen werden offene lokale Namen gebunden. Der projektweite Resolver verfolgt relative Pfade, einige Erweiterungs- und Indexvarianten, benannte und Standardexporte, Namespace-Importe, typische JavaScript-Re-Exporte, einfache CommonJS-Formen, deklarierte Pfadaliase und ausgewählte Workspaces. Python-Modulpfade werden gegen lokale Dateien und Paketverzeichnisse geprüft.

| Markierung | Bedeutung | Beispiel |
| --- | --- | --- |
| Aufgelöst | Der Code trägt einen direkten statischen Beleg. | Ein benannter Import verweist auf eine vorhandene Exportdeklaration. |
| Wahrscheinlich | Die Verbindung verwendet einen Zuordnungsschritt, der von Laufzeitbedingungen abhängen kann. | Eine POST-Anfrage passt zu einem erkannten Handler mit gleichem Pfad und passender Methode. |
| Offen | Ein Ziel ist genannt, aber die konkrete Bindung fehlt. | Ein variabler Request-Pfad oder ein Methodenaufruf auf einem unbekannten Objekt. |

Die Markierung gilt für die syntaktische Referenz. Auch eine aufgelöste Referenz sagt nichts darüber aus, ob der betreffende Code zur Laufzeit erreicht wird. Ein Paketname belegt seine Deklaration oder seinen Import, keine erfolgreiche Installation. Bei unklaren Aufrufen findet keine projektweite Zuordnung allein anhand des letzten Methodennamens statt.

Die Datenflussansicht verbindet ausgewählte Verbraucher mit Werten und ihren möglichen Lieferanten. Einfache Argumente und JSX-Props können passenden Parametern zugeordnet werden. Aliasing, Mutation, Promise-Auflösung, Framework-Injektion, Kontrollfluss und höhere Funktionen sind nur teilweise bestimmbar. Die Darstellung ist keine lückenlose Laufzeit- oder Datenherkunftsanalyse.

### Auswirkung und Qualität

Die Auswirkungsanalyse durchläuft die eingehenden Kanten in die Gegenrichtung. Bei einer Dateiauswahl werden auch die enthaltenen Symbole einbezogen und Verbraucher auf Dateien verdichtet. Der Algorithmus bevorzugt einen durchgehend aufgelösten Pfad und innerhalb derselben Sicherheit eine geringere Tiefe. Eine unsichere Kante macht den gesamten darüber erreichten Pfad möglich. Ein direkter Verbraucher liegt eine Kante entfernt. Der Index hält je betroffenem Element den nächsten Schritt zum Ausgangselement. Zyklen erzeugen keine Endlosschleife.

| Prüfung | Regel der Version 1.1 |
| --- | --- |
| Importzyklen | Iterative Suche nach stark zusammenhängenden Komponenten der internen Imports mit Kosaraju |
| Komplexität | Startwert eins pro Funktion, Zuschläge für erfasste Entscheidungen. Bei JavaScript zählen unter anderem Schleifen, bedingte Ausdrücke, logische Operatoren und Catch-Blöcke. Hinweis oberhalb von zehn. |
| Physische Zeilen | Einschließlich Kommentar- und Leerzeilen. Ein abschließender Zeilenumbruch erzeugt keine zusätzliche Zeile. Hinweis oberhalb von 800 Zeilen. |
| Kopplung | Verschiedene ein- und ausgehende Importpartner. Hinweis ab zwölf ausgehenden Importzielen. |
| Zentralität | Mindestens fünf importierende Dateien und mindestens 30 Prozent des Dateibestands |
| Modultiefe | Anzahl der Verzeichnisebenen im Projektpfad |
| Modularisierung | Über 30 direkte Funktionsdeklarationen einer Datei |
| Duplikate | Übereinstimmende, whitespace-normalisierte Funktionsinhalte ab der zweiten Quellzeile bei mindestens sechs Zeilen und 90 Zeichen |
| Aufruftiefe | Kandidaten mit mindestens neun Funktionen in einer verfolgten Aufrufkette ab einem bekannten Einstieg ohne eingehenden Aufruf |
| Nutzung | Nicht exportierte Funktionen ohne erkannte externe Referenz, unbestätigte Importnutzungen und ausgewählte Dateien ohne statische Importpartner |

Die Metrikansicht im unteren Panel zählt Importpartner. Der Inspektor zählt bei Fan-in und Fan-out unterschiedliche direkte Nachbarn des jeweiligen Elements, unabhängig vom Beziehungstyp. Die Dateikomplexität summiert die Komplexitäten der erkannten Funktionen samt Callbacks. Die Schwellen sind Hinweise zur Prüfung, keine automatischen Fehlerurteile. Das Verfahren kann dynamische Verwendung, Einstiegskonventionen und lange Pfade übersehen.

### Versionsvergleich

Zwei `Snapshot`-Objekte werden zuerst über relative IDs verglichen. Bleibt auf beiden Seiten genau ein Symbol mit gleichem Dateipfad, Typ, qualifiziertem Namen und Skriptkontext, lässt sich eine geänderte Signatur zuordnen. Bei den übrigen Funktionen, Klassen und Dateien dienen eindeutige strukturelle Übereinstimmungen als Hinweise auf Umbenennungen oder Verschiebungen. Bei Babel werden Kommentare, Quellpositionen und Formatierungsdetails des AST ausgeblendet. Für andere Fälle greift ein normalisierter Textvergleich. Gleich aussehende Mehrfachtreffer bleiben getrennt. Mehrere Verschiebungen zwischen Verzeichnissen können auf eine Aufteilung oder Zusammenlegung hinweisen. Diese Zuordnung ist heuristisch.

Die Vergleichskarte vereinigt wahlweise Dateien und Imports oder Änderungen an Symbolen beider Versionen. Eine entfernte Datei öffnet den Basistext. Der Änderungsbericht verbindet die strukturelle Sicht mit dem Monaco Diff Editor und listet abhängige Bereiche und Testkandidaten. Der allgemeine JSON-Export bezieht sich auf den aktuellen Stand. Die eigenen Berichtsexporte beziehen sich auf das gewählte Paar. Für verlässliche Vergleiche beide Projekte mit gleicher Wurzel, gleichem Profil und gleichen Regeln analysieren.

## Skalierung und Darstellung

Bis zu vier Analyse-Worker verarbeiten unabhängige Dateien. Die Verteilung hängt von der Anzahl verfügbarer logischer Kerne und Dateien ab. Jeder Worker prüft zunächst den IndexedDB-Schlüssel aus Parserversion, Pfad und SHA-256 des Quelltexts. Bei einem Treffer wird die zugehörige `Unit` übernommen. Der Verknüpfungs-Worker kann belegte Beziehungen unveränderter JavaScript- und TypeScript-Dateien aus dem vorigen Lauf wiederverwenden. Bei Änderungen invalidiert `incremental.ts` die bearbeiteten Dateien und ihre transitiven Importverbraucher. Änderungen am Dateibestand, Projektwechsel, geänderte JSON- oder Vite-Konfigurationen und der optionale Typcheck erfordern einen Neuaufbau. Globale Zuordnungen, Importe, Exporte, Indizes und Qualitätsprüfungen werden erneut berechnet.

Tree-sitter-Worker halten bis zu acht zuletzt analysierte Syntaxbäume für Dateien mit höchstens 196.608 UTF-16-Codeeinheiten im Speicher. Die Worker werden nach 90 Sekunden Leerlauf freigegeben. Bei einer Änderung desselben Pfads im selben Worker wird der veränderte Bereich über gemeinsamen Präfix und Suffix ermittelt. Ein Aufruf von `Tree.edit` und der alte Baum erlauben dem Parser, unveränderte Teilbäume zu nutzen. Bei fehlendem Baum erfolgt ein vollständiger Dateiparse. Für Babel, HTML, CSS und Konfigurationen gilt die inkrementelle Verarbeitung auf Dateiebene.

Dagre berechnet hierarchische und horizontale Layouts. Raster, radiale und modulbezogene Darstellungen nutzen direkte Geometrie, das Kräfteverfahren verwendet D3 Force. Oberhalb von 24 Knoten oder 48 Verbindungen und beim Kräfteverfahren übernimmt ein Worker die Berechnung. Die Treemap verwendet D3 Hierarchy im Hauptthread. Für geänderte Topologien kann ein vollständiger Layoutlauf erforderlich sein. Fixierte und manuelle Positionen werden überlagert. Ein räumlicher Index blendet außerhalb des Ausschnitts liegende SVG-Elemente aus. Die Knoten bleiben im DOM und der Export stellt die gesamte Projektion wieder her. Tabellen, Treffer und Dateibäume rendern Zeilen in der Nähe des sichtbaren Bereichs. Monaco und der PDF-Generator werden bei Bedarf geladen.

Die Projektion bündelt eine Ebene rekursiv, sobald sie mehr als 82 Knoten enthält. Bei über 260 Kanten beginnt die Bündelung bereits oberhalb von 16 Knoten. Für die Treemap gilt eine Schwelle von 400. `cluster` sortiert nach Pfad, Zeile und Name und berücksichtigt Verzeichnisgrenzen. Die Gruppen enthalten die vollständige Mitgliederliste. Öffnen einer Gruppe projiziert diese Teilmenge erneut. Kanten zwischen Gruppen werden nach Richtung, Sicherheit und Änderungsstatus zusammengeführt. Interne Kanten erscheinen bei der Vertiefung. Filter und Fokus schränken den Ausschnitt ausdrücklich ein. Große Einzeldateien unterstützen zusätzlich zur Zeilengruppierung eine Heuristik nach Funktionsnamen.

## Neue Sprache hinzufügen

1. Ordne die Dateierweiterung in `src/analysis/model.ts` einer Sprache zu. Prüfe bei Bedarf die Dateiauswahl in `src/storage/import.ts`.
2. Implementiere `ParserPlugin` aus `src/analysis/parsers.ts` und registriere die Sprache in `parsers`. Der Besucher erhält einen `Collector`, den Quelltext und die Sprachkennung. Lade große Abhängigkeiten dynamisch.
3. Melde Deklarationen mit `add` und Referenzen mit `ref`. Direkte Ziele dürfen nur auf existierende IDs zeigen. Erfasse Importbindungen mit lokalem und exportiertem Namen. Ordne Fehler einer konkreten Quellzeile zu.
4. Ergänze notwendige Regeln für Modulpfade in `src/analysis/resolution.ts` und `src/analysis/link.ts`. Bewahre Mehrdeutigkeit statt einen zufälligen Kandidaten auszuwählen.
5. Ergänze positive, mehrdeutige und fehlerhafte Testfälle. Erhöhe die Parser-Cache-Version in `src/storage/db.ts`, wenn sich das serialisierte Modell oder die Analyse ändert.
6. Erzeuge den Build erneut und prüfe, ob die zusätzlichen Assets im Service Worker landen und ohne Netzwerk funktionieren.

## Lokale Daten und externe Dienste

Der Cache für die App enthält ausschließlich das gebaute Frontend. Die zweite Version der IndexedDB-Datenbank behält `workspaces` und leert beim Upgrade alte Parserbefunde in `units`. `search` speichert Suchindizes, `recency` verwaltet Nutzungszeit und geschätzte Belegung. Gespeicherte Graphen der Version 1.0 enthalten noch alte IDs. Für einen Vergleich mit den neuen Regeln empfiehlt sich ein erneuter Import beider Stände. Die Anwendung stellt keine Dateien über ein Analyse-Backend bereit. Der optionale Git-Helfer erzeugt nur lokale ZIPs. GitHub-Import und Modellanfragen sind getrennte Netzwerkpfade.

Das KI-Formular bildet die Zustimmung aus Ziel, Modell und Prompt. Änderungen daran machen die Zustimmung ungültig. Vor einer Anfrage wird die Freigabe zurückgesetzt. Weiterleitungen sind gesperrt. Externe Adressen benötigen HTTPS, für Loopback ist HTTP möglich. Modelltexte werden als Text gerendert. Der Quelltext eines Projekts und Modellantworten können irreführende Inhalte enthalten. Beide werden von Code Atlas nicht als ausführbare Befehle verarbeitet.
