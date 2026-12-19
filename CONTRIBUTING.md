# An Code Atlas mitarbeiten

Verwende Node.js 24 und Python 3.11 oder neuer für die Entwicklung. Installiere den festgeschriebenen Abhängigkeitsstand mit `npm ci`. Über `npm run dev` startet die lokale Entwicklungsumgebung.

## Eine fehlerhafte Zuordnung melden

Reduziere den Fall auf ein kleines, frei teilbares Beispiel. Nenne Version, Browser, Ansicht und die genaue Fundstelle. Beschreibe bei Graphen die erwartete Quelle, das Ziel, den Beziehungstyp und die Sicherheit. Entferne persönliche Pfade, interne Endpunkte, Zugangsdaten und private Quellen aus Beispielen und Exporten.

## Änderungen prüfen

1. Lege für die Änderung einen eigenen Branch von `main` an. Ergänze bei Fehlern einen Regressionstest, der mit dem bisherigen Stand fehlschlägt.
2. Prüfe mit `npm test`, `npm run test:git` und `npm run build` die Tests, den Snapshot-Import und den Produktionsbuild.
3. Bei Änderungen an Navigation, Import oder Offlinebetrieb führe die [Browsertests](README.md#entwicklung-und-überprüfung) aus. Prüfe auch die Bedienung auf einem schmalen Bildschirm.
4. Nenne im Pull Request die beobachtete Änderung, die durchgeführten Tests und verbleibende Grenzen. Halte Dokumentation und Lockfile aktuell.

Importierte Projekte sind Eingabedaten. Parser dürfen ihren Quellcode nicht ausführen. Für unbekannte Bindungen muss die Zuordnung offenbleiben. Der Ordner `dist` entsteht beim Build und gehört in das Release-Paket.

## Automatische Prüfungen

[CI](https://github.com/Mister-EGT/code-atlas/actions/workflows/ci.yml) installiert den Stand des Lockfiles, testet die Analyse und den Git-Import und erzeugt den Produktionsbuild. Der Workflow läuft für Pull Requests und Änderungen an `main`.

[Release checks](https://github.com/Mister-EGT/code-atlas/actions/workflows/releases.yml) lädt die veröffentlichten Komplettpakete herunter, gleicht ihre SHA-256-Werte mit den Versionshinweisen und den separaten Prüfsummendateien ab und startet die enthaltenen Chromium-Tests. Der Workflow läuft nach Änderungen seiner Konfiguration oder der Release-Texte und lässt sich manuell erneut starten. Für weitere Versionen die Versionsliste im Workflow und die zugehörigen Dateien in `.github/releases/` ergänzen. Beide Workflows haben ausschließlich Lesezugriff auf den Repository-Inhalt.
