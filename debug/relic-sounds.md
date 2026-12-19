# Relic-Aufdecken: Töne je Seltenheit (Stand und frühere Zuordnungen)

Damit eine frühere Zuordnung zurückgeholt werden kann. Die Töne stehen in `src/relicreveal.ts` in der Tabelle `SOUND`
(Index = Seltenheit 1–5), der Aufbau-Ton beim Aufladen in `charging`. Jede Karte bekommt zusätzlich beim Umdrehen
`flip` (Wischen) und `flipland` (Aufschlag), zeitlich an die Drehung gebunden (`turn`).

## Aktuell

| Seltenheit | Ton beim Aufdecken | Aufbau-Ton (nur nach einem Level) |
| --- | --- | --- |
| Common | nur Umdrehen (`flip`, `flipland`) | – |
| Uncommon | nur Umdrehen (wie Common) | – |
| Rare | nur Umdrehen (wie Common) | – |
| Epic | `magic` (Lautstärke 0.5) | `swell` (0.35, Tempo 1.35) |
| Legendary | Ode an die Freude, Anfang, 3,5 s, ausgeblendet über die letzten 1,4 s (`audio.odeClip(3.5, 0.9)`) | `swell` (0.35, Tempo 1.35) |

## Frühere Zuordnungen

### Bis Commit bbf5d84 (Branch `claude/gracious-curie-r7ibgu`)

```ts
const SOUND: Array<() => void> = [
  () => {},
  () => {},
  // Uncommon: schneller aufsteigender Harfenlauf C5 E5 G5 C6 aus den Peg-Tönen
  () => (['note05', 'note07', 'note08', 'note10'] as const).forEach((n, i) => audio.play(n, { volume: 0.26 - i * 0.02, delay: i * 0.055, minGap: 0 })),
  // Rare: Edelstein
  () => audio.play('gem', { volume: 0.55, rate: 1.05 }),
  () => audio.play('magic', { volume: 0.5 }),
  () => audio.odeClip(3.5, 0.9),
];
```

### Davor (verworfen)

- Uncommon: zwei Töne `note10`, 70 ms später `note13` (Lautstärke 0.28 / 0.22). Klang wie ein Fehlerton.
- Legendary: `gong` (0.45), später `gong` (0.4) plus Ode 5,5 s, dann Ode 2,5 s. Der Gong war zu langweilig.
- Ausblenden des Tons der vorigen Karte, sobald die nächste klingt: zurückgenommen, bei „Reveal all“ schnitt es Töne ab.
