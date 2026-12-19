# Benchmarkvergleich von Code Atlas 1.0.0 und 1.1.0

## Ergebnis

Bei 2.000 TypeScript-Dateien dauerte die erstmalige Analyse im Median 1.173 statt 2.369 ms. Die Aktualisierung mit einer geänderten Datei dauerte 799 statt 724 ms. Beim realen React-Projekt, der großen HTML-Datei und beim gemessenen Prozessspeicher liegt die neue Version über den Werten des Vorgängers. Die Messreihe lässt keine pauschale Beschleunigung ableiten.

Alle Zeiten stehen in Millisekunden. Jede Zahl ist der Median der betreffenden Einzelmessgröße aus drei Durchläufen je Version. Rohwerte und weitere Felder liegen in [evidence/benchmarks](evidence/benchmarks) und [benchmark.json](benchmark.json).

| Datensatz | Analyse 1.0 | Analyse 1.1 | Darstellung 1.0 | Darstellung 1.1 | SVG-Knoten 1.0 | SVG-Knoten 1.1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 TypeScript-Dateien | 188 | 157 | 33 | 32 | 20 | 20 |
| 400 TypeScript-Dateien | 795 | 357 | 36 | 39 | 20 | 20 |
| 2.000 TypeScript-Dateien | 2369 | 1173 | 88 | 49 | 90 | 10 |
| Davon eine geändert | 724 | 799 | 77 | 54 | 90 | 10 |
| HTML-Einzeldatei | 423 | 510 | 42 | 49 | 18 | 18 |
| Dichtes Netz | 345 | 318 | 235 | 58 | 64 | 12 |
| Next.js-Monorepo | 757 | 496 | 36 | 74 | 31 | 31 |
| React-Anwendung | 567 | 713 | 56 | 130 | 26 | 26 |

Die Zahl der SVG-Knoten beschreibt die oberste geladene Projektion. Bei 2.000 Dateien hatte das Ausgangsprojekt 100 Verzeichnisse mit je 20 Dateien. Version 1.0 erreichte ihr Limit von 90 Knoten. Version 1.1 zeigt zehn aufklappbare Gruppen. Beim dichten Netz fasst sie 64 Dateien zu zwölf Gruppen zusammen. Solche Renderzeiten hängen wesentlich von der gewählten Projektion ab. Die Prüfung aller Mitglieder erfolgt getrennt in den Regressionstests. Ein schnellerer Kartenaufbau lässt keine Aussage über den Aufwand bei identischer Einzelknotenzahl zu.

## Speicher und Umfang des Modells

RSS und JavaScript-Heap sind in MiB angegeben.

| Datensatz | RSS 1.0 | RSS 1.1 | Heap 1.0 | Heap 1.1 | Kanten 1.0 | Kanten 1.1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 TypeScript-Dateien | 511 | 543 | 9 | 7,8 | 180 | 200 |
| 400 TypeScript-Dateien | 555 | 605 | 10,9 | 13,5 | 3600 | 4000 |
| 2.000 TypeScript-Dateien | 641 | 699 | 15,9 | 32,4 | 18000 | 20000 |
| Davon eine geändert | 658 | 779 | 37,5 | 56,7 | 18000 | 20000 |
| HTML-Einzeldatei | 678 | 828 | 45,3 | 79,8 | 8004 | 8005 |
| Dichtes Netz | 699 | 881 | 9,7 | 72,9 | 3706 | 5150 |
| Next.js-Monorepo | 684 | 884 | 29 | 84,4 | 3450 | 4680 |
| React-Anwendung | 693 | 915 | 37,4 | 29,6 | 10566 | 12434 |

Der Speicherbedarf bleibt eine wesentliche Einschränkung auf Tablets. In diesen Läufen erreichte die mittlere RSS-Spitze beim React-Fall in Version 1.1 915 MiB. Dieser Wert enthält weitere Browserprozesse sowie Speicher aus früheren Schritten desselben Laufs. Er ist keine Mindestanforderung für dieses Projekt. Die Anzahl modellierter Beziehungen stieg unter anderem durch eigene Lese-, Schreib- und Callback-Bezüge. Mehr Kanten allein sagen nichts über die Güte der Auflösung aus.

## Versuchsaufbau

- Linux x86-64, Chromium 141.0.7390.0, Playwright für Python 1.62.0, Headless-Modus, 1.440 mal 920 CSS-Pixel. Je Durchlauf ein neuer Browser und ein eigener lokaler HTTP-Server. Produktion aus `dist` und Standardprofil ohne optionalen TypeChecker. Die Erstanalyse des eingebauten Beispiels und die Service-Worker-Installation sind vor dem ersten Messpunkt abgeschlossen.
- Innerhalb eines Durchlaufs bleiben Browser, Cache und Sitzung für alle acht Datensätze erhalten. Die Reihenfolge entspricht den Tabellen. Die Werte hängen dadurch auch von Speicherbereinigung, wiederverwendeten Workern und zuvor geladenen Parsern ab. Es gab keine erzwungene Garbage Collection. Eine kleine Zahl von Messungen ist anfällig für Schwankungen der Systemlast.
- **Analyse** umfasst das Einlesen ab Auftrag, ZIP-Verarbeitung, Dateiprüfung, Parser, Cache, Verknüpfung und Qualitätsprüfung. Die Erstellung des Test-ZIPs und die Bedienung des Dateiauswahldialogs sind ausgenommen. **Darstellung** läuft ab Übernahme des Arbeitsstands bis zur Messmarke über zwei Animationsframes. Version 1.1 wartet zusätzlich auf den asynchronen Kartenlayout-Worker. Es handelt sich um anwendungsseitige Zeitmarken. Die tatsächliche Displaylatenz wurde nicht gemessen.
- **RSS** ist der höchste während des jeweiligen Imports ungefähr alle 25 ms erfasste Summenwert der Chromium-Prozesse laut psutil. Gemeinsame Speicherseiten können mehrfach gezählt sein. **Heap** ist eine einzelne CDP-Abfrage nach Darstellung im Hauptkontext. Sie erfasst insbesondere nicht vollständig den Worker-, Browser- und Grafikspeicher.
- Bei der Änderung erhalten beide Versionen 1.999 Parser-Cache-Treffer. Die ZIP-Dateien haben verschiedene Projektbezeichnungen. Die gezielte Wiederverwendung des Verknüpfungs-Workers greift bei diesem Namenswechsel nicht. Die Gleichheit der Ergebnisse des inkrementellen Verfahrens und eines vollständigen Neuaufbaus auf einem geänderten gleichnamigen Projekt ist Gegenstand eines eigenen Tests.

## Quellstände und Reproduktion

| Datensatz | Dateien | Zeilen | Beschaffenheit |
| --- | ---: | ---: | --- |
| Klein, mittel, groß | 20, 400, 2.000 | 120, 2.400, 12.000 | Verkettete TS-Module in Verzeichnissen zu je 20 Dateien |
| Änderung | 2.000 | 12.000 | Ein Rückgabewert am Anfang der Kette wurde verändert |
| HTML | 1 | 14.005 | 12.000 Absätze, 2.001 Funktionen, Inline-Event, Stylesheet |
| Dicht | 64 | 1.636 | Bis zu zwölf Importe und bedingte Aufrufe je Modul |
| Monorepo | 361 | 2.161 | Synthetische 30 Next.js-Anwendungen, je eine identisch benannte Route und zehn Clientseiten |
| React | 26 | 9.057 | Echter unveränderter Quellordner `src` von Code Atlas 1.0.0, einschließlich TSX, Worker und Styles |

Für die identischen Eingaben das ursprüngliche Paket 1.0.0 als Nachbarordner `Code-Atlas-v1.0.0` entpacken. Alternativ `ATLAS_BASE` auf den Pfad mit dessen `dist` und `src` setzen. Ohne diesen Quellstand lässt das Skript beim Lauf für 1.1 den React-Fall aus. Die Installation der Browser ist im [Benutzerhandbuch](../README.md) beschrieben.

```sh
export ATLAS_BASE="../Code-Atlas-v1.0.0"
for version in 1.0 1.1
do
  for run in 1 2 3
  do
    ATLAS_VERSION="$version" python3 tests/benchmark.py || exit 1
    cp "test-results/benchmark-$version.json" "test-results/v$version-run$run.json"
  done
done
```

`CHROME_BIN` kann auf die gleiche bereits installierte Chromium-Datei für beide Testreihen gesetzt werden. Der Vergleich benutzt das Skript aus Version 1.1 für beide Produktionsbuilds. In der JSON-Ausgabe stehen `analysis` und `render` für die Zeitwerte, `drawn` für die Projektion, `items` und `edges` für das vollständige Modell. Die eigenen Messdateien landen zur Trennung von den mitgelieferten Werten unter `test-results`.
