# Glossar

Ein Begriff, eine Bedeutung, ein Name: so heißt es im Spiel, in Gesprächen und im Code. Neue Begriffe kommen hierher,
bevor sie im Spiel auftauchen. Umbenennungen gelten überall zugleich (Spiel, Code, README, dieses Glossar).

## Spiel

| Begriff (im Spiel) | Bedeutung | Im Code |
|---|---|---|
| Stage | Ein Spielfeld mit Pegs, das man räumt | `StageDef`, `STAGES`, `stage` |
| Peg | Ein Stein auf dem Spielfeld | `Peg`, `PegKind` |
| Orange / Blue / Purple / Green Peg | Die vier Haupt-Pegfarben: Orange räumen zum Sieg, Blau gibt Punkte, Lila ist der Bonus-Peg (wandert jede Runde), Grün löst die Kraft des Helden aus | `'orange'`, `'blue'`, `'purple'`, `'green'` |
| Gold / Red Peg | Zusatzfarben: Gold gibt Punkte und in Wildwood Münzen; Rot (Co-op) dreht das Rad für den nächsten Schuss | `'gold'`, `'red'` |
| Bomb / Ice / Portal / Shield | Sonder-Pegs: Bombe sprengt, Eis braucht zwei Treffer, Portal-Paar, Kristallschild | `'bomb'`, `'ice'`, `'portal'`, `shield` |
| Boss | Großer Peg mit Lebenspunkten | `'boss'` |
| Ball / Balls | Die Kugeln, die man schießt; ihre Zahl ist das Leben in Wildwood | `ball`, `balls`, `ballsLeft` |
| Noclip (Fallback) | Ein Ball, der zu lange nichts Neues trifft, fällt durch alle Pegs nach unten | `ball.noclip` |
| Bucket | Der wandernde Eimer unten; ein Fang gibt einen Freiball | `bucket` |
| Extreme Fever | Startet mit dem letzten orangen Peg; der Ball fällt in eine Bowl | `feverActive` |
| Bowl | Die Bonusschalen unten während Extreme Fever (bis 100K) | `bowl` |
| Hero / Power | Spielfigur und ihre Kraft (über grüne Pegs) | `HEROES`, `heroById`, `power` |
| Target (Score Target) | Punkteziel einer Stage | `target`, `stageTarget` |
| Stars | Sterne einer Stage nach Punkten | `stars`, `starsFor` |

## Modi

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Hero Trail | Die Kampagne über alle Stages | `herotrail` |
| Quick Play | Freies Spielen einer offenen Stage | `quick` |
| Challenges | Aufgaben mit festem Held und Ziel | `challenge`, `CHALLENGES` |
| Wildwood Run | Der Roguelike-Modus | `wild`, `RunState`, `WildBook` |
| Wildwood Co-op | Wildwood Run zu zweit online | `co`, `CoopState`, `coopRun` |
| Duel | Zwei Spieler gegeneinander | `duel` |
| Co-op (Bosskarten) | Zwei Spieler gegen einen Boss | `coop`, `COOP_STAGES` |
| Replays | Aufzeichnung eines Spiels zum Ansehen und Teilen | `replay`, `glowpeg.replays` |
| Endless, Daily Challenge | Ausgeblendet (nicht spielbar), Daten bleiben erhalten | `endless`, `daily`, `HIDDEN_MODES` |

## Wildwood

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Run | Ein Wildwood-Lauf vom Lager bis zum Boss | `RunState`, `book.run` |
| Progress | Der Schritt auf der Karte (1 bis 10), nicht „Floor“ | `progress`, `PROGRESS_STEPS` |
| Season | Ein Waldabschnitt mit eigener Farbe | `SEASONS`, `seasonOf` |
| Stop | Ein Punkt auf der Karte (Stage, Elite, Shop, Shrine, Boss) | `MapNode`, `NodeKind`, `node` |
| Elite Stage | Das Tor einer Season, alle Wege führen hindurch | `'elite'` |
| Shop | Relics, Bälle oder Reinigung gegen Münzen | `'shop'` |
| Shrine | Eine Sache pro Besuch: Rast, Fluch abwaschen, Opfer | `'shrine'` (alte Läufe: `'spring'`) |
| Relic | Gegenstand mit Wirkung für den Lauf | `relics`, `relicById` |
| Curse | Fluch mit Nachteil für den Lauf | `curses`, `curseById` |
| Coins | Geld des Laufs | `coins` |
| Seeds of Light | Bleibende Währung für den Skill Tree | `seeds` |
| Skill Tree / Skill | Dauerhafte Verbesserungen | `tree`, `SKILLS` |
| Mastery | Schwierigere Stufen eines Laufs | `mastery`, `MASTERY` |
| Try Again | Alle Orangen weg, Ziel verfehlt: Stage noch einmal mit den übrigen Bällen | `retry` |

## Wildwood Co-op

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Invite / Join / Decline | Einladung zu einer Stage, annehmen, ablehnen | `jointWait(…, invite)`, `invited` |
| Together (gemeinsam) | Eine Stage abwechselnd auf einem Feld, gegen ein Team-Ziel | `joint`, `jointGo`, `jointEnd` |
| Help (helfen) | Mitspielen bei einem Schritt, den man schon hinter sich hat | `help`, `helpEnd` |
| Out of Balls (Dialog) | Schritt geschafft, aber 0 Bälle: 3 Bälle kaufen, gegen ein Relic tauschen oder den Lauf beenden | `outOfBalls` |
| Run ends for both | Ohne Ball in eine Stage: Lauf endet für beide | `meOut`, `friendOut` |
