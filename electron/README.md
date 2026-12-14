# Glowpeg Grove als Desktop-App (Electron-Prototyp)

Ein Fenster mit eigenem Chromium, das den fertigen Web-Build (`dist/`) zeigt. Das Spiel selbst bleibt dasselbe wie im
Browser; dieser Ordner ist nur die Hülle darum, als erster Schritt Richtung Steam.

```bash
cd electron
npm install
npm start              # baut das Spiel (npm run build im Projekt) und startet es im Vollbild
npm run start:windowed # dasselbe im Fenster
npm run pack           # fertige Programmordner für Windows und Linux (x64) in electron/out/
```

F11 schaltet Vollbild um.

## Wie es aufgebaut ist

| Datei | Aufgabe |
|---|---|
| `main.js` | Fenster, Vollbild, liefert `dist/` über die feste Adresse `app://glowpeg/` aus, nur eine laufende App, Links nach draußen im Browser |
| `preload.js` | Gibt dem Spiel `window.glowpegDesktop` mit (Adresse der Web-Version für geteilte Links) |
| `../src/desktop.ts` | Im Spiel: `pageUrl()`, die Adresse für Einladungen und Replay-Links |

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

## Online

- MQTT-Broker (Duel, Co-op): nimmt Verbindungen von `app://glowpeg` an (WebSocket-Handshake mit curl geprüft).
- Replay-Server: lehnt `app://glowpeg` noch ab (Upload `403`, Download ohne CORS-Freigabe). Dafür muss auf dem
  Server `ALLOW_ORIGINS` um `app://glowpeg` ergänzt werden (`server/replays`). Bis dahin gehen Kurzlinks in der App
  nicht. Lange Replay-Links brauchen den Server nicht (in der App nicht ausprobiert).
- Geteilte Links (Einladung, Replay) zeigen auf die Web-Version `https://prime1code.github.io/glowpeggrove/`, weil
  `app://glowpeg` nur auf dem eigenen Rechner geht. Solche Links öffnen sich im Browser, nicht in der App.

## Noch nicht drin

Steamworks (Erfolge, Overlay, Cloud), Controller-Steuerung, App-Symbol, Code-Signatur für Windows, macOS-Build.
