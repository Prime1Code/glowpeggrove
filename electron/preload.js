// Läuft vor dem Spiel im Fenster. Gibt dem Spiel nur eine Angabe mit: es läuft als Desktop-App, und geteilte
// Links (Einladungen, Replays) sollen auf die Web-Version zeigen, weil app://glowpeg nur auf diesem Rechner geht.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('glowpegDesktop', {
  webUrl: 'https://prime1code.github.io/glowpeggrove/',
});
