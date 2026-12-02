// Fine line icons (stroke = currentColor) for the menu and HUD buttons.
const svg = (body: string, vb = '0 0 24 24') =>
  `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.6"/>'),
  book: svg('<path d="M4 5.5C7 4.2 9.8 4.4 12 6c2.2-1.6 5-1.8 8-.5V19c-3-1.3-5.8-1.1-8 .5-2.2-1.6-5-1.8-8-.5z"/><path d="M12 6v13.5"/>'),
  scroll: svg('<path d="M7 4h10a2 2 0 0 1 2 2v1H9"/><path d="M9 7v11a2 2 0 0 1-4 0v-1h3"/><path d="M7 4a2 2 0 0 0-2 2v1h4"/><path d="M19 7v11a2 2 0 0 1-2 2H7"/><path d="M12 11h4M12 14h4"/>'),
  music: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  musicOff: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path d="M3 3l18 18"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  pause: svg('<path d="M9 6v12M15 6v12"/>'),
  lock: svg('<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><path d="M12 14.5v2"/>'),
};

/** Ornamental divider (line – diamond – line) used under panel titles. */
export const DIVIDER = `<svg class="divider" viewBox="0 0 240 14" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><path d="M8 7H104"/><path d="M136 7H232"/><path d="M104 7l6-4 6 4-6 4z" fill="currentColor"/><path d="M124 7l6-4 6 4-6 4z" fill="currentColor"/><circle cx="120" cy="7" r="2" fill="currentColor"/><circle cx="4" cy="7" r="1.5" fill="currentColor"/><circle cx="236" cy="7" r="1.5" fill="currentColor"/></g></svg>`;

export const toRoman = (n: number) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n);
