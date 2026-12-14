// Läuft das Spiel als Desktop-App (electron/)? Dann gibt die App die Adresse der Web-Version mit.

declare global {
  interface Window { glowpegDesktop?: DesktopApi }
}

/** Was die Desktop-App (electron/preload.js) dem Spiel mitgibt. */
export interface DesktopApi {
  /** Adresse der Web-Version, für geteilte Links */
  webUrl: string;
  /** beendet die App (die Spielstände sind dann schon gespeichert: das Spiel speichert bei jeder Änderung) */
  quit(): void;
  /** schaltet zwischen Vollbild und Fenster um; die App merkt sich die Wahl für den nächsten Start */
  toggleFullscreen(): void;
}

/** Gesetzt nur in der Desktop-App (electron/preload.js). Erst beim Aufruf gelesen: replay.ts läuft auch ohne
 * Browser (tools/migration-chain.mjs), dort gibt es kein window. */
export function desktop(): DesktopApi | undefined {
  return typeof window === 'undefined' ? undefined : window.glowpegDesktop;
}

/**
 * Die Adresse, auf die geteilte Links zeigen (Einladungen, Replay-Links). Im Browser die eigene Seite; in der
 * Desktop-App die Web-Version, weil deren eigene Adresse (app://glowpeg) nur auf diesem Rechner geht.
 */
export function pageUrl(): string {
  return desktop()?.webUrl ?? `${location.origin}${location.pathname}`;
}
