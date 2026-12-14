// Läuft vor dem Spiel im Fenster. Gibt dem Spiel nur das Nötigste mit (window.glowpegDesktop, siehe src/desktop.ts):
// die Adresse der Web-Version für geteilte Links (app://glowpeg geht nur auf diesem Rechner), Beenden und
// Vollbild/Fenster.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('glowpegDesktop', {
  webUrl: 'https://prime1code.github.io/glowpeggrove/',
  quit: () => ipcRenderer.send('glowpeg:quit'),
  toggleFullscreen: () => ipcRenderer.send('glowpeg:toggle-fullscreen'),
});
