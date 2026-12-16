// Keeps the screen on while the game is open and visible (Screen Wake Lock API): without it a phone dims and then
// darkens the screen after the time set in its system settings, even mid-level. The browser lets go of the lock
// whenever the page is hidden (another app, screen off), so it is asked for again when the page comes back, and on the
// next tap where a browser only grants it after one. Where the API is missing (older browsers) nothing changes.

type Sentinel = { released: boolean; addEventListener(t: 'release', f: () => void): void };
type WakeLockApi = { request(type: 'screen'): Promise<Sentinel> };

export function keepScreenOn() {
  const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
  if (!api) return;
  let lock: Sentinel | null = null, asking = false;
  const ask = async () => {
    if (asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    asking = true;
    try {
      lock = await api.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } catch {
      // refused (battery saver, not visible, no user gesture yet): asked again on the next tap or when visible
      lock = null;
    } finally {
      asking = false;
    }
  };
  document.addEventListener('visibilitychange', () => void ask());
  addEventListener('pointerdown', () => void ask(), true);
  addEventListener('keydown', () => void ask(), true);
  void ask();
}
