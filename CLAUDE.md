# Regeln für dieses Projekt

## Gemeinsame Begriffe

- Begriffe aus `GLOSSARY.md` verwenden, im Gespräch, im Spiel und im Code gleich. Eine Umbenennung gilt überall zugleich
  (Spiel, Code, Kommentare, README, Glossar); nichts unter altem Namen stehen lassen.

## Keine Behauptungen, kritische Stellen vorher prüfen und fixen

- **Keine Behauptungen.** Nur berichten, was nachweislich geprüft wurde, mit den konkreten Fällen. Was nicht geprüft
  wurde, ausdrücklich so benennen. Keine Verallgemeinerungen wie „alles getestet“ oder „funktioniert überall“.
- **Kritische Stellen vor jeder Änderung prüfen und fixen, nicht erst nach einem Schaden.** Vor dem Push den
  betroffenen Code gezielt auf Stellen durchgehen, an denen Daten verloren gehen oder Spieler blockiert werden
  können, zum Beispiel:
  - alles, was beim Start schreibt, überschreibt oder löscht,
  - Fallbacks, die bei unbekannten Daten „leer“ annehmen,
  - Migrationen,
  - `try/catch`, das Fehler verschluckt,
  - Code, der nur in eine Richtung oder für einen Fall gedacht ist.

  Gefundenes zuerst beheben, dann veröffentlichen.

## Spielstände sind heilig

Ein Spielstand des Spielers darf nie verloren gehen. Diese Regeln gelten für jede Änderung an `src/storage.ts`,
`src/replay.ts`, an allem, was in `localStorage` landet, und an jedem Code, der beim Start schreibt.

1. **Keine Änderung am Speicherformat ohne ausdrückliche Zustimmung des Nutzers.** Vorher erklären, was sich
   ändert, warum, und welches Risiko besteht. Umbenennungen im Code dürfen das gespeicherte Format nicht
   nebenbei mitändern.
2. **Höchstens eine Formatänderung pro Veröffentlichung**, nie mehrere kurz hintereinander.
3. **Nichts löschen oder überschreiben, was der laufende Build nicht lesen kann.** Unlesbare oder neuere
   Spielstände bleiben byte-genau erhalten (siehe `unread` in `storage.ts`). Dieser Schutz darf nie entfernt werden.
4. **Vor jedem Schreiben mit neuem Build eine Sicherung** (`glowpeg.backups`). Dieser Schutz darf nie entfernt werden.
5. **Pflichttest vor jedem Push, der Gespeichertes berührt: die Migrationskette Schritt für Schritt**, mit echten
   alten Daten (`scratchpad/old/*.json` oder frisch erzeugt). Ein Spielstand aus der ältesten Version (v1) wird
   nacheinander in jedem veröffentlichten Build mit neuer Speicherversion geöffnet (v1 → v2 → v3 → v4 → …), so wie
   ihn ein Spieler erlebt. Nach jedem Schritt prüfen: Spielstand vollständig (Hero Trail, Sterne, Wildwood,
   Daily, Erfolge, Statistik), aktives Profil, Replays. Zusätzlich jede Zwischenversion als Startpunkt. Nur alte
   Daten direkt in den neuesten Build zu laden, reicht nicht.
6. **Nur behaupten, was getestet wurde.** Beim Bericht genau sagen, welche Fälle geprüft wurden und welche nicht.
   Nie „in allen Versionen geprüft“ schreiben, wenn nicht die ganze Kette getestet wurde.
7. Testdaten immer als „Testprofil / Testdaten“ kennzeichnen, nie als Daten des Nutzers ausgeben.

## Online-Spiele

- **Online spielen nur Spieler mit derselben Build-Version zusammen.** Ein Raum lehnt einen Mitspieler mit anderer
  Version ab (`src/onlinescreens.ts`, Vergleich von `VERSION`, Hinweis „Both should reload the game“). Änderungen an
  Online-Nachrichten brauchen daher keine Rücksicht auf ältere Builds; nicht als Risiko anführen.

## Veröffentlichen

- **Jeder Push oder Merge auf `master` ist eine neue Version**, ohne dass der Nutzer es dazusagen muss:
  1. `BUILD` in `src/version.ts` um eins erhöhen,
  2. in der README Einträge „since build N“ für die Änderungen dieser Version,
  3. Commit „Build N: …“ (kurz, was die Version bringt),
  4. auf den Arbeitsbranch und auf `master` pushen (GitHub).
- Per Hand macht das `build-web.sh` / `.bat` (Browser) bzw. `build-desktop.sh` / `.bat` (Desktop-App), siehe
  `tools/new-build.mjs`.

## Vorschauen

- Vorschauen (Testseiten, Spiel-Builds, Editoren) als **privates Artefakt auf claude.ai** veröffentlichen, das ist
  ausdrücklich erlaubt und der gewünschte Weg, sie „hier im Fenster“ zu zeigen.
- Nicht auf GitHub Pages oder andere Dienste hochladen.
