// Glowpeg Grove als Desktop-App (Prototyp): ein Electron-Fenster, das den fertigen Web-Build (dist/) zeigt.
// Das Spiel selbst bleibt unverändert; diese Datei ist nur die Hülle darum.
//
// Spielstände: das Spiel speichert wie im Browser in localStorage. Electron legt localStorage getrennt nach
// Ordner (userData) und Adresse (Origin) ab. Beides muss deshalb für immer gleich bleiben, sonst sieht eine
// neue Version der App die alten Spielstände nicht mehr:
//   - USER_DATA_DIR: der Ordnername unter %APPDATA% / ~/.config,
//   - ORIGIN: app://glowpeg (Schema und Host).
const { app, BrowserWindow, ipcMain, Menu, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const SCHEME = 'app';
const HOST = 'glowpeg';
const ORIGIN = `${SCHEME}://${HOST}`;
const USER_DATA_DIR = 'GlowpegGrove';

// Vor 'ready' und vor allem anderen: der Ordner der Spielstände hängt nicht am Paketnamen, sondern ist fest.
app.setName('Glowpeg Grove');
app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_DIR));

// Nur eine laufende App: zwei Fenster teilen sich sonst denselben localStorage-Speicher, und das zweite bekäme
// ihn gesperrt (es sähe dann leere Spielstände). Ein zweiter Start holt stattdessen das offene Fenster nach vorn.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

/** Wo der Web-Build liegt: in der fertigen App im Archiv resources/app.asar unter game/ (pack.mjs), beim
 * Entwickeln im dist/ des Projekts. Electrons fs liest Dateien im Archiv wie gewöhnliche. */
function gameDir() {
  return app.isPackaged ? path.join(app.getAppPath(), 'game') : path.resolve(__dirname, '..', 'dist');
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};

/** Liefert eine Datei aus dem Web-Build; mit Range-Anfragen, weil <audio> die Musik in Stücken lädt. */
function serve(request) {
  const url = new URL(request.url);
  if (url.host !== HOST) return new Response('not found', { status: 404 });
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  // Der Service Worker ist für die Browser-Version (offline, Updates). In der App kommt beides von Steam.
  if (rel === '/sw.js') return new Response('not in the desktop app', { status: 404 });
  const root = gameDir();
  const file = path.resolve(root, '.' + rel);
  if (file !== root && !file.startsWith(root + path.sep)) return new Response('forbidden', { status: 403 });
  let stat;
  try { stat = fs.statSync(file); } catch { return new Response('not found', { status: 404 }); }
  if (!stat.isFile()) return new Response('not found', { status: 404 });

  const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start >= stat.size || start > end) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${stat.size}` } });
    }
    return new Response(streamOf(file, start, end), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  return new Response(streamOf(file, 0, stat.size - 1), { status: 200, headers: { ...headers, 'Content-Length': String(stat.size) } });
}

function streamOf(file, start, end) {
  if (end < start) return new Uint8Array(0); // leere Datei
  const { Readable } = require('node:stream');
  return Readable.toWeb(fs.createReadStream(file, { start, end }));
}

/** Nur Seiten aus dem Spiel bleiben im Fenster; Links nach draußen (Credits, Web-Version) öffnet der Browser. */
function keepLinksOutside(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN + '/')) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });
}

// Vollbild oder Fenster: die Wahl gilt auch beim nächsten Start. Eigene kleine Datei neben den Spielständen, nicht
// in localStorage: sie gehört der App, nicht dem Spiel. Fehlt sie oder ist sie unlesbar, startet die App im Vollbild.
const windowFile = () => path.join(app.getPath('userData'), 'window.json');
function readWindowPrefs() {
  try {
    const p = JSON.parse(fs.readFileSync(windowFile(), 'utf8'));
    return { fullscreen: p?.fullscreen !== false };
  } catch {
    return { fullscreen: true };
  }
}
function saveWindowPrefs(prefs) {
  try {
    const tmp = windowFile() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(prefs));
    fs.renameSync(tmp, windowFile());
  } catch (err) {
    console.error('window.json could not be written', err);
  }
}
function setFullScreen(win, on) {
  win.setFullScreen(on);
  saveWindowPrefs({ fullscreen: on });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    backgroundColor: '#000000',
    // Fenster- und Taskleisten-Symbol (Windows, Linux); das Symbol der .exe setzt npm run pack aus icons/icon.ico
    icon: path.join(__dirname, 'icons', 'icon.png'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  keepLinksOutside(win);
  win.once('ready-to-show', () => {
    // --windowed / --fullscreen beim Start gehen der gemerkten Wahl vor (und ändern sie nicht)
    const full = process.argv.includes('--windowed') ? false : process.argv.includes('--fullscreen') ? true : readWindowPrefs().fullscreen;
    if (full) win.setFullScreen(true);
    win.show();
  });
  // F11 schaltet Vollbild um, wie im Browser; im Spiel auch Settings → Fullscreen.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      setFullScreen(win, !win.isFullScreen());
      e.preventDefault();
    }
  });
  void win.loadURL(`${ORIGIN}/index.html`);
  return win;
}

function start() {
  protocol.registerSchemesAsPrivileged([{
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  }]);

  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // localStorage wird verzögert auf die Platte geschrieben: vor dem Beenden alles sicher ablegen.
  let flushed = false;
  app.on('before-quit', (e) => {
    if (flushed) return;
    e.preventDefault();
    flushed = true;
    try { session.defaultSession.flushStorageData(); } catch (err) { console.error('flushStorageData failed', err); }
    setTimeout(() => app.quit(), 0);
  });

  app.on('window-all-closed', () => app.quit());

  // Aus dem Spiel (preload.js): nur von der eigenen Seite angenommen.
  const fromGame = (e) => (e.senderFrame?.url ?? '').startsWith(ORIGIN + '/');
  ipcMain.on('glowpeg:quit', (e) => { if (fromGame(e)) app.quit(); });
  ipcMain.on('glowpeg:toggle-fullscreen', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (fromGame(e) && win) setFullScreen(win, !win.isFullScreen());
  });

  app.whenReady().then(() => {
    // Windows/Linux: keine Menüleiste. macOS braucht ein Menü, sonst gehen Cmd+Q, Cmd+H und Kopieren/Einfügen
    // (Namensfeld, Online-Eingaben) nicht; die Leiste oben gehört dort zum System.
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
    protocol.handle(SCHEME, serve);
    if (!fs.existsSync(path.join(gameDir(), 'index.html'))) {
      console.error(`Kein Web-Build in ${gameDir()}: zuerst im Projektordner "npm run build" ausführen.`);
    }
    createWindow();
  });
}
