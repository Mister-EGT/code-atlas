# <img src="public/atlas.svg" width="32" align="left" alt=""> Code Atlas

**Interaktive Architekturkarten für Softwareprojekte** · v1.1.0

[Komplettpaket herunterladen](https://github.com/Mister-EGT/code-atlas/releases/download/v1.1.0/Code-Atlas-v1.1.0.zip) · [Release ansehen](https://github.com/Mister-EGT/code-atlas/releases/tag/v1.1.0) · [Architektur](docs/ARCHITEKTUR.md) · [Entwicklung](#entwicklung-und-überprüfung) · [Mitwirken](CONTRIBUTING.md)

Code Atlas liest ein Projekt im Browser und baut aus dem Quellcode eine interaktive Architekturkarte auf. Über einen Knoten gelangst du zum Symbol, seinen Verwendungen und der Fundstelle im schreibgeschützten Monaco Editor. Für Import, statische Analyse, Suche, Diagramme und Export ist kein KI-Dienst erforderlich.

Der Einstieg in die neuen Analysen liegt in der Tabzeile unter **Werkzeuge**. Auf dem Tablet öffnest du das Menü über das Symbol mit den verbundenen Punkten rechts oben. Für einen ersten Test wähle **Relationship Explorer** und gib im Beispiel als Start `submitOrder` und als Ziel `sendOrder` ein. Die Zeile im Ergebnis führt zum Aufruf, **Auf Karte zeigen** öffnet den Pfad in einem eigenen Tab.

Die mitgelieferten [Versionshinweise](CHANGELOG.md) beschreiben die Änderungen gegenüber 1.0.0. Im [Prüfbericht](docs/PRUEFBERICHT.md) und in den [Messungen](docs/BENCHMARKS.md) stehen die tatsächlich getesteten Fälle und Einschränkungen.

## Versionen

| Version | Schwerpunkt | Paket |
| --- | --- | --- |
| [v1.1.0](https://github.com/Mister-EGT/code-atlas/releases/tag/v1.1.0) | Beziehungspfade, Architekturregeln, Vergleich bis zur Symbolebene | [ZIP](https://github.com/Mister-EGT/code-atlas/releases/download/v1.1.0/Code-Atlas-v1.1.0.zip) · [SHA-256](https://github.com/Mister-EGT/code-atlas/releases/download/v1.1.0/Code-Atlas-v1.1.0.zip.sha256) |
| [v1.0.0](https://github.com/Mister-EGT/code-atlas/releases/tag/v1.0.0) | Erste Version mit zehn Ansichten, Monaco und Offlinebetrieb | [ZIP](https://github.com/Mister-EGT/code-atlas/releases/download/v1.0.0/Code-Atlas-v1.0.0.zip) · [SHA-256](https://github.com/Mister-EGT/code-atlas/releases/download/v1.0.0/Code-Atlas-v1.0.0.zip.sha256) |

[Codeänderungen vergleichen](https://github.com/Mister-EGT/code-atlas/compare/v1.0.0...v1.1.0) · [Technische Referenz](docs/INTELLIGENCE.md) · [Beispielregeln](docs/atlas.rules.json)

## In zwei Minuten starten

Lade **[Code-Atlas-v1.1.0.zip](https://github.com/Mister-EGT/code-atlas/releases/download/v1.1.0/Code-Atlas-v1.1.0.zip)** herunter und entpacke das gesamte Archiv. Es enthält den fertigen Build in `dist`, die Startprogramme und den Quellcode. Zum Starten genügt Python ab Version 3.9.

> Bei einem Git-Klon oder dem automatischen GitHub-Download „Source code“ erstellst du den Build zuerst mit `npm ci` und `npm run build` unter Node.js 24.

### Windows 11

Mit installiertem Python 3.9 oder höher öffnest du `Start-Windows.cmd` im entpackten Hauptordner. Der Starter bindet den lokalen Dateiserver an die Loopback-Adresse und öffnet die App im Standardbrowser. Alternativ kannst du im Projektordner folgenden Befehl ausführen.

```powershell
py -3 start.py --open
```

### iPad und a-Shell

1. Entpacke das ZIP in der Dateien-App. Lege den entpackten Ordner in einem für a-Shell zugänglichen Verzeichnis ab.
2. Öffne a-Shell. Mit `pickFolder` kannst du in unterstützten Versionen den entpackten Ordner auswählen. `ls` sollte `start.py` und `dist` zeigen.
3. Starte im Hauptordner den statischen Server.

```sh
python3 start.py
```

4. Öffne in Safari [http://127.0.0.1:4180/](http://127.0.0.1:4180/). Auf dem iPad ist es für die erste Einrichtung hilfreich, a-Shell und Safari nebeneinander geöffnet zu lassen.
5. Warte, bis die App vollständig geladen ist. Über das Teilen-Menü kannst du sie zum Home-Bildschirm hinzufügen. Öffne auch die installierte App einmal bei laufendem Server. Für ein Projekt mit Unterordnern ist der ZIP-Import auf einem iPad die zuverlässigste Wahl.
6. Zum Beenden des Servers nutze `Strg+C` im Terminal. Falls das Betriebssystem a-Shell pausiert oder den Browsercache entfernt, starte denselben Befehl erneut.

Der Start auf einem physischen iPad oder in a-Shell wurde nicht gemessen. Der Build wurde mit Playwright in Chromium und WebKit mit Touch-Eingaben geprüft.

### Andere Rechner und statisches Hosting

```sh
python3 start.py --port 4180
```

Alternativ kannst du den Inhalt von `dist` unter einer eigenen HTTPS-Adresse bereitstellen, auch in einem Unterverzeichnis. Der Server muss `.wasm` als `application/wasm` und JavaScript mit einem passenden JavaScript-MIME-Typ ausliefern. Alle Laufzeitdateien inklusive Schriften, Editor, Parser und PDF-Bibliothek liegen lokal bei. Ein Doppelklick auf `index.html` genügt wegen der Module, Web Worker und des Service Workers nicht.

Der Python-Prozess liefert ausschließlich statische Dateien aus. Das Einlesen und Analysieren deiner Projekte erfolgt in deinem Browser. Das Startskript sendet die importierten Dateien nicht an den Server.

## Erste Erkundung

Beim ersten Start analysiert die App `orbit-store`. Das enthaltene Beispiel ist ein kleines Quellprojekt mit React, TypeScript, einem Python-Backend und SQL-Schema. Die Diagramme entstehen beim Import aus dem Beispiel in `src/demo.ts`.

1. Wähle in der Architektur `cartStore.ts`. Im Inspektor siehst du die Komponenten, die diesen Store importieren.
2. Wähle `cartTotal` unter „Symbole“. „Quellcode“ zeigt die Definition. Die Verweise unter „Eingehend“ springen zur aufrufenden Funktion. Die jeweilige Zeilennummer öffnet den Beleg.
3. Öffne „Impact“. Die Pfade führen von betroffenen Verbrauchern zur ausgewählten Abhängigkeit. Wahrscheinliche Zuordnungen bleiben erkennbar.
4. Öffne „Ereignisse“ und verfolge den Checkout vom Button über `submitOrder`, `sendOrder` und `postOrder`. Der Pfad `/api/orders` passt zum Handler `save_order`. Der Übergang zwischen den getrennten Anwendungen ist eine statische Vermutung.
5. Öffne „Datenbank“. Die SQL-Belege zeigen Zugriffe auf `orders`, `order_items` und `products`.
6. Klicke im unteren Bereich auf „Hinweise“. Das Beispiel enthält eine ältere Rabattfunktion ohne erkannte Aufrufe. Prüfe den Kontext, bevor du aus einem Hinweis eine Änderung ableitest.

## Projekte importieren und aktualisieren

Unter „Importieren“ stehen Dateien, Ordner, ZIP, GitHub und gespeicherte Stände zur Auswahl. Die App startet keine Build-Skripte, installiert keine Projektpakete und hängt importiertes HTML nicht in die Ansicht ein.

| Quelle | Vorgehen und Verhalten |
| --- | --- |
| Einzeldatei | Wähle eine oder mehrere UTF-8-Textdateien. Mehrere separat gewählte Dateien erhalten nur ihren Dateinamen. |
| HTML | Inline-Skripte und Styles werden mit ihren ursprünglichen Zeilennummern untersucht. Für verknüpfte lokale Dateien bitte den ganzen Ordner oder ein ZIP einlesen. |
| Projektordner | Die Verzeichnisstruktur bleibt relativ zur Auswahl erhalten. Browser ohne passende Ordnerauswahl können ein ZIP verwenden. |
| ZIP | Ein gemeinsamer Projektordner wird normalerweise entfernt. Übliche Quellwurzeln wie `src` oder `app` bleiben bestehen. |
| Öffentliche GitHub-Repositories | Gib `owner/repo` oder die Repository-URL an. Wähle optional eine Revision oder gib sie direkt ein. Der Abruf erfolgt ohne Token über die GitHub-API und die zugehörigen Rohdateien. Netzwerk und öffentliche Leserechte sind erforderlich. |
| Lokaler Git-Arbeitsbaum | Öffne den Ordner. Auch uncommittete Änderungen sind dann Teil der Analyse. Das interne Verzeichnis `.git` bleibt ausgeschlossen. |
| Lokale Git-Historie | Erzeuge mit dem beiliegenden Hilfsprogramm je Revision ein ZIP und importiere diese Stände. Das Hilfsprogramm braucht Git und Python. |

„Importregeln und Ausschlüsse“ enthält die konfigurierbaren Regeln. Sie verwenden Gitignore-Muster, jeweils eine Regel pro Zeile. Die App wertet verfügbare `.gitignore`-Dateien pro Verzeichnis aus. Zusätzliche Ausschlüsse haben Vorrang. Standardmäßig sind unter anderem `node_modules`, `dist`, `.next`, `.venv`, stark verkleinerte JS/CSS-Dateien und `.env*` ausgenommen. Einzelne Browser lassen versteckte Dateien bei der Ordnerauswahl weg.

Die Analysegrenzen sind 16 MiB je relevanter Datei, 96 MiB unterstützter Text je Import und 15.000 Dateien. Code Atlas inventarisiert ZIPs zuerst und entpackt nur Regeldateien, Git-Metadaten und die nach der Auswahl benötigten Dateien. Eine ausgeschlossene 17-MiB-Datei in `dist` belastet das Analysebudget nicht. Für die Inventur gelten eigene Schutzgrenzen von 256 MiB Archivgröße, 60.000 Einträgen und 4 GiB deklarierter Gesamtgröße. Einträge über dem Analysebudget, Binärdaten, ungültige Pfade oder unbekannte Dateitypen findest du unter **Werkzeuge → Projekte und Snapshots → Importprotokoll**. Ein beschädigtes Archivverzeichnis und systematische Dekompressionsfehler können den Import weiterhin abbrechen. Die Grenzwerte garantieren keine ausreichende Speicherkapazität auf deinem Gerät.

**Eine Datei aktualisieren.** Öffne per Rechtsklick oder langem Drücken das Menü einer Datei. „Datei im Projekt aktualisieren“ ersetzt den Inhalt unter dem bestehenden Projektpfad in einer neuen lokalen Analyse. Der vorige Stand erscheint als Vergleichsbasis. Die Originaldatei auf dem Gerät bleibt unverändert. Für mehrere Änderungen öffne **Projekte und Snapshots → Dateien und Ausschlüsse bearbeiten**. Mehrere Einzeldateien werden eindeutigen Projektpfaden zugeordnet. Gib bei gleichen Namen den Zielordner an. Ein Ordner wird relativ zu seiner Wurzel zusammengeführt. Fehlende Dateien entfernst du über Häkchen und den Knopf oben. Bei Änderungen an Ausschlüssen werden vorhandene Dateien erst bei einer erneuten Auswahl der Quelle ausgefiltert. Unveränderte Einheiten werden bei vorhandenem Cache wiederverwendet.

### Lokale Git-Stände

Die folgenden Beispiele laufen im entpackten Code-Atlas-Ordner. Passe Repository-Pfad und Revisionen an. Verwende unter Windows bei Bedarf `py -3` anstelle von `python3`.

```sh
python3 scripts/git_snapshot.py ../mein-projekt --list
python3 scripts/git_snapshot.py ../mein-projekt main v1.2.0 HEAD~1 --out ../staende
```

Das Programm liest Git-Objekte über `ls-tree` und `cat-file`. Es wechselt keinen Branch und verändert weder Index noch Arbeitsbaum. Es übernimmt reguläre Textdateien und eine kleine Datei mit Repository, Referenz und Commit-ID. Es überspringt unter anderem Symlinks, Submodule, Binärdaten, bekannte Schlüsseldateien und große generierte Ordner. Die ZIP-Dateien können vertraulichen Projekttext enthalten. Ein vorhandenes Archiv gleichen Namens wird nicht überschrieben.

## Karte und Navigation

| Ansicht | Inhalt |
| --- | --- |
| Architektur | Verzeichnisse, Dateien, Symbole und ihre Beziehungen. Auf Dateiebene stehen interne Imports im Mittelpunkt. |
| Abhängigkeiten | Imports, externe Modulnamen und deklarierte Pakete |
| Aufrufgraph | Erkannte Aufrufe und Vererbung |
| Datenfluss | Zugriffe, Argumente, Komponenten-Props, Zuweisungen und angrenzende API- und Datenbankzugriffe |
| Komponenten | JSX-Verwendungen und erkannte Komponenten |
| Ereignisse | Listener, Auslöser, Handler und folgende Aufrufe bis zu acht Erweiterungsschritten |
| API-Karte | Erfasste Requests, Routen, Handler sowie angrenzende Aufrufe |
| Datenbank | Tabellen, Abfragen und Fremdschlüssel mit verbundenen Aufrufern |
| CSS-Struktur | Stylesheets, Selektoren, Variablen, Media Queries und statisch zuordenbare Elemente |
| Treemap | Flächen nach physischen Zeilen oder geschätzter Komplexität. Ein Klick auf die Metrik wechselt die Gewichtung. |
| Impact | Rückwärts über bekannte Beziehungen ermittelte direkte, indirekte und mögliche Verbraucher |

- Verschiebe den Hintergrund oder einzelne Knoten durch Ziehen. Zoome mit Mausrad, zwei Fingern oder den Zoomtasten. Klicke in die Minikarte, um den Ausschnitt zu verschieben.
- Die automatische Detailfolge umfasst Projekt, Anwendungen, Module, Verzeichnisse, Dateien, Klassen und UI, Symbole sowie Belegstellen. Zoome mit dem Zeiger über dem interessierenden Knoten. Die Karte versucht, den räumlichen Bezug zu diesem Element beizubehalten. Über das Ebenenmenü kannst du die Ansicht festsetzen. Der Menüeintrag „Automatischer Zoom“ aktiviert den Wechsel erneut.
- Große Einzeldateien werden auf Symbolebene nach statischen Namenshinweisen und ergänzend nach Position zusammengefasst. „Automatisch“ kennzeichnet Vermutungen. Markiere in einer Einzeldatei mehrere Symbole und wähle **Werkzeuge → Auswahl gruppieren**, um selbst eine Gruppe zu benennen.
- Bei vielen sichtbaren Elementen bündelt die Karte die Geschwister. Öffne Gruppen durch Doppelklick oder Doppeltipp. Der Zurückpfeil in der Tabzeile führt zur vorigen Projektion. **Gesamtkarte** entfernt den Fokus. Interne Kanten siehst du nach dem Öffnen einer Gruppe.
- Knoten lassen sich im Kontextmenü fixieren, zentrieren oder als Ausgangspunkt für die Nachbarschaft nutzen. Mehrere ausgewählte Knoten wandern gemeinsam. **Werkzeuge** bietet eine kompakte Ansicht und sichert einen Teilgraphen als Tab. Speichere den Arbeitsbereich, um ihn nach einem Neustart weiterzuverwenden.
- Zur Auswahl stehen zwei hierarchische Richtungen, Kreis, Raster, Kräfte, Radial und Modulblöcke. Der Schalter mit zwei Spalten teilt Karte und Quelltext. Ziehe den Trenner zum Anpassen. Das Analysepanel lässt sich über **Werkzeuge** ablösen, an der Kopfzeile verschieben und wieder andocken.
- Die Architektur blendet isolierte Elemente standardmäßig aus, sofern Verbindungen existieren. Aktiviere sie unter „Filter“. Unabhängig davon bleiben sie im Projektbaum und in der Suche erreichbar.
- Durchgezogene Linien zeigen statisch aufgelöste Ziele. Gestrichelte Linien stehen für plausible Zuordnungen. Gepunktete Linien verweisen auf offene Ziele. Die Auswahl einer Kante zeigt den Beleg. Für gruppierte Kanten ist es der erste Beleg, alle Einzelfunde stehen unter „Beziehungen“.
- Pfeile gehen grundsätzlich vom verweisenden Element zum Ziel. Ein Datenbezug führt vom Verbraucher zur Quelle. Ein API-Handler ist vom Endpunkt aus verknüpft. Die Karte zeichnet keine aufgezeichnete Ausführungsreihenfolge.
- Mit Strg, Umschalt oder dem Auswahlwerkzeug kannst du mehrere Elemente markieren. Ziehe mit dem Auswahlwerkzeug auf freier Fläche einen Rahmen auf.
- Mit „+“ öffnest du eine weitere Analyse. Quellcode erhält eigene Tabs. Im Editor kannst du eine Zeile auswählen und über „Zur Karte“ zum zugehörigen Symbol zurückkehren.
- Ziehe die Panelgrenzen, um die Breiten und die Höhe des Analysepanels anzupassen. Auf schmalen Anzeigen öffnen die Seitenleisten über der Karte.

### Tastatur

| Kürzel | Aktion |
| --- | --- |
| Strg oder Cmd + K | Projektweite Suche |
| Strg oder Cmd + P | Befehlspalette |
| Strg oder Cmd + O | Import |
| Strg oder Cmd + S | Aktuellen Arbeitsbereich speichern |
| Strg oder Cmd + B | Projektleiste umschalten |
| Strg oder Cmd + J | Analysepanel umschalten |
| F | Vollbild innerhalb der Anwendung |
| ? | Bedienhinweise |
| Escape | Menü schließen, Vollbild verlassen oder zur Karte zurückkehren |
| Umschalt + Eingabe in der Suche | Fundstelle in Monaco öffnen |

Die Suche kombiniert Namen und Quelltexte inklusive Kommentaren mit Sprache, Elementtyp und Pfad. Wähle Enthält, Präfix oder Unscharf. Die unscharfe Suche akzeptiert Zeichen in derselben Reihenfolge mit Lücken. Reguläre Ausdrücke arbeiten zeilenweise und haben ein Zeitbudget von 4,5 Sekunden. Ergebnisse stehen in Seiten mit je 200 Einträgen bereit. Der erste Suchlauf kann Zeit für den lokalen Index benötigen. Das Speichersymbol merkt den Suchbegriff, der Verlauf enthält die zuletzt geöffneten Anfragen. Im Inspektor zeigt **Bezüge** die Definition, direkte Referenzen und Abhängigkeiten.

## Arbeitsbereiche und Vergleich

Über den Projektnamen oder die Befehlspalette erreichst du die lokalen Arbeitsbereiche. Speichern legt Quelltexte, Modell und ausgewählte Ansichtsoptionen in IndexedDB ab. Erneutes Speichern desselben Importstandes aktualisiert den Eintrag. Neue Importe erzeugen neue Stände. Speichere den aktuellen Stand vor einem Projektwechsel, falls du später darauf zurückgreifen möchtest.

Importiere für einen Vergleich die neuere Fassung als Hauptprojekt. Wähle unten „Vergleich“ und „Basisversion wählen“. Öffne dort die ältere Fassung. Grün markiert hinzugefügte, Rot entfernte und Gelb geänderte Dateien. Die Liste benennt auch Änderungen an Symbolen, Endpunkten, Strukturen und Zyklen. Ein Klick auf eine entfernte Datei öffnet deren frühere Fassung. Eine Vermutung über Verschiebung oder Umbenennung beruht auf einer übereinstimmenden normalisierten Implementierung.

### Projekte, Versionen und Wiederherstellung

1. Öffne **Werkzeuge → Projekte und Snapshots**. Ein Snapshot erhält Projektname und Zeitstempel. Benenne verschiedene Projekte eindeutig. Mit dem Schalter für automatische Snapshots speicherst du bei Aktualisierungen beide Stände lokal. Die Option ist standardmäßig aus.
2. **Neu analysieren** wendet das ausgewählte Profil an. Standard verwendet dateibezogene Parser und die lexikalische Auflösung. **Vertieft** lädt bei JS/TS zusätzlich den TypeScript-Compiler. An einer importierten, typisierten Klasseninstanz kann dieser weitere Methodenziele finden. Die Typbibliotheken des Betriebssystems und fremde Pakete werden nicht nachgeladen.
3. Über **Vergleichen** wählst du einen gespeicherten Stand als Basis für den Änderungsbericht. Bei einem normalen Importvergleich wechselt die Karte in die Vergleichsansicht. Der Knopf **Diff** öffnet den Bericht. Wähle eine Änderung, um Basis und aktuellen Code in Monaco zu sehen. Bei schmaler Fläche kann Monaco die Zeilen untereinander anordnen.
4. Über der Vergleichskarte kannst du zwischen Dateien, allen Änderungen und einzelnen Symboltypen wechseln. Verschiebungen und Signaturwechsel mit neuen IDs erscheinen auf der Karte als alter und neuer Knoten. Der Bericht erläutert die Zuordnung. Exporte in Markdown, JSON und PDF beziehen sich auf den gesamten Bericht. Für Quelltexte mit nichtlateinischen Zeichen sind Markdown und JSON verlustfrei. Das Berichts-PDF ersetzt nicht unterstützte Zeichen.
5. Über **Backup und Transfer** exportierst du einen Stand als JSON und öffnest ihn auf einem anderen Gerät. Er enthält Quelltexte, Regeln, Profil und die gewählten Ausschlüsse im Klartext. Code Atlas validiert Pfade und Größen und baut den Graphen erneut auf. Layouts, Schlüssel, Browserdaten, übrige Versionen und GitHub-Zugang werden nicht mitgegeben.
6. Bei direkt von GitHub geladenen Projekten kannst du unter **Dateien und Ausschlüsse bearbeiten** dieselbe öffentliche Referenz neu laden. Bei einem festen Commit bleibt diese unverändert. Lokale Git-Projekte werden anhand einer erneuten Ordnerauswahl oder eines neuen Git-Snapshots aktualisiert.

### Analysewerkzeuge

| Werkzeug | So verwendest du es |
| --- | --- |
| Relationship Explorer | Start und Ziel aus den gefilterten Listen wählen, Richtung, Tiefe, Typ, Sicherheit und ausgeschlossene Pfadpräfixe festlegen. Anklickbare Schritte enthalten den Quellort. Bis zu sechs Pfade werden in aufsteigender Länge angeboten. |
| Graphabfrage | Wähle Aufrufer, Store-Zugriffe, zyklische Dateien, Komplexität, APIs ohne erkannte Verbraucher oder eine Datenflussrichtung. Die Ergebnistabelle führt zu Karte und Definition. Pfadabfragen erfolgen im Relationship Explorer. |
| Kontrollfluss | Wähle eine JS-, TS-, JSX- oder TSX-Funktion. Klicke einen Block an, um den Code zu prüfen. Folge den beschrifteten Ausgängen oder öffne die Stelle in Monaco. |
| Architekturregeln | Wähle Regel, Pfadpräfixe und ggf. Grenzwert. Füge die Prüfung hinzu, kontrolliere die Vorschau und wähle **Regeln anwenden**. Markierte Knoten und zugehörige Dateien erhalten eine rote Akzentfarbe. Speichere den Stand, um die Regeln zu behalten. |
| Agent Handoff | Markiere Befunde und wähle Codex, Astra oder einen anderen Coding-Agenten. Die lokale Markdown-Datei enthält Prüfauftrag, Belege und Abnahmekriterien. Es wird keine Nachricht versendet. |

Für reproduzierbare Prüfungen kannst du den Inhalt von [atlas.rules.json](docs/atlas.rules.json) unter **Architekturregeln → JSON bearbeiten** einfügen. Details zu Grenzwerten, Richtung und Reichweite stehen in der [technischen Referenz](docs/INTELLIGENCE.md).

## Exporte

| Format | Inhalt |
| --- | --- |
| SVG | Vollständiger Ausschnitt der aktuellen Projektion mit editierbaren Vektoren, Text und manuell verschobenen Knoten |
| PNG | Gerasterte Karte mit maximal 4.096 Pixeln an der längeren Seite |
| PDF | Karte als eingebettete PNG-Grafik auf einer passend ausgerichteten A4-Seite |
| Mermaid | Editierbares Flussdiagramm der aktuellen Projektion |
| Markdown | Projektprofil, Diagramm, Module, Schnittstellen, Abhängigkeiten, Metriken und Prüfpunkte |
| JSON | Gesamtes Analysemodell einschließlich Symbole, Kanten, Befunde und Dateipositionen |
| GraphML | Gesamter Graph mit stabilen Verweisen auf die Knoten und Quellorte |
| CSV | Eine Zeile je modellierter Beziehung mit Typ, Sicherheit, Pfad, Zeile und Detail |

JSON, CSV und GraphML beziehen sich auf das aktuelle Gesamtprojekt. Die visuelle Vergleichskarte kann auch entfernte Elemente des Basisstandes enthalten. Exporte können sensible Namen, Dokumentationskommentare und Quelltextteile enthalten.

## Datenschutz und Offlinebetrieb

Die App überträgt beim lokalen Import keinen Projektcode. Der Service Worker hält die eigenen Anwendungsdateien einschließlich der nachgeladenen Parser und des Editors im Cache. Antworten von GitHub oder Modellservern gehören nicht zu diesem Cache. Die erste Einrichtung erfordert einen erreichbaren statischen Server und einen Browser, der Service Worker für die gewählte Adresse zulässt.

Arbeitsbereiche enthalten vollständige Quelltexte. Der automatisch befüllte Analyse-Cache kann auch ohne Speichern Namen, Pfade, Kommentare und Quelltextfragmente enthalten. „Arbeitsbereiche“ bietet getrennte Funktionen zum Löschen gespeicherter Stände und zum Leeren des Parser-Caches. Standortwechsel, private Browserfenster oder das Entfernen von Websitedaten können den Zugriff auf lokale Daten beenden. Halte die Originale separat vor.

Der optionale Assistent unterstützt eine OpenAI-kompatible Basis-URL. Beispiele sind `http://localhost:1234/v1` und `https://openrouter.ai/api/v1`. Wähle ein verfügbares Modell und gib bei Bedarf einen Schlüssel ein. Das Ziel muss Browserzugriffe per CORS erlauben. Die lokale Adresse bezeichnet immer das Gerät, auf dem Code Atlas geöffnet ist.

Prüfe „Übertragene Daten“ vor jeder Anfrage. Auch ohne den optionalen Quelltextblock können Pfade, Kantenbeschriftungen und Befunde sensible Details enthalten. Nur nach einmaliger ausdrücklicher Freigabe wird die Anfrage gesendet. Der optionale Ausschnitt ist auf 120 Zeilen und 8.000 Zeichen begrenzt. Zugangsschlüssel und Antworten werden von Code Atlas nicht dauerhaft abgelegt.

## Entwicklung und Überprüfung

[![CI](https://github.com/Mister-EGT/code-atlas/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Mister-EGT/code-atlas/actions/workflows/ci.yml) [![Release checks](https://github.com/Mister-EGT/code-atlas/actions/workflows/releases.yml/badge.svg?branch=main)](https://github.com/Mister-EGT/code-atlas/actions/workflows/releases.yml)

Empfohlen sind Node.js 24 sowie Python 3.11 oder neuer für die Browser- und Benchmarktests. Die Versionsauflösung ist in `package-lock.json` festgehalten.

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

Für die Browserprüfungen wird ein fertiger Build vorausgesetzt. Die Skripte starten selbst einen lokalen Server auf einem freien Port.

```sh
python3 -m pip install -r tests/requirements.txt
python3 -m playwright install chromium webkit
python3 tests/browser.py
python3 tests/webkit.py
python3 tests/upgrade.py
python3 tests/gestures.py
python3 tests/storage_probe.py
python3 tests/self_check.py
python3 tests/git_snapshot_test.py
python3 tests/benchmark.py
```

Für die Prüfung des ausgelieferten ZIPs inklusive Offline-Neustart in beiden Browsern führe `python3 tests/release_check.py ../Code-Atlas-v1.1.0.zip` aus. Bei einem abweichenden Ablageort gib den tatsächlichen Pfad zum Archiv an.

Unter Linux können zusätzliche Browserbibliotheken erforderlich sein. `CHROME_BIN` kann auf einen bereits installierten Chromium-Browser zeigen. Das Messskript schreibt `test-results/benchmark-1.1.json`. Für den identischen React-Quellstand und den Vergleichsbuild wird das unveränderte Paket 1.0.0 zusätzlich benötigt. Hinweise zur Reproduktion stehen in [BENCHMARKS.md](docs/BENCHMARKS.md).

Weiterführende Details stehen in [Architektur](docs/ARCHITEKTUR.md) und [Test- und Messbericht](docs/PRUEFBERICHT.md). Die gebündelten Lizenztexte befinden sich in `dist/THIRD-PARTY-NOTICES.txt` im Komplettpaket und im lokalen Build.
