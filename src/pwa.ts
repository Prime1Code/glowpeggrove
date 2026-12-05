// Installable app (PWA): service worker registration, updates, and when to show our own install hint.
// Chromium browsers (Chrome, Edge, Samsung Internet, Opera) show their own standard install bar; the game
// leaves it alone and only shows its own hint where there is no such bar (iPhone/iPad, Firefox, in-app browsers).

/** The browser announced its own install UI (beforeinstallprompt), so ours is not needed. */
let nativeInstall = false;
/** Chromium fires beforeinstallprompt a moment after load: wait for it before offering our hint there. */
let waitedForNative = !('onbeforeinstallprompt' in window);
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches
    || matchMedia('(display-mode: fullscreen)').matches
    || (navigator as any).standalone === true;
}

/** iPhone/iPad Safari has no install prompt; the game is added via Share → Add to Home Screen. */
export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Opened inside another app's built-in browser (WhatsApp, Instagram, Facebook, ...): it cannot install apps. */
export function isInAppBrowser() {
  const ua = navigator.userAgent;
  return /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat|TikTok|musical_ly|; wv\)/i.test(ua);
}

/** Already installed (Chrome on Android can tell, via related_applications in the manifest). */
let installed = false;

/**
 * Which install hint of our own the start screen shows:
 * 'ios' – Share → Add to Home Screen; 'inapp' – first open the page in a real browser;
 * 'menu' – via the browser menu (phones whose browser shows no install bar of its own);
 * null – none (the browser shows its own install bar, the game runs as the app, is installed, or this is
 * an embedded preview copy that cannot be installed).
 */
export type InstallMode = 'ios' | 'inapp' | 'menu' | null;
export function installMode(): InstallMode {
  if (isStandalone() || installed || nativeInstall || !window.isSecureContext) return null;
  if (!document.querySelector('link[rel="manifest"]')) return null; // e.g. an embedded preview copy
  if (isInAppBrowser()) return 'inapp';
  if (isIOS()) return 'ios';
  if (matchMedia('(pointer: coarse)').matches && waitedForNative) return 'menu';
  return null; // desktop browsers: they show their own install icon, or have none (don't nag)
}

export function onInstallChange(f: () => void) {
  listeners.add(f);
}

let updateReady = false;
let canReloadNow: () => boolean = () => true;

/**
 * A new version was deployed and its service worker has taken over: reload into it as soon as no stage is
 * running (otherwise the open app would keep playing the old code and sounds until it is fully restarted).
 */
export function reloadIfUpdated() {
  if (updateReady && canReloadNow()) location.reload();
}

/** `canReload` tells whether reloading now is harmless (no stage in progress). */
export function initPWA(canReload: () => boolean = () => true) {
  canReloadNow = canReload;
  // no preventDefault(): the browser shows its standard install bar / address-bar icon as usual
  window.addEventListener('beforeinstallprompt', () => {
    nativeInstall = true;
    notify();
  });
  if (!waitedForNative) setTimeout(() => { waitedForNative = true; notify(); }, 3000);
  window.addEventListener('appinstalled', () => {
    installed = true;
    notify();
  });
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav.getInstalledRelatedApps?.().then((apps) => { if (apps.length) { installed = true; notify(); } }).catch(() => {});
  if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    // a page that already had a worker gets a new one only through an update (the first install claims it too)
    const hadWorker = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadWorker) return;
      updateReady = true;
      reloadIfUpdated();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          if (isStandalone()) reg.active?.postMessage('cache-music');
          // an installed app is often only sent to the background, never restarted: look for a new version
          // whenever it comes back to the front, and once an hour while it stays open
          const check = () => { reg.update().catch(() => {}); };
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
          setInterval(check, 60 * 60 * 1000);
        })
        .catch(() => { /* not available here (e.g. embedded preview) */ });
    });
  }
}
