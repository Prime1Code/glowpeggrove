# Regeln für dieses Projekt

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
