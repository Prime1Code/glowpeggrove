// Installable app (PWA): service worker registration and the "Install App" prompt.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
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

/** True when the menu should offer an "Install App" button. */
export function canInstall() {
  if (isStandalone() || !('serviceWorker' in navigator) || !window.isSecureContext) return false;
  if (!document.querySelector('link[rel="manifest"]')) return false; // e.g. an embedded preview copy
  return !!deferred || isIOS();
}

/** Shows the browser's install dialog; returns false when there is none (iOS: show instructions). */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  await e.userChoice.catch(() => null);
  notify();
  return true;
}

export function onInstallChange(f: () => void) {
  listeners.add(f);
}

export function initPWA() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => { if (isStandalone()) reg.active?.postMessage('cache-music'); })
        .catch(() => { /* not available here (e.g. embedded preview) */ });
    });
  }
}
