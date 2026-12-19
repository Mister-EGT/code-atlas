# Technische Referenz für Code Atlas 1.1.0

## Vom Import zur belegten Beziehung

Der ZIP-Import in `src/storage/import.ts` untersucht das Verzeichnis des Archivs, prüft dessen Schutzgrenzen und bestimmt den gemeinsamen Wurzelpfad. Unterhalb dieser Wurzel gelten die Ausschlussmuster. Der Import liest zunächst nur benötigte Metadaten wie `.gitignore`. Die Größenabrechnung der Analyse greift bei den tatsächlich ausgewählten Dateien. Schlägt eine einzelne Leseoperation fehl, erhält der Nutzer nach Möglichkeit einen Eintrag im Importprotokoll. Eine beschädigte Archivstruktur oder ein überschrittenes Schutzlimit kann den Auftrag insgesamt beenden. Im [Benutzerhandbuch](../README.md) stehen die Grenzwerte und Startbefehle.

Die eigene, serialisierbare Zwischendarstellung ist in `src/analysis/model.ts` beschrieben. Jeder `ParserPlugin` arbeitet dateiweise mit dem Collector. Ein Dateiknoten existiert auch dann, wenn nur Volltextsuche möglich ist. `Unit` hält die Deklarationen, Exporte, Importe, offenen Referenzen und, sofern der Parser sie liefert, lexikalische Bereiche und Metadaten. `Item` kann einen Elternknoten, Zeilen und Spalten, Offsets, Signatur, Strukturabdruck, Typinformation und Framework-Tags enthalten. Die Positionsangaben beziehen sich auf den lokalen Quellstand mit vereinheitlichten Zeilenenden. Das optionale Kontrollflussmodell wird separat für die angeforderte Funktion erzeugt. Die Zwischendarstellung führt keine fremden Plugins aus.

`resolution.ts` bestimmt lokale Module, `link.ts` ordnet Exporte und Symbole zu, `endpoints.ts` behandelt HTTP-Ziele. Jede Kante im verbundenen Modell trägt Pfad, Zeile, Typ und Sicherheit. Ein direkter syntaktischer Beleg kann beispielsweise einen tatsächlich geschriebenen Namen bestätigen. Die zusätzliche Bindungsprüfung klärt, welche Definition dazu passt. Die Herkunft der Zuordnung und die Sicherheit der Zielauswahl haben unterschiedliche Bedeutung. Auch ein sicher benanntes Ziel belegt keinen Aufruf zur Laufzeit. Beim Export enthalten Projektionen weniger Details als der JSON-Gesamtgraph.

### Lokale Module und Konfiguration

1. Für jede Quelldatei wird der einschlägige Konfigurationskontext ermittelt. Der Resolver folgt auflösbaren `extends`-Verweisen und berücksichtigt die Herkunft der Konfigurationspfade. Exakte Aliasnamen werden ohne Zugriff auf einen Wildcard-Rest verarbeitet. Bei Platzhaltern entscheidet der passende Präfix und Suffix. Mehrere Zielpfade werden gegen die tatsächlich vorhandenen Dateien geprüft.
2. `baseUrl` kann allein verwendet werden. Unterverzeichnisse können eigene TypeScript-Konfigurationen enthalten. Typische Erweiterungs- und Indexvarianten, benannte und Default-Exporte, Re-Exports und Namespace-Importe werden berücksichtigt.
3. Der Resolver zieht lokale Paketnamen, Workspaces, `package.json`-Felder `imports` und `exports` sowie auflösbare Bedingungen und Unterpfade heran. Das unterstützt unter anderem getrennte Ziele für ESM und CommonJS.
4. Bei einer Vite-Konfiguration erkennt `structure.ts` den statischen Teil von `resolve.alias` im Default-Export. Dazu gehören Objekt- und Arrayform, Stringliterale sowie ausgewählte Aufrufe von `resolve`, `join`, `fileURLToPath` oder `new URL` mit konstanten Argumenten. Variablen aus der Umgebung, Plugins und berechnete Ersatzwerte bleiben unberücksichtigt.
5. Scheitert eine erkannte lokale Zuordnung, bleibt die Bindung offen. Ein erkannter Paketname dokumentiert lediglich die Deklaration oder Nutzung. Benutzerdefinierte Resolver, sämtliche Node-Bedingungen und die tatsächliche Installation des Abhängigkeitsbaums kann Code Atlas aus einem Teilausschnitt nicht rekonstruieren.

### JavaScript und TypeScript

Babel registriert Definitionen im jeweiligen lexikalischen Bereich. `var` gehört zur umgebenden Funktion oder Programmebene. `let` und `const` bleiben im Block. Die Bindung offener Namen erfolgt nach Erfassung der Deklarationen. Damit sind spätere Funktionsdeklarationen, Verschattung und eingefangene Variablen unterscheidbar. Die Verfügbarkeit eines Wertes vor der Initialisierung wird nicht simuliert.

Bei mehreren HTML-Modulskripten erhält jeder Block einen eigenen Kontext. Die Reihenfolge der Modulskripte kann Bestandteil ihrer Identität sein. Verweise aus klassischen Skripten haben andere Sichtbarkeitsregeln. Über dynamische globale Zuweisungen hergestellte Beziehungen bleiben eingeschränkt.

Für einfache unveränderte Aliase, Destructuring, Objektmethoden, über `new` gebundene Instanzen, bekannte Elternklassen und Funktionsparameter entstehen getrennte Referenzarten. Eine übergebene Callback-Funktion ist noch kein Aufruf. Bei überladenen Deklarationen lassen sich zusätzliche Signaturen erfassen. Dynamische Prototypänderungen, Laufzeitdispatch, beliebige Aliasketten und alle Überladungsregeln bleiben außerhalb der gesicherten Aussagen.

Im Profil **Vertieft** erstellt `semantic.ts` ein TypeScript-Programm im Verknüpfungs-Worker. Der Compilerhost sieht nur importierte JS- und TS-Dateien einschließlich JSX und TSX. Er nutzt `noEmit` und `noLib` und liest weder das reale Dateisystem noch entfernte Typbibliotheken. Der TypeChecker ergänzt Typtexte und prüft bei noch ungebundenen Methodenaufrufen die gefundene Signatur. Nur ein passender Methodenname mit Implementierung und übereinstimmender AST-Position wird übernommen. Solche Kanten tragen `typescript` und die Sicherheit `likely`. Über 3.000 Skriptdateien oder 10.000.000 UTF-16-Codeeinheiten bleibt es bei der Babel-Analyse. Dies begrenzt den Zusatzaufwand, ein vollständiger Projekt-Typecheck mit Abhängigkeiten wäre erheblich umfangreicher.

### Identität und Vergleich

Der relative Symbolschlüssel enthält die Besitzerkette. Wird eine neue Klasse mit einer Methode `run()` eingefügt, behalten die gleichnamigen Methoden anderer Klassen ihre Schlüssel. Für JS/TS berücksichtigt die Signatur Parameterstrukturen, explizite Rückgabetypen und ggf. Methodenart und `static`. Ein zusätzlicher Fingerabdruck des Funktionskörpers ermöglicht einen Paarungsvorschlag bei geänderter Position oder geändertem Namen. Die kurzen Struktur-Hashes sind Heuristiken und kein Beweis semantischer Gleichheit. Anonyme, identische Funktionen im selben Bereich oder gleichzeitig umbenannte und stark umgebaute Funktionen bleiben schwierig.

`inspect.ts` vergleicht zunächst identische IDs und sucht dann eindeutige Paarungen über den qualifizierten Namen bzw. den Strukturabdruck. Geänderte ausgehende Beziehungen, Schnittstellen und Komplexitäten werden getrennt von einer bloßen Umformatierung betrachtet. Bei anderen Parsern ist der normalisierte Textvergleich empfindlicher. Die Vergleichskarte kann eine Verschiebung als zwei Positionen darstellen. Im Bericht und Monaco Diff Editor sind der alte und neue Stand zusammengeführt, soweit die Paarung gelingt.

`report.ts` berechnet die Rückwärts-Erreichbarkeit von den Änderungen in **beiden** Graphen aus. Offene Kanten werden dabei ausgelassen. Zu den betroffenen Pfaden gehören auch die unmittelbar geänderten Dateien. Dateinamen und Verzeichnisse wie `tests`, `spec`, `.test.` und `test_` bestimmen Testkandidaten. Für Befunde werden ID, Titel und Detail verglichen. Eine geänderte Meldung kann als entfallen und hinzugekommen erscheinen. Paketinformationen werden aus dem Graphen und den vier üblichen Abhängigkeitslisten der Paketmanifeste gewonnen. Änderungen an Regeln und die jeweiligen Summen der Dateikomplexitäten werden separat ausgewiesen. Für die Textprüfung dient der direkte Monaco-Vergleich. Die Berichtsexporte erzeugen Markdown, JSON und PDF.

## Graph, Pfade und Navigation

Die aktuelle Projektion steht zwischen dem vollständigen Graphen und der SVG-Darstellung. SVG bleibt für auswählbare Knoten, Tastaturnavigation und bearbeitbare Exporte erhalten. Die Begrenzung der Bildkomplexität geschieht durch rekursive Gruppen und Bündelung vor dem Layout. Die räumliche Abfrage beschränkt anschließend die sichtbaren Elemente. Dies hält die DOM-Größe pro Projektion überschaubar. Es gibt keinen zusätzlichen WebGL- oder Canvas-Renderer. Eine neue Topologie kann ein vollständiges Layout der sichtbaren Gruppen erfordern.

Die acht Detailstufen von `src/graph/clusters.ts` reichen vom Projekt bis zur Belegstelle. Bei einem Wechsel dient der Bereich am Zeiger als Orientierung. Ist das Element in der Folgestufe zusammengefasst, kann sich seine Lage ändern. Bei großen Einzeldateien kennzeichnen erkannte Namen wie `readFile`, `snapWindow` oder `installPkg` mögliche Funktionsgruppen. Diese Automatik beruht auf Namensmustern und kann falsch liegen. Manuell benannte Auswahlgruppen und die Gruppierung nach Quellabschnitten ergänzen sie. Die Gruppen legen keine neuen Beziehungen an.

`src/analysis/explorer.ts` durchsucht die gerichteten Nachbarschaftslisten. Die erste Breitensuche liefert einen kürzesten Pfad nach Kantenzahl. Die Alternativen entstehen durch Varianten der Präfixe nach dem Verfahren von Yen. Wiederholungen eines Knotens sind innerhalb eines Pfads ausgeschlossen. Die Suche liefert bis zu sechs Pfade. Die Tiefe lässt sich auf 1 bis 40 Schritte begrenzen. Richtung, exakter Beziehungstyp, Zuordnungssicherheit und kommagetrennte Pfadpräfixe schränken die Suche ein. Nach 250.000 geprüften Nachbarschaftsschritten signalisiert die Suche das Budgetlimit. Ein abgebrochener Lauf belegt keine Unerreichbarkeit.

Die visuelle Graphabfrage kennt direkte Aufrufer, Store-Zugriffe von Komponenten, Dateien in Importzyklen, Komplexitätsgrenzen, Endpunkte ohne bekannte Verbraucher, Wertquellen und Wertverwendung. Die Ergebnismenge kann als Teilgraph geöffnet werden. Für Wege zwischen zwei Elementen ist der Relationship Explorer zuständig. Es gibt keine frei ausführbare Abfragesyntax.

### Datenfluss und Framework-Grenzen

Die Herkunftssicht folgt ausgewählten Daten-, Lese-, Rückgabe-, Request-, Datenbank- und Callback-Bezügen. Schreib- und Mutationskanten werden im Hinblick auf die Herkunft umgedreht. Die Verwendungssicht wendet die Gegenrichtung an. Einfache Bindungen, Argumente, Rückgaben, Objektfelder, Props und State-Verwendungen liefern Anhaltspunkte. Die Analyse führt keine vollständige pfadsensitive Wertverfolgung über Aliase oder verschiedene Speicherzustände durch.

| Bereich | Statisch nutzbare Hinweise | Wichtige Grenze |
| --- | --- | --- |
| React | JSX-Hierarchie und Props, Events, Hook-Namen, State-Paare, Context, Lazy-Imports, ausgewählte Store- und Query-Muster | Keine Ausführung von Hooks, Providern, Zustand oder TanStack Query. Namenskonventionen können mehrdeutig sein. |
| Next.js | App- und Pages-Verzeichnisse, Layouts, Gruppen und dynamische Segmente, API-Dateien, Client- und Server-Direktiven, Middleware | Rewrites, Servergrenzen und generierte Routen lassen sich nur teilweise aus Quelldateien bestimmen. |
| Python | Lokale Pakete, ausgewählte FastAPI- und Flask-Dekoratoren, Django-Pfade und SQLAlchemy-Tabellenangaben | Dynamische Routerregistrierung und vollständige ORM-Vererbung fehlen. |
| SQL und Datenbanken | Statische Abfragen und Tabellen, Fremdschlüssel, direkte Zugriffe und ausgewählte Supabase-Muster | Kein vollständiger Dialektparser, keine Ausführung von Migrationen oder Verbindung zu einer Datenbank. |
| Vue, Svelte, SCSS | `@vue/compiler-dom` im SFC-Modus, Svelte-Compiler und `postcss-scss` mit Skript-, Event- bzw. Stilbesuchern | Teilanalyse. Template-Makros, Reaktivitätsauflösung und Sass-Auswertung sind eingeschränkt. |

Die Kennzeichnung **AST analysiert**, **Teilanalyse**, **Nur Text** oder **Parserfehler** gilt jeweils für die Datei. Auch eine erfolgreiche AST-Analyse kann einzelne Laufzeitbindungen offenlassen.

### HTTP-Ziele

Anwendung und Service werden anhand der nächstgelegenen Paketwurzel und typischer App- oder Serviceverzeichnisse abgeleitet. Ein Endpunkt speichert zusätzlich die relative Projektwurzel, Host sofern vorhanden, Router, Methode, Route, Parametersegmente, Versionssegment wie `v2` und Handler sofern bekannt. Der Definitionsschlüssel unterscheidet Router, Datei und registrierende Funktion. Die Zuordnung berücksichtigt den Host, Methoden und statisch passende Segmente. Lokale Kandidaten und exakte Pfade werden bevorzugt. Eine einzige passende Zuordnung bleibt wahrscheinlich. Bei mehreren passenden Zielen enthält der offene Clientknoten Kandidaten. Reverse Proxies oder transparente Weiterleitungen können weitere Beziehungen herstellen, die hier nicht nachweisbar sind.

## Control Flow Explorer

`control.ts` parst eine ausgewählte Funktion in einer eigenständigen JS-, JSX-, TS- oder TSX-Datei anhand ihrer Offsets erneut. Ausgehend von normalen und außergewöhnlichen Ausgängen werden Anweisungsfolgen rückwärts aufgebaut. Jede Anweisung erhält ihre Fortsetzungen für den Normalfall, Rückgaben, Fehler und ggf. Schleifensprünge. Bedingungen erhalten beschriftete Nachfolger, Schleifen Rückkanten und Switch-Fälle Übergänge einschließlich Durchfallen. Ein `finally`-Block kann für verschiedene Fortsetzungen mehrfach erscheinen. Aufrufe und `await` enthalten mögliche Fehler- oder Ablehnungspfade. Nur vom Einstieg erreichbare Blöcke werden dargestellt.

Implizite Ausnahmen, Generatoren, komplexe Ausdrucksauswertungen und Laufzeiteffekte sind teilweise modelliert. Markierte Sprünge, `with`, fehlende eindeutige Funktionspositionen und Funktionen mit mehr als 1.200 konstruierten Blöcken führen zu einer Meldung. Die Blockauswahl führt zur Originalstelle. Es wird kein Projektcode ausgeführt.

Die JS/TS-Komplexität ist eine syntaktische Entscheidungsmetrik. Jede Funktion beginnt bei eins. Je ein Punkt kommt hinzu für `if`, `for`, `for in`, `for of`, `while`, `do while`, `catch`, den ternären Operator, jeden logischen Ausdruck einschließlich `??` und jedes `case` außer `default`. Verschachtelte Funktionen erhalten getrennte Zähler. Die optionalen Fehlerkanten der Kontrollflussdarstellung gehen nicht zusätzlich in diese Metrik ein.

## Architekturregeln

[atlas.rules.json](atlas.rules.json) zeigt alle unterstützten Regeln. Der Editor verarbeitet ein JSON-Array mit höchstens 100 Einträgen. Jeder Eintrag besitzt `name`, `kind`, `from`, `to` und `allow` als Text sowie `max` als nichtnegative Ganzzahl. Der Name muss ausgefüllt sein. Pfade sind projektrelative, groß- und kleinschreibungssensitive Präfixe mit Schrägstrichen. Ein leeres `from` gilt für das gesamte Projekt. Für ganze Verzeichnisse sollte das Präfix mit einem Schrägstrich enden.

| `kind` | Prüfung |
| --- | --- |
| `db` | Direkte `query`-Kante aus dem Quellbereich. Auch eine offene Tabelle kann einen Datenbankzugriff anzeigen. |
| `only` | Externe Zugriffe auf `to` müssen das zugelassene Präfix `allow` verwenden. Interne Zugriffe des Zielbereichs bleiben frei. Beide Zielangaben sind erforderlich. |
| `deny` | Direkte dateiübergreifende Beziehung aus `from` nach `to`. Das Ziel ist erforderlich. |
| `complexity` | Funktionskomplexität größer als `max`. |
| `cycles` | Vorhandene Befunde zu stark zusammenhängenden Komponenten der Dateiimports mit einer Belegdatei in `from`. |

`only` und `deny` berücksichtigen aufgelöste und wahrscheinliche Imports, Aufrufe, Komponentenverwendungen, Lese- und Vererbungsbezüge. Die Prüfungen sind direkt. Ein indirekter Zugriff über einen Vermittler erfordert eine gesonderte Pfadprüfung. Regeln erzeugen lokale Befunde samt Quellbeleg und Markierung. Ihre Definitionen werden mit dem Arbeitsstand gesichert.

## Speicherung, Suche und Abbruch

Die React-Komposition in `src/App.tsx` delegiert Projektwechsel, Import, Analyse und Arbeitsstände an `useProject`. `useTabs` hält getrennte Ansichten samt Filtern, Auswahl und Darstellung. Die Navigationshistorie hält bis zu 80 Einträge. `useNavigation`, `usePanels`, `actions.ts` und `DialogHost` koordinieren Navigation, Größen, Befehle und Dialoge. Die Karte verwaltet die Kamera und Positionsänderungen. Ein Teilgraph bleibt über einen gespeicherten Arbeitsbereich erhalten.

Die Datenbank `code-atlas-local` verwaltet Arbeitsstände getrennt von ersetzbaren Caches. Der Dateischlüssel enthält Parserversion, relativen Pfad und SHA-256 des Quelltexts. Die erste Textsuche erstellt je Datei Zeilenanfänge und unterhalb von zwei Millionen UTF-16-Codeeinheiten einen Trigrammindex für Blöcke von 32 Zeilen. Der Index dient zur Vorauswahl. Anschließend wird die konkrete Zeile geprüft. Reguläre Ausdrücke, kurze Suchbegriffe und unscharfe Suchen können vollständige Durchläufe benötigen. Symbolnamen werden über die Modellliste geprüft. Ein Name mit exakter Übereinstimmung erhält Vorrang vor einem Präfix und weiteren Treffern. Pro Quellzeile gibt es höchstens einen Texttreffer. Die Seiten enthalten je 200 Einträge ohne früheres Gesamtlimit von 1.000. Ein Suchauftrag hat regulär 30 Sekunden, mit regulärem Ausdruck 4,5 Sekunden. Gespeicherte Suchen merken den Suchtext.

Der Cache verwirft nach geschätzter Belegung die am längsten ungenutzten Datei- und Indexeinträge. Das Budget ist von 8 bis 1.024 MiB einstellbar, Vorgabe 128 MiB. Serialisierte Größe, Browserquote, tatsächlicher Heap und Speicher für manuelle Snapshots unterscheiden sich. Der aktuelle Quellstand liegt im RAM. Zwischen Workern können strukturierte Kopien entstehen. Ein vollständiger bedarfsgesteuerter Quelltextspeicher und eine OPFS-Abhängigkeit gehören nicht zu diesem Release. Der Speichervergleich steht im [Prüfbericht](PRUEFBERICHT.md).

Ein laufender Import oder eine Analyse kann die zugeordneten Worker beenden. Bereits gesicherte Parsergebnisse bleiben nutzbar. Neue Projektdaten übernehmen den bisherigen Stand erst nach erfolgreicher Verarbeitung. Ein Transfer-Backup enthält die Quelldaten, das Profil, die Ausschlüsse und die Regeln eines Standes. Die Wiederherstellung erzeugt daraus einen neuen Analysegraphen. Es enthält keine vollständige Versionschronik, keine Zugangsgeheimnisse der Anwendung und keine gerätespezifischen Layouts. Die importierten Quellen selbst können vertrauliche Angaben enthalten.

## Agent Handoff und externe Dienste

Der Agent Handoff erzeugt lokal einen Markdown-Arbeitsauftrag zu ausgewählten Befunden. Quellorte, belegte Nachbarn und mögliche Auswirkungen helfen bei der Prüfung. Die beschriebenen Prüfungen sind Anweisungen für den Empfänger. Eine technische Ursache muss am konkreten Projekt verifiziert werden. Es erfolgt kein automatischer Versand.

Beim optionalen Assistenten wird der konkrete Datenumfang vor dem Senden angezeigt. Projektstruktur, ausgewählte Beziehungen, Befunde und zusätzlich aktivierter Kontext können auch ohne Quelltext vertraulich sein. Ein Codeausschnitt ist gesondert aktivierbar. Die Zustimmung ist einmalig an URL, Modell und Prompt gebunden. Der Service Worker hält statische Anwendungsdateien lokal und speichert keine Antworten externer Dienste. GitHub-Import und Modellanfragen benötigen jeweils eine erreichbare Gegenstelle.
