# Glowpeg Grove als Desktop-App (Electron-Prototyp)

Ein Fenster mit eigenem Chromium, das den fertigen Web-Build (`dist/`) zeigt. Das Spiel selbst bleibt dasselbe wie im
Browser; dieser Ordner ist nur die Hülle darum, als erster Schritt Richtung Steam.

```bash
cd electron            # braucht Node 26 (.nvmrc im Projektordner)
npm install
npm start              # baut das Spiel (installiert beim ersten Mal auch dessen Pakete) und startet es im Vollbild
npm run start:windowed # dasselbe im Fenster
npm run pack           # fertige Programme in electron/out/: Windows, Linux (Ordner und .tar.gz), auf einem Mac auch macOS
```

macOS baut nur ein Mac (die App muss mit `codesign` signiert werden). Ohne Mac baut GitHub alle drei: Actions →
„Desktop-App bauen“ läuft bei jedem neuen Build auf master (und per Hand mit „Run workflow“), startet jedes Programm
einmal zur Probe und bietet es unter „Artifacts“ zum Herunterladen an.

Version und Details: die App hat die Version des Spiels, BUILD aus `src/version.ts` als `<BUILD>.0.0`
(`tools/desktop-version.cjs`). `build-web` und `build-desktop` erhöhen beide zusammen; `npm run pack` gleicht
`package.json` an, falls sie abweicht. Hersteller und Copyright: MaxIt Studios (Details der `.exe`, Info.plist unter
macOS).

Ein neuer Build mit neuer Version (Version +1, Commit, Push auf master): `build-desktop.sh` bzw. `build-desktop.bat` im
Projektordner.

Vollbild oder Fenster: im Spiel unter Settings → Fullscreen oder mit F11. Die App merkt sich die Wahl in
`window.json` im Speicherordner (nicht in den Spielständen); ohne die Datei startet sie im Vollbild.
`--windowed` / `--fullscreen` beim Start gehen der gemerkten Wahl vor, ohne sie zu ändern. Beenden: das
×-Symbol unten im Hauptmenü (nur in der App).

## Wie es aufgebaut ist

| Datei | Aufgabe |
|---|---|
| `main.js` | Fenster, Vollbild, liefert `dist/` über die feste Adresse `app://glowpeg/` aus, nur eine laufende App, Links nach draußen im Browser |
| `icons/` | App-Symbol: `icon.png` (Fenster, Taskleiste, Linux), `icon.ico` (die `.exe` unter Windows) und `icon.icns` (macOS), alle aus `public/icons/icon-512.png` |
| `pack.mjs` | `npm run pack`: packt die Hülle und den Web-Build in `resources/app.asar`, setzt Version, Hersteller und die Fuses (siehe unten), Linux-Start-Skript und `.tar.gz`, auf dem Mac Signatur und `.zip` |
| `preload.js` | Gibt dem Spiel `window.glowpegDesktop` mit: Adresse der Web-Version für geteilte Links, `quit()`, `toggleFullscreen()` |
| `../src/desktop.ts` | Im Spiel: `desktop()` (die Schnittstelle oben, nur in der App), `pageUrl()` für Einladungen und Replay-Links |

## Spielstände

- Gespeichert wird wie im Browser in `localStorage`, am selben Format ändert sich nichts.
- Der Speicherort hängt an zwei Werten in `main.js`, die **nie geändert werden dürfen**, sonst sieht eine neue
  Version die alten Spielstände nicht mehr: der Ordner `USER_DATA_DIR` (`GlowpegGrove` unter `%APPDATA%` bzw.
  `~/.config`) und die Adresse `app://glowpeg`.
- `npm start` und die gepackte App nutzen denselben Ordner, also dieselben Spielstände.
- Spielstände aus dem Browser kommen nicht von allein mit: im Browser unter Save / Load exportieren, in der App
  „Import save file…“.
- Nur eine App läuft zugleich (ein zweiter Start holt das offene Fenster nach vorn), damit sich zwei Fenster nicht
  denselben Speicher teilen. Beim Beenden wird `localStorage` vorher auf die Platte geschrieben.
- Wie im Browser bleibt ein laufendes Level nur mit „Save“ im Pausenmenü erhalten, nicht beim Schließen des Fensters.

## Dateien in der fertigen App

- Der Web-Build liegt nicht offen im Programmordner, sondern mit der Hülle in der einen Datei
  `resources/app.asar` (Ordner `game/` darin). Das versteckt die Dateien, verschlüsselt sie aber nicht: mit
  `@electron/asar` lässt sich das Archiv auspacken. Die Web-Version liefert dieselben Dateien ohnehin aus.
- Fuses (Schalter in der Programmdatei, gesetzt von `pack.mjs`): die App lädt nur aus `app.asar`;
  `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS` und `--inspect` sind abgeschaltet.
- Kein Schutz gegen Veränderung: die Prüfsumme des Archivs beim Start ist aus (Electron prüft sie unter Linux
  nicht, unter Windows war sie ungetestet). Ein verändertes `app.asar` wird geladen. Alternativen offen.
- Wird die `.exe` später signiert, dann nach `npm run pack` (die Fuses ändern die Datei).

## Online

- MQTT-Broker (Duel, Co-op): nimmt Verbindungen von `app://glowpeg` an (WebSocket-Handshake mit curl geprüft).
- Replay-Server: `app://glowpeg` steht in `server/replays` in `ALLOW_ORIGINS` (Vorgabe in `server.mjs` und
  `docker-compose.yml`). Der laufende Server übernimmt das erst, wenn dort `ALLOW_ORIGINS` ebenso geändert und der
  Container neu gestartet ist (`docker compose up -d`); bis dahin gehen Kurzlinks in der App nicht. Lange
  Replay-Links brauchen den Server nicht (in der App nicht ausprobiert).
- Geteilte Links (Einladung, Replay) zeigen auf die Web-Version `https://prime1code.github.io/glowpeggrove/`, weil
  `app://glowpeg` nur auf dem eigenen Rechner geht. Solche Links öffnen sich im Browser, nicht in der App.

## Noch nicht drin

Steamworks (Erfolge, Overlay, Cloud), Controller-Steuerung, Code-Signatur für Windows, Notarisierung für macOS (braucht
ein Apple-Entwicklerkonto; bis dahin warnt macOS beim ersten Start einer heruntergeladenen App), Startmenü-Eintrag
unter Linux (`.desktop`-Datei).

Ungeprüft: die Windows-App wurde nie gestartet (nur gebaut und ihre Details gelesen).

## Linux: Start-Skript und Sandbox

Gestartet wird das Skript `Glowpeg Grove`; das Programm selbst heißt `glowpeg-grove-bin`. Chromiums Sandbox braucht
unprivilegierte User-Namespaces oder ein `chrome-sandbox`, das root gehört und das Setuid-Bit hat. Ubuntu ab 24.04 (per
AppArmor) und die Steam Linux Runtime erlauben keins von beiden; dort bricht Electron sofort ab ("The SUID sandbox
helper binary was found, but is not configured correctly"), noch bevor `main.js` läuft. Das Skript prüft das vorher
und startet nur dann (und als root) mit `--no-sandbox`. Die Seiten der App kommen alle aus `app.asar`; fremde Links
öffnen im Browser.
