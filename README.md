# <img src="public/atlas.svg" width="32" align="left" alt=""> Code Atlas

**Interaktive Architekturkarten für Softwareprojekte** · v1.0.0

[Komplettpaket herunterladen](https://github.com/Mister-EGT/code-atlas/releases/download/v1.0.0/Code-Atlas-v1.0.0.zip) · [Release ansehen](https://github.com/Mister-EGT/code-atlas/releases/tag/v1.0.0) · [Architektur](docs/ARCHITEKTUR.md) · [Entwicklung](#entwicklung-und-überprüfung) · [Mitwirken](CONTRIBUTING.md)


Code Atlas liest ein Projekt im Browser und baut aus dem Quellcode eine interaktive Architekturkarte auf. Über einen Knoten gelangst du zum Symbol, seinen Verwendungen und der Fundstelle im schreibgeschützten Monaco Editor. Für Import, statische Analyse, Suche, Diagramme und Export ist kein KI-Dienst erforderlich.

## In zwei Minuten starten

Lade **[Code-Atlas-v1.0.0.zip](https://github.com/Mister-EGT/code-atlas/releases/download/v1.0.0/Code-Atlas-v1.0.0.zip)** herunter und entpacke das gesamte Archiv. Es enthält den fertigen Build in `dist`, die Startprogramme und den Quellcode. Zum Starten genügt Python ab Version 3.9.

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

Die Schutzgrenzen sind 16 MiB je Quelldatei, 96 MiB unterstützter Text je Import und 15.000 Dateien. Für ZIPs gelten vor dem Entpacken 256 MiB Archivgröße und zusätzlich 192 MiB deklarierter entpackter unterstützter Inhalt vor der abschließenden Regelauswahl. Große Archive mit generierten Inhalten deshalb vorab verkleinern. Die Grenzen sind keine Zusage, dass jedes Endgerät diese Mengen verarbeiten kann.

**Eine Datei aktualisieren.** Öffne per Rechtsklick oder langem Drücken das Menü einer Datei. „Datei im Projekt aktualisieren“ ersetzt den Inhalt unter dem bestehenden Projektpfad in einer neuen lokalen Analyse. Der vorige Stand erscheint als Vergleichsbasis. Die Originaldatei auf dem Gerät bleibt unverändert. Für mehrere Änderungen importiere den Ordner erneut. Unveränderte Einheiten werden bei vorhandenem Cache wiederverwendet.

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
- Im automatischen Modus wechselt die Detailebene abhängig vom Zoom relativ zur eingepassten Karte. Über „Dateien“, „Module“ oder „Symbole“ lässt sie sich festsetzen. Der Menüeintrag „Automatischer Zoom“ aktiviert den Wechsel erneut.
- Große Einzeldateien werden auf Symbolebene nach Quellposition zusammengefasst. Öffne einen Abschnitt per Doppelklick oder Doppeltipp. „Abschnitte“ führt zurück.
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

Die Suche berücksichtigt Quelltext einschließlich Kommentaren, Pfade und erkannte Elemente. RegExp, Sprache, Typ und Pfad sind kombinierbar. Der Worker liefert bis zu 1.000 Treffer. Bei ungewöhnlich langen Ausdrücken wird er nach 4,5 Sekunden beendet. Die Quelltextsuche arbeitet zeilenweise.

## Arbeitsbereiche und Vergleich

Über den Projektnamen oder die Befehlspalette erreichst du die lokalen Arbeitsbereiche. Speichern legt Quelltexte, Modell und ausgewählte Ansichtsoptionen in IndexedDB ab. Erneutes Speichern desselben Importstandes aktualisiert den Eintrag. Neue Importe erzeugen neue Stände. Speichere den aktuellen Stand vor einem Projektwechsel, falls du später darauf zurückgreifen möchtest.

Importiere für einen Vergleich die neuere Fassung als Hauptprojekt. Wähle unten „Vergleich“ und „Basisversion wählen“. Öffne dort die ältere Fassung. Grün markiert hinzugefügte, Rot entfernte und Gelb geänderte Dateien. Die Liste benennt auch Änderungen an Symbolen, Endpunkten, Strukturen und Zyklen. Ein Klick auf eine entfernte Datei öffnet deren frühere Fassung. Eine Vermutung über Verschiebung oder Umbenennung beruht auf einer übereinstimmenden normalisierten Implementierung.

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
python3 tests/self_check.py
python3 tests/git_snapshot_test.py
python3 tests/benchmark.py
```

Unter Linux können zusätzliche Browserbibliotheken erforderlich sein. `CHROME_BIN` kann auf einen bereits installierten Chromium-Browser zeigen. Die Benchmark schreibt maschinenlesbare Messwerte nach `test-results/benchmark.json`.

Weiterführende Details stehen in [Architektur](docs/ARCHITEKTUR.md) und [Test- und Messbericht](docs/PRUEFBERICHT.md). Die gebündelten Lizenztexte befinden sich in `dist/THIRD-PARTY-NOTICES.txt` im Komplettpaket und im lokalen Build.

