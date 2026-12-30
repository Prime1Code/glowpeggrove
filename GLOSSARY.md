# Glossar

Ein Begriff, eine Bedeutung, ein Name: so heißt es im Spiel, in Gesprächen und im Code. Neue Begriffe kommen hierher,
bevor sie im Spiel auftauchen. Umbenennungen gelten überall zugleich (Spiel, Code, README, dieses Glossar).

## Spiel

| Begriff (im Spiel) | Bedeutung | Im Code |
|---|---|---|
| Level | Ein Spielfeld mit Pegs, das man räumt (bis Build 160 „Stage“). Gespeichert heißt es weiter `stage` / `stageId` | `LevelDef`, `LEVELS`, `level` |
| Level-Datei | Ein Level als JSON-Datei in `src/data/levels` (`000-mossy-meadow.json`: id und Name), gelesen und geschrieben von `LevelFile` | `LevelFile`, `ALL_LEVELS`, `LEVEL_FORMAT` |
| Peg | Ein Stein auf dem Spielfeld | `Peg`, `PegKind` |
| Orange / Blue / Purple / Green Peg | Die vier Haupt-Pegfarben: Orange räumen zum Sieg, Blau gibt Punkte, Lila ist der Bonus-Peg (wandert jede Runde), Grün löst die Kraft des Helden aus | `'orange'`, `'blue'`, `'purple'`, `'green'` |
| Gold / Red Peg | Zusatzfarben: Gold gibt so viele Punkte wie ein blauer Peg (seit Build 241) und in Wildwood Münzen; Rot (Co-op) dreht das Rad für den nächsten Schuss | `'gold'`, `'red'` |
| Bomb / Ice / Portal / Shield | Sonder-Pegs: Bombe sprengt, Eis braucht zwei Treffer, Portal-Paar (der Ball kommt am anderen Portal mit gleichem Tempo und gleicher Richtung heraus, wie seit Build 250 auch bei Shadow Step), Kristallschild | `'bomb'`, `'ice'`, `'portal'`, `shield`, `portalJump` |
| Boss | Großer Peg mit Lebenspunkten | `'boss'` |
| Ball / Balls | Die Kugeln, die man schießt; ihre Zahl ist das Leben in Wildwood | `ball`, `balls`, `ballsLeft` |
| Noclip (Fallback) | Ein Ball, der zu lange nichts Neues trifft, fällt durch alle Pegs nach unten | `ball.noclip` |
| Ball clone (Ballklon) | Ein zusätzlicher Ball, der von einem Ball abfliegt (von einem Peg, wenn eine Kraft den Peg getroffen hat), mit dem Tempo des Balls. Richtung `random` (zufällig), `mirror` (gespiegelt zur Flugrichtung) oder `degree` (um so viele Grad gedreht). Machen: Twin Spark, Fork Shot, Hydra, Twin Flame. | `ball.clone`, `spawnBallClones`, Belohnung mit `give: 'clones'` | |
| Bucket | Der wandernde Eimer unten; ein Fang gibt einen Freiball | `bucket` |
| Grand Finale | Startet mit dem letzten orangen Peg (im Boss-Level mit dem Fall des Bosses); der Ball fällt in eine Bowl, dazu die „Ode an die Freude“ | `finaleActive`, `startFinale`, Zustand `'finale'`, `FINALE_BOWLS`, Belohnung `finale: false` (nicht im Grand Finale) |
| Bowl | Die Bonusschalen unten während des Grand Finale (bis 100K) | `bowl`, `FINALE_BOWLS` |
| Sound `'spring'` | Ein Federgeräusch (Bucket-Fang, Seerose, Raketen, Münzwurf). Hat nichts mit dem Shrine zu tun, der bis Build 158 „Spring“ hieß | `audio.play('spring')` |
| Sound `'coin'` / `'till'` / `'sink'` / `'glow'` | Klänge zu Ausgeben und Bekommen im Wildwood Run (seit Build 253, vorher `ballin` und `chimes`): `coin` je landende Münze (Glockenspiel C7 + Triangel), `till` einmal am Ende eines Kaufs (Schellen + Glockenspiel C-E-G-C), `sink` je am Shrine versinkender Ball (Wassertropfen des Spiels + Glockenspiel G4), `glow` das aufsteigende Leuchten (Harfen-Arpeggio + Bell Tree); ein ankommender Ball spielt die Peg-Töne `note05`…`note12`, pro Ball einen Schritt höher. Aus VSCO-Samples gebaut wie die übrigen Klänge, mit `tools/spendsfx.py` | `src/spendfx.ts` |
| Sound `'flip'` / `'flipland'` | Kartengeräusche beim Umdrehen einer Relic-Karte (Relic-Aufdecken): `flip` das Wischen, wenn die Karte auf der Kante steht, `flipland` das leise Aufschlagen, wenn sie flach liegt; beide auf der Audio-Uhr genau zur Drehung gesetzt, aus Shaker und Slapstick der VSCO-Bibliothek gebaut mit `tools/cardflip.py` | `audio.play('flip')`, `audio.play('flipland')` |
| Hero / Power | Spielfigur und ihre Kraft (über grüne Pegs) | `HEROES`, `heroById`, `power` |
| Captain's Wheel (Glücksrad) | Kraft von Roxy (bis Build 204 „Lucky Spin“): das Rad (11 Felder, seit Build 202 mit Shadow Step) landet auf einer anderen Kraft, einem Freiball oder dem Jackpot. Eine Ladung aus einer Belohnung ist für Roxy ein Spin; mehrere Spins laufen nacheinander (Spin-Warteschlange). Gewonnene Kräfte mit Ladungen warten in der Reihenfolge, in der sie gewonnen wurden (Ladungs-Reihe), nur im Level, nie gespeichert | `'luckyspin'`, `luckySpins`, `spinQueue`, `spunPower`, `spunChain`, `nextSpun` |
| Twin Spark | Kraft von Lumi: ein grüner Peg schickt einen Ball clone ab, gespiegelt | `'twinspark'` |
| Random (Heldenwahl) | Karte „Random“ in jeder Heldenwahl (Quick Play, Duel, Co-op, Online, seit Build 210 Wildwood Run): ein freigeschalteter Held wird ausgelost | `RANDOM`, `randomCard`, `resolveHero` |
| Target (Score Target) | Punkteziel eines Levels | `target`, `levelTarget` |
| Stars | Sterne eines Levels nach Punkten | `stars`, `starsFor` |
| Aced | Jeden Peg eines Levels getroffen: Banner „ACED!“, Bonus +50.000 (nicht im Duel), Erfolg und Statistik. Gespeichert heißen weiter die Erfolgs-ids `sweep-<n>` und der Bonus `stats.perfect`: in der Statistik (`Totals.perfect`) die Summe der Bonuspunkte (Zahl der Aced-Spiele = Summe / `ACED_BONUS`), im Ergebnis eines Spiels und in Replays (`GameResult.stats.perfect`) der Bonus dieses Spiels (0 oder 50.000) | `aced`, `ACED_BONUS`, `acedBonus`, Challenge-Ziel `'aced'` |
| Light (a peg) | Ein getroffener Peg leuchtet und wird nach dem Schuss entfernt | `lit` |
| Power charge | Eine Ladung der Hero-Kraft, gilt für den nächsten Schuss | `powerCharges` |
| Trick | Ein besonderer Schuss mit Bonuspunkten und Banner: Long Shot (weit von einem orangen Peg direkt zum nächsten), Bank Shot, Orange Rush, Whirlwind (bis Build 175 „Style Shot“) | `TrickId`, `TRICK_IDS`, `trickShots`, `trick`, Event `trickShot` |
| Title music | Die Musik im Menü: „Adventures in Adventureland“ und „Glitter Blast“ im Wechsel | `TITLE_MUSIC` (`src/music.ts`), `audio.playMenu()` |
| Hero theme | Das Musikstück eines Helden: damit beginnt das erste Level eines Modus und jedes Wildwood Run, im Hero Trail jedes Level, dessen Held dort noch nicht dran war; sonst kommen zufällige Stücke, keines zweimal, bis alle gelaufen sind. Nur im Code, nicht gespeichert | `HERO_THEMES` (`src/music.ts`), `audio.playLevel(theme)` |

## Modi

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Hero Trail | Die Kampagne über alle Levels (früher „Adventure“, nur noch in alten Spielständen als `'adventure'`) | `herotrail` |
| Quick Play | Freies Spielen eines offenen Levels | `quick` |
| Challenges | Aufgaben mit festem Held und Ziel | `challenge`, `CHALLENGES` |
| Wildwood Run | Der Roguelike-Modus | `wild`, `RunState`, `WildBook` |
| Wildwood Co-op | Wildwood Run zu zweit online | `co`, `CoopState`, `coopRun` |
| Duel | Zwei Spieler gegeneinander | `duel` |
| Rival | Ein vom Computer gespielter Held. Stärke = wie viele Schüsse er vor jedem Zug durchdenkt; Charakter = was er mag (Vorlieben, für jeden Helden eigene); beides ist unabhängig voneinander. Glück (Münzwurf, zufällige Kräfte, Rad) sieht er nie voraus | `src/rivals.ts`, `RIVAL_STYLES`, `Taste`, `think`, `play`, `Game.pilot` |
| Computer (Gegner, Partner) | Der zweite Platz in Local Duel und Local Co-op, vom Computer gespielt („Human“ / „Computer“) | `duelRun.cpu`, `RivalSeat`, `RivalTurn` (src/rivalturn.ts) |
| Strength (Stärke) | Wie viele Schüsse der Computer pro Zug durchdenkt: als Gegner Easy 1, Medium 2, Hard 4, als Partner im Co-op 4, 8, 16 (bis Build 273 überall 4, 8, 16; bis Build 268 fünf Stufen, Seedling bis Ancient). Im Wildwood Run je Season; dort gespeichert auf der alten Skala (2, 3, 4) | `STRENGTHS`, `seatOf`, `rivalStrength`, `storeStrength` |
| Rival Trail | Modus unter „Play“: alle 11 Helden nacheinander schlagen. Alle Rivalen sind etwa gleich stark, sie spielen auf Normal (2 bis 3 Schüsse, etwa so stark wie Medium). Erst drei Sterne öffnen die Auswahl mit Mastery I bis III (Grundwert 5, 6, 7 Schüsse, je Rival leicht angepasst; ab II ein Ball mehr für den Rival). Gespeichert sind je Held die Sterne und die höchste mit drei Sternen gewonnene Mastery | `STATIONS`, `TRAIL_TIERS` (src/rivaltrail.ts), `SaveSlot.rivals.stars`, `SaveSlot.rivals.mastery` |
| Level-Karte | Die Kachel eines Levels, Bosses oder Rivals in allen Auswahl-Listen: Nummer, Mastery und Porträt oben, darunter Name, Bestwert und Sterne | `levelCard` (src/levelcard.ts) |
| Station | Ein Platz auf dem Rival Trail: Held, Level, House rule. Gesprächsbegriff | `Station`, `duelRun.station` |
| Match | Ein Spiel gegen einen Rival: auf dem Rival Trail zwei Runden (Sterne: gewonnen, beide Runden, mit fester Punktzahl gewonnen, je Rival, auf jeder Mastery gleich), im Wildwood Run eine | `matchStars`, `Station.goal`, `RunState.match` |
| House rule | Die Regel eines Matches auf dem Rival Trail, gilt für beide Spieler; bei Roxy dreht vor jeder Runde ein Rad | `HouseRule`, `roundRule`, `WHEEL_RULES` |
| Random Level (Co-op) | Karte in Local Co-op: einer der offenen Bosse, auf der höchsten dort offenen Mastery | `RANDOM_LEVEL`, `randomBoss` |
| Rival lab | Prüfstand für Rivals ohne Grafik (Node): Stärke, Charakter, Paddel, Genauigkeit | `debug/rivallab.ts` |
| Co-op (Bosskarten) | Zwei Spieler gegen einen Boss | `coop`, `COOP_LEVELS` |
| Replays | Aufzeichnung eines Spiels zum Ansehen und Teilen | `replay`, `glowpeg.replays` |
| Replay-Link, Kurzlink | Geteiltes Replay: der lange Link enthält das ganze Replay (`#replay=…`), der Kurzlink nur seine Kennung auf dem Replay-Server (`#r=…`, server/replays) | `replayLink`, `shortLink`, `shortId`, `fetchShort`, `REPLAY_SERVER` |
| Endless, Daily Challenge | Ausgeblendet (nicht spielbar), Daten bleiben erhalten | `endless`, `daily`, `HIDDEN_MODES` |

## Wildwood

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Run | Ein Wildwood-Lauf vom Lager bis zum Boss | `RunState`, `book.run` |
| Share Picture (Teilbild) | Das Ende eines Runs als Bild zum Teilen (1080 × 1350): Helden, Punkte, Relics und Adresse des Spiels, ohne Seeds of Light und freigeschaltete Ball-Trails. Knopf „Share“ am Ende eines Runs; wird nicht gespeichert | `RunCard`, `drawRunCard`, `shareRunCard` (src/runcard.ts) |
| Progress | Der Schritt auf der Karte (1 bis 10), nicht „Floor“. Im Code und in Co-op-Nachrichten ist `f` der Index des Schritts (0 bis 9; übertragen, daher unverändert) | `progress`, `PROGRESS_STEPS`, `SEASON_STEPS` |
| Season | Ein Waldabschnitt mit eigener Farbe | `SEASONS`, `seasonOf` |
| Stop | Ein Punkt auf der Karte (Level, Elite Level, Boss; bis Build 222 auch Shop und Shrine, seitdem stehen sie als Wayside Stops am Trail). Gesprächsbegriff, im Spiel steht der Name des Stops | `MapNode`, `NodeKind`, `node` |
| Elite Level | Das Tor einer Season, alle Wege führen hindurch | `'elite'` |
| Shop | Relics, Bälle oder Reinigung gegen Münzen | `'shop'` |
| Shrine | Eine Sache pro Besuch: Rast, Fluch abwaschen, Opfer | `'shrine'` |
| Wayside Shop / Wayside Shrine | Shop bzw. Shrine am Wegesrand (seit Build 223): steht neben einem Trail, auf dem Weg hält man an („Stop here“) oder geht weiter („Walk on“). Vor dem Boss stehen beide nebeneinander, man hält an höchstens einem | `Wayside`, `MapNode.ways`, `WAYSIDE_INFO` |
| Wayside Stop | Oberbegriff für Wayside Shop, Wayside Shrine und Wayside Rival. Gespeichert: getroffen (`run.ways`, 1 angehalten, 0 vorbei), der Trail unterwegs (`run.trail`), der Stop, an dem man steht (`run.stop`) | `wayKey`, `waysOn`, `placeWaysides`, `wayPlacer` |
| Wayside Rival | Ein Rival neben einem Trail (seit Build 267, einer je Season, nicht im Co-op): eine Runde mit je 3 Bällen. Sieg: Einsatz zurück und Relic-Wahl; Niederlage: ein Relic nach Wahl weg, 1 Ball zurück | `'rival'`, `placeRivals`, src/wildrival.ts |
| Ambush (Hinterhalt) | Ein Rival tritt auf einen Trail ohne Wayside Stop, höchstens einmal pro Run; man darf ablehnen | `ambushOn`, `RunState.ambush` |
| Stake (Einsatz) | Die Bälle, die ein Match im Wildwood Run kostet, je nach Stärke des Rivals: Easy 3, Medium 4, Hard 5; bezahlt, sobald man annimmt. Dazu gehört die Chance auf ein Legendary nach dem Sieg: 20, 30, 40 % | `rivalStake`, `rivalLegend`, `rivalNeeds` |
| Relic | Gegenstand mit Wirkung für den Lauf | `relics`, `relicById` |
| Deaktivierte Relic | Eine Relic, die weder in normalen Läufen noch in einer Mastery-Stufe angeboten wird (`avail.normal` aus, `avail.mastery` leer). Läufe, die sie schon haben, behalten sie samt Wirkung. Im Relic editor rot gestrichelt umrandet („deaktiviert“), nur in manchen Modi angeboten: orange gepunktet; über Bearbeiten → Erscheint wieder einschaltbar | `avail`, `RelicAvail` |
| Relic editor | Seite zum Bearbeiten von Relics, Skills, Mastery Tiers und Ball-Trails. Vier Exporte (`relics.json`, `skills.json`, `mastery.json`, `trails.json`), die `npm run import -- <Dateien>` prüft und nach `src/data` schreibt | `editor/index.html`, `npm run editor`, `npm run import` |
| Effekt (Effektblock) | Ein Baustein einer Relic, eines Skills oder einer Mastery-Stufe, `{ key, … }`. Reihenfolge im Lauf: Skills, dann Relics, dann Mastery. Stufen einer Relic-Familie ersetzen sich (die höchste zählt), Skills und Mastery stapeln sich | `Effect`, `EFFECT_KEYS` (src/effects/types.ts), `applyEffect` |
| Belohnung (Auslöser → Gabe) | Effekt `reward`: wenn `when` (Laufstart, Levelstart, Level geschafft, Level verloren, Rast, Farbe ganz geleert, Schuss, Eimer-Fang, Peg-Treffer, Trick, letzter Ball) → gib `give` (Bälle, Münzen, Ladungen, Punkte, Ball clones; im Level seit Build 236 auch Funke in den Boss `boss`, oranger Peg gezündet `buddy`, Multiplikator +1 Stufe `surge` und doppelte Punkte `double`, die letzten beiden nur für diesen Schuss). Belohnungen im Level können zusätzlich eine Wahrscheinlichkeit und „nur jede N-te Auslösung“ haben. Helden, deren Kraft sofort wirkt, bekommen statt Ladungen `instant` (Punkte, einen grünen Peg mehr oder nichts) | Effekt `reward`, `RewardRule`, `Mods.rewards`, `LevelRewards` (im Level), `RunRewards` (im Lauf) |
| Schuss (Auslöser) | Auslöser `shot`: ein Schuss verlässt die Kanone. Ladungen daraus gelten ab dem nächsten Schuss, Ball clones fliegen vom Schussball ab | `when: 'shot'`, `LevelRewards.onShot` |
| Wahrscheinlichkeit (Belohnung) | Eine Belohnung im Level löst nur in so vielen Prozent ihrer Auslösungen aus (100 oder leer = immer). Gewürfelt aus Seed des Levels, Spieler, Regel und Zahl der Auslösungen: online und im Replay würfeln alle gleich; die Zähler reisen im Digest mit | `chance`, `LevelRewards.roll`, `RewardCounts`, Digest `rw` |
| Jede N-te Auslösung | Eine Belohnung im Level löst nur bei jeder N-ten Auslösung aus, gezählt pro Level (z. B. jeder 2. Lila-Treffer, jeder 2. Schuss) | `every` |
| Nur für Kraft | Die eine Heldeneinschränkung einer Relic (seit Build 201): sie wird nur Helden mit dieser Kraft angeboten (Roxy: Kräfte auf ihrem Rad und, seit Build 202, alles für aufladbare Kräfte, denn ihre Ladung ist ein Dreh am Rad) und ihre Belohnungen im Level wirken nur, solange diese Kraft gilt (bei Roxy: die Kraft, die ihr Rad gegeben hat) | `fits`, `relicEffects`, Regel-Feld `power` |
| Kraft löst aus (Auslöser) | Auslöser `power`: die Kraft des Helden geht los (Roxy: die Kraft, auf der ihr Rad stehen bleibt). Ladungen daraus starten nie ein weiteres Drehen | `when: 'power'`, `LevelRewards.onPower` |
| Freiball / Ball weg (Gabe im Level) | Gabe `balls` im Level: Freibälle am Ende des Schusses (kein Fang für den Münzwurf), mit negativer Zahl sofort Bälle weg (nie unter 0), z. B. Mastery V | `give: 'balls'` |
| Oder-Gabe | Eine Belohnung gibt in X % ihrer Auslösungen (Standard 50 %) eine andere Gabe stattdessen, z. B. Long Arc: Freiball oder Ladung | `orGive`, `orN`, `orPct` |
| Farbe ganz geleert | Auslöser `colorCleared`: jeder Peg dieser Farbe im Level getroffen (Grün: jeder grüne Peg des Levels) | `when: 'colorCleared'`, `LevelRewards.cleared` |
| Faktor | Effekt `factor`: ein Wert mal `mult` (Peg-Punkte, Trick-Punkte, Eimer-Tempo und -Breite, Schwerkraft, Shop-Preise, Punkteziele, Rumble-Reichweite, Emberball-Größe, Ballgröße, Paddellänge, Jackpot, Elite-Schilde, Boss-Lebenspunkte, Chance auf ein schlechtes Feld am roten Rad) | Effekt `factor`, `FactorTarget` |
| Ballgröße (Faktor) | Faktor `ballSize`: jeder Ball (auch Ball clones) größer, nicht das Emberball und nicht der Giant Ball (Puffball) | `ballSize`, `Mods.ballRadius` |
| Magnet (Effekt) | Effekt `magnet`: jeder Ball wird zu orangen Pegs und zum Boss gezogen, mit `pct` Prozent der Kraft des Magnet Ball vom roten Rad (Lodestone) | Effekt `magnet`, `Mods.magnet`, `pull` |
| Funke in den Boss (Gabe im Level) | Gabe `boss`: ein Funke vom Peg in den nächsten Boss, `n` Treffer (Storm Spark); ohne Boss nichts | `give: 'boss'` |
| Oranger Peg gezündet (Gabe im Level) | Gabe `buddy`: `n` andere orange Pegs leuchten auf, wie bei Orange Buddy vom roten Rad (Twin Petal) | `give: 'buddy'`, `buddyFrom` |
| Multiplikator +1 Stufe / Doppelte Punkte (Gabe im Level) | Gaben `surge` und `double` (Auslöser Schuss): dieser eine Schuss hat den Multiplikator eine Stufe höher (Rising Sap) bzw. jeder Punkt zählt doppelt (Lucky Shot), wie Multiplier Surge und Lucky Clover vom roten Rad | `give: 'surge'`, `give: 'double'`, `shotSurge`, `shotDouble` |
| Farbwechsel (Animation) | Ein Peg, den eine Relic, ein Skill, ein Mod des roten Rads oder eine Boss-Fähigkeit in eine andere Farbe dreht (oder farbig zurückbringt), zeigt erst seine alte Farbe, schwillt dann eine Sekunde lang als leuchtende Knospe an und öffnet sich in der neuen Farbe, mit Blütenblättern. Nicht beim Wandern des lila und des roten Pegs jede Runde | `Game.kindWatch`, Ereignis `pegsTurned`, `startTurns`, `Renderer.turnPegs`, `pegTurns` |
| Orange Pegs mit Wahrscheinlichkeit | Effekt `pegs` (Orange, pro Level) mit `chance`: nur in so vielen Prozent der Level kommen die `n` orangen Pegs dazu, gewürfelt aus dem Seed des Levels (Blossom Seed) | `chance` an `pegs`, `Mods.orangeChance`, `bloomed` |
| Boss-Lebenspunkte mehr | Effekt `bossHpPlus`: der Wildwood-Boss hat `n` Lebenspunkte mehr (jede Mastery-Stufe +6), vor dem Faktor Boss-Lebenspunkte; im Lauf als Teil von `Mods.bossHp` gerechnet | Effekt `bossHpPlus` |
| Kraft verstärken | Effekt `powerBoost`: Starfall, Piercing Arrow, Shadow Step, Vine Chain, Far Sight oder Lily Leap bekommen `n` mehr | Effekt `powerBoost`, `BoostPower` |
| Star Chart (I–III) | Relic-Familie, nur für Far Sight (Rare, Epic, Legendary): Far Sight hält 4/5/6 Schüsse statt 3 | Relics `starchart` … `starchart3`, `powerBoost` `farsight`, `Mods.farsightExtra` |
| Wildfire (I–III) | Relic-Familie, nur für Emberball (Rare, Epic, Legendary): der Emberball ist 20/25/30 % größer und brennt so eine breitere Bahn | Relics `wildfire` … `wildfire3`, Faktor `emberRadius`, `Mods.emberRadius`, `Ball.r` |
| Lotus Bloom (I–III) | Relic-Familie, nur für Lily Leap (Rare, Epic, Legendary): das Seerosenblatt wirft den Ball 2/3/4 Mal zurück, bevor es versinkt | Relics `lotusbloom` … `lotusbloom3`, `powerBoost` `lilypad`, `Mods.lilyExtra`, `lilyLeft` |
| Long Oars (I–III) | Relic-Familie, nur für Tide Paddles (Rare, Epic, Legendary): die Paddel werden bis zu 10/20/25 % länger, so weit die Pegs Platz lassen (mit demselben Schwung, nie kürzer als ohne) | Relics `longoars` … `longoars3`, Faktor `paddleLength`, `Mods.paddleLength`, `flipperGeom(level, longer)` |
| Golden Jackpot (I–III) | Relic-Familie, nur für Captain's Wheel (Rare, Epic, Legendary): der Jackpot des Rads zahlt 30.000/35.000/40.000 statt 25.000 Punkte | Relics `goldenjackpot` … `goldenjackpot3`, Faktor `jackpot`, `Mods.jackpotMult` |
| Night Veil (I–III) | Relic-Familie, nur für Shadow Step (Rare, Epic, Legendary): eine Ladung bringt den Ball im selben Schuss 1/2/3 Mal öfter zurück, also 2/3/4 Mal. Jede Rückkehr ist einfach die Kraft noch einmal (seit Build 249, siehe Shadow Step) | Relics `nightveil` … `nightveil3`, `powerBoost` `shadowstep`, `Mods.shadowRepeat`, `shadowFree` |
| Shadow Step | Kraft von Nyx (Ladungen): ein Ball, der unten hinausfällt, kommt oben über der Stelle, wo er fiel, aus einem Schattenriss wieder. Seit Build 250 wie durch einen Portal-Peg: gleiches Tempo, gleiche Richtung (Build 249: höchstens Tempo 5; vorher Tempo 2 nach unten und 40 % des seitlichen Tempos). Night Veil wiederholt genau das | `'shadowstep'`, `shadowStep`, `portalJump` |
| Relic shard | Drei Shards ergeben ein Relic (Skill) | `shards` |
| Hydra | Relic (Legendary): der erste Peg jedes Schusses schickt einen Ball clone in zufällige Richtung ab. | Relic `hydra`, Belohnung `peg` mit `at: 1`, `give: 'clones'` |
| Twin Flame (I–III) | Relic-Familie, nur für Twin Spark: jedes Mal, wenn Twin Spark losgeht, fliegen 1/2/3 Ball clones in zufällige Richtung ab (auch bei Roxy, wenn ihr Rad Twin Spark gibt). | Relics `twinflame`, `twinflame2`, `twinflame3`, Belohnung `power` mit `fits: 'twinspark'`, `give: 'clones'` |
| Wishing Star (I–V) | Relic-Familie, Common bis Legendary: 5/10/15/20/25 % Chance, dass eine Relic-Auswahl (nach einem Level, im Shop, am Shrine) eine Relic mehr zeigt. Gewürfelt je Stop, ein Reroll ändert die Zahl nicht | Relics `wishstar` … `wishstar5`, Effekt `choiceChance` (`chance`, `n`), `choiceCount` |
| Deep Pockets / Bottomless Pockets / Overflow | Skills, Zweig Deep Pockets: +2 Startbälle (Deep Pockets, bis Build 239 „Deep Pockets I“), +3 Startbälle und +1 Ball nach jedem geschafften Level (Bottomless Pockets, in Build 240 +5, bis Build 239 „Deep Pockets II“ mit +2, der Rest kam von „Deep Pockets III“), der erste Eimer-Fang jedes Levels gibt einen Freiball mehr (Overflow, seit Build 240). Gespeichert heißen sie weiter `pockets1`, `pockets2`, `pockets3` (Overflow hat die id von Deep Pockets III übernommen) | Skills `pockets1`, `pockets2`, `pockets3` |
| Wide Choice / Extra Shelf | Skills: eine Relic mehr in der Auswahl nach einem Level (Wide Choice) bzw. im Shop und am Shrine (Extra Shelf, seit Build 219) | Effekte `choiceExtra` / `shopSlots`, `choiceCount(run, 'level' \| 'shop' \| 'shrine')` |
| Reroll | Eine Relic-Auswahl neu würfeln | `rerolls` |
| Curse | Fluch mit Nachteil für den Lauf | `curses`, `curseById` |
| Coins | Geld des Laufs | `coins` |
| Seeds of Light | Bleibende Währung für den Skill Tree | `seeds` |
| Skill Tree / Skill | Dauerhafte Verbesserungen (z. B. Shrine Blessing: Rast am Shrine gibt 3 Bälle mehr) | `tree`, `SKILLS` |
| Fork Shot | Skill (bis Build 233 „Last Light“, nur der letzte Ball): einmal pro Level teilt sich der 3. Schuss, der einen Peg berührt, und einmal pro Level der letzte Ball, jeweils beim ersten Peg (Farbe egal), gespiegelt. Gespeichert heißt der Skill seit Struktur 9 (Build 234) `forkshot`; ein Spielstand der Struktur 8 oder älter mit `lastlight` (in `wild.tree`, `wild.run.skills`, `wild.coopRun.run.skills`) wird beim Laden oder Import einmal umbenannt. Alte Replays bleiben unverändert gespeichert (Felder `lastLight`, `lastSplit`, Regel „Last Light!“); beim Abspielen zeigt der Run-Kopf „Fork Shot!“ | Skill `forkshot` (bis Struktur 8 `lastlight`), Belohnungen `peg` mit `at: 1`, `every: 3`, `perLevel: 1` und `lastBall` mit `perLevel: 1`, beide `give: 'clones'`, `direction: 'mirror'` |
| Mastery Tier | Schwierigere Stufe eines Laufs (I–V, z. B. IV Barren Shrines), Daten in `src/data/mastery.json`. Gespeichert heißt sie weiter `mastery`, als Nummer (1 = Mastery I); im Code ist `masteryTier` der Index in `MASTERY_TIERS` (0 = Mastery I), `tierIndex` rechnet um | `masteryTier`, `MASTERY_TIERS`, `MasteryTier` |
| Ball-Trail | Die Spur hinter den eigenen Bällen, in den Einstellungen gewählt (*Ball trail*). Nur auf dem eigenen Gerät zu sehen, im Grand Finale bleibt der Regenbogen. Gespeichert im Spielstand des Profils als `ballTrail` (seit Build 204; Build 203 speicherte ihn in den Einstellungen, das wird für ein Profil ohne eigene Wahl noch gelesen). Neu freigeschaltet: Hinweis im Endscreen des Runs oder des Hero-Trail-Levels. Namen, Icons, Texte und Belohnungen in `src/data/trails.json` |  `BALL_TRAILS`, `wornTrail` (src/balltrails.ts), `TRAIL_FX` (src/render/trailfx.ts), `renderer.ballTrail` |
| Standard (Ball-Trail) | Die eisblauen Funken, die jeder Ball schon immer hat | `'standard'`, `STANDARD_TRAIL` |
| Glühwürmchen / Firefly | Ball-Trail für den kompletten Hero Trail (bis Build 266: Mastery I): drei lindgrüne Lichtfäden umeinander, Glühwürmchen bleiben zurück und blinken | `'firefly'` |
| Immergrüne Ranke / Evergreen Vine | Ball-Trail für Mastery I (seit Build 267): zwei Ranken, lose Blätter, ab und zu eine weiße Blüte | `'vine'` |
| Blütenhauch / Blossom Drift | Ball-Trail für Mastery II: Seide von Rosa nach Flieder mit Goldsaum und Blüten, Blütenblätter sinken zu Boden | `'bloom'` |
| Nordlicht / Aurora Veil | Ball-Trail für Mastery III (bis Build 207: IV): zwei Vorhänge aus Polarlicht mit Sternen | `'aurora'` |
| Sonnengold / Sungold | Ball-Trail für Mastery IV (bis Build 207: III): zwei gedrehte Goldkordeln mit Goldstaub und kleinen Sonnen | `'gold'` |
| Sternenschweif / Starlight Comet | Ball-Trail für Mastery V: der Regenbogen des Grand Finale mit farbigen Sternen | `'star'` |
| Siegesbanner / Champion's Banner | Ball-Trail für alle 11 besiegten Rivalen (Rival Trail) | `'banner'` |
| Trails in Reserve | Ball-Trails ohne Belohnung, im Relic editor zuweisbar: Wayfarer's Map, River Run, Autumn Gale, Crossed Blades, Thunderclap, Raven's Wake. Im Spiel nur für Profile, die sie schon haben | `'map'`, `'tide'`, `'autumn'`, `'duel'`, `'storm'`, `'raven'` |
| Trail-Belohnung | Was einen Ball-Trail freischaltet: Mastery I bis V, Hero Trail komplett (alle Level geschafft), alle 11 Rivalen besiegt. Welcher Trail zu welcher gehört, steht in `src/data/trails.json` | `TRAIL_REWARDS` (src/balltrails.ts) |
| Freigeschaltete Trails | Liste aller je freigeschalteten Ball-Trails eines Profils im Spielstand (seit Struktur 10). Sie wächst nur; eine neue Zuordnung nimmt nie einen Trail weg | `SaveSlot.trails`, `noteTrails`, `trailsOf` |
| Wake Lock (Bildschirm bleibt an) | Solange das Spiel offen und sichtbar ist, bittet es den Browser, den Bildschirm nicht abzudunkeln (Screen Wake Lock API) | `keepScreenOn` (src/wakelock.ts) |
| Weiterlaufen im Hintergrund | Ist die Seite verdeckt (anderer Tab, Fenster minimiert), läuft das Spiel weiter, im Takt eines Web Workers statt der Bildanzeige. Pausiert wird nur bei einem Schuss mit Flippern, nach dem Schlaf der ganzen Seite (Handy) oder wenn ein anderer Tab des Spiels vorne ist | `nextFrame`, `mayGoOn` (src/background.ts), `hiddenFrame` (src/main.ts) |
| Try Again | Alle Orangen weg, Ziel verfehlt: Level noch einmal mit den übrigen Bällen | `retry` |

## Wildwood Co-op

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Invite / Join / Decline | Einladung zu einem Level, annehmen, ablehnen | `jointWait(…, invite)`, `invited` |
| Together (gemeinsam) | Ein Level abwechselnd auf einem Feld, gegen ein Team-Ziel | `joint`, `jointGo`, `jointEnd` |
| Gemeinsames Feld (Feldteile) | Seit Build 238: was die Relics und Skills beider Spieler aufs Feld bringen (Zusatz-Pegs, Blossom Seed, wiederkehrende Pegs, Tempo und Größe des Buckets, grüner Peg von First Spark / Warm Hands bei Helden ohne Ladungen), gilt im gemeinsamen Level für beide. Dieselbe Relic-Familie oder derselbe Skill zählt einmal (die höhere Stufe), verschiedene Quellen addieren sich. Alles andere gilt nur für die eigenen Schüsse | `FIELD_PARTS`, `fieldPart`, `addFieldPart`, `fieldSources`, `mergeFieldSources`, `CoopReady.field` |
| Fluch im Co-op | Seit Build 239: ein Fluch gilt nur für den Spieler, der ihn genommen hat, und nur in seinem Zug. Iron Crystals: eigene Schild-Pegs, nur in seinem Zug an (gebrochen bleibt gebrochen); Racing Bucket: Bucket nur in seinem Zug schneller, mit dem Tempo des Felds verrechnet (multipliziert) | `curseField`, `SideCurse`, `CoopReady.cu`, `Game.curseShields`, `curseTurn` |
| Help (helfen) | Mitspielen bei einem Schritt, den man schon hinter sich hat. Kein eigener UI-Text: der Helfer sieht „Join“ | `help`, `helpEnd` |
| Out of Balls (Dialog) | Schritt geschafft, aber 0 Bälle: 3 Bälle kaufen, gegen ein Relic tauschen oder den Lauf beenden. Seit Build 234 auch im Solo-Lauf, wenn das nächste Level ohne Ball beginnen würde | `outOfBalls`, `soloOutOfBalls` |
| Shared heroes (Helden teilen) | Seit Build 254: Schalter „Friend may pick my heroes“ auf dem Raum-Bildschirm des Wildwood Co-op (wo „Open a Room“ steht), Standard aus, nur vor dem Öffnen des Raums (also vor der Einladung) wählbar. An: der Gast darf zusätzlich alle Helden wählen, die der Host freigeschaltet hat. Aus: nur seine eigenen | `share`, `CoopLink.share`, `whi.hs`, `CoopState.hs`, `heroOpen` |
| Run ends for both | Ohne Ball in ein Level: Lauf endet für beide | `meOut`, `friendOut` |
| Co-op-Menü | Was beide nach dem Beitreten sehen: eigene Seeds of Light, Siege, bester Fortschritt, Relic Collection; der Host wählt die Mastery und startet mit *New Run*. Ein Co-op-Lauf beginnt immer neu (seit Build 197), Verlassen beendet ihn | `coopMenu` |

## Entwicklung

| Begriff | Bedeutung | Im Code |
|---|---|---|
| Relic-Aufdecken (Testseite) | Debug-Seite (nur Dev-Server): die Relic-Auswahl, Shrine und Shop mit Renderer, Stylesheet, Tönen und Aufdecken des Spiels; Situation und Seltenheit jeder Karte wählbar, schreibt nichts in den Speicher | `debug/relicreveal.html` |
| Net Inspector | Debug-Seite (nur Dev-Server): liest die Nachrichten eines Online-Raums per Einladungslink entschlüsselt mit, sendet selbst nie | `debug/netinspector.ts` |
| Broker | MQTT-Server, der die verschlüsselten Nachrichten eines Raums weiterleitet (öffentliche in `BROKERS`, eigener: `server/mqtt/`) | `BROKERS`, `MqttConn` |
| Zuschauer-Takt | Online: Das zuschauende Gerät spielt nach der Uhr des Schützen ab (`w` in den Nachrichten `g` und `tk`), rund 0,4 s später (seit Build 258) | `OnlineDuel.target`, `DELAY` |
| Weiterlaufen (Schuss) | Online: Kommt nichts Neues an, rechnet das zuschauende Gerät den Schuss selbst weiter (nicht bei Flippern, Rad, Grand Finale und kurz vor der Entscheidung) | `OnlineDuel.free`, `mayRun`, `nearlyOver` |
| Capture (Mitschnitt) | Vom Net Inspector exportierte JSON-Datei mit den entschlüsselten Nachrichten (ohne Raumschlüssel) | `glowpeg-netcapture` |
| Desktop-App | Das Spiel als Programm für Windows und Linux (Electron, Prototyp für Steam): zeigt den Web-Build unter der festen Adresse `app://glowpeg` | `electron/`, `window.glowpegDesktop`, `desktop()`, `pageUrl()` |

## Spielstand und Speicher (Namen hier nie ändern ohne Zustimmung, siehe CLAUDE.md)

| Schlüssel / Feld | Inhalt |
|---|---|
| `glowpeg.saves` (localStorage) | `{ active, slots[] }`: aktives Profil und bis zu 3 Spielstände (`SaveSlot`, Version `v` = 11, `SAVE_VERSION`) |
| `glowpeg.settings` (localStorage) | Einstellungen (Lautstärke, Grafik, Aim Guide …) |
| `glowpeg.replays` (localStorage) | Gespeicherte Replays |
| Replay `mods` | Die Regeln eines aufgezeichneten Levels; alle Belohnungen im Level stehen in `rewards`. Gespeicherte Replays mit den Feldern vor Build 176 (`ballClones`, `lastLight`, `bucketCharge`, `chargePoints`, `chargeOnHit`, `echo`, `echoPoints`, `goldCoins`, und die vor Build 172: `hydra`, `split`, `twinBalls`, `lastSplit`) schreibt der Build beim Start einmal um, Replay-Links beim Öffnen (`renameOldMods`, `importReplayLink` in src/replay.ts) |
| `glowpeg.backups` (localStorage) | Bis zu 5 Sicherungen von `glowpeg.saves` vor dem Schreiben mit neuem Build (höchstens eine pro Build und Tag); die Sicherung mit dem meisten Fortschritt bleibt immer unter ihnen (`keepBackups`) |
| `gg-join` (sessionStorage) | Einladungslink zu einem Online-Raum, nur bis er benutzt ist |
| Alte Schlüssel (nur gelesen, für Migration) | `glowpeg.slots.v1/.v2`, `glowpeg.active.v1`, `glowpeg.settings.v1`, `glowpeg.nc.daily.v1`, `glowpeg.nc.wild.v1`, `glowpeg.nc.replays.v1`, `glowpeg.nc.dailyrep.*` |
| `SaveSlot.herotrail` | Hero Trail: `best`, `stars`, `unlocked`, `cleared`, `aced` (Aced), `inProgress` |
| `SaveSlot.quick` | Quick Play: `best`, `stars` |
| `SaveSlot.challenges` | Challenges: id → Zeitpunkt geschafft |
| `SaveSlot.endless`, `SaveSlot.daily` | Ausgeblendete Modi, Daten bleiben erhalten |
| `SaveSlot.duel`, `SaveSlot.coop` | Duel `best`; Co-op `best`, `stars`, `open`, `won`, `mastery` |
| `SaveSlot.wild` (`WildBook`) | Wildwood: `seeds` (Seeds of Light), `tree` (Skill Tree), `runs`, `wins`, `bestProgress`, `bestScore`, `run` (laufender Run), `coopRun` (laufender Wildwood Co-op Run), `found` (Relic Collection), `mastery` (Stufe für neue Runs) und `masteryWon` (höchste gewonnene Stufe), beide als Nummer: 1 = Mastery I … 5 = Mastery V, 0 oder fehlend = aus / keine. Bis Struktur 7 war `mastery` ein Index (0 = Mastery I, −1 aus), bis Struktur 6 auch `masteryWon`; beim Laden je einmal +1 |
| `RunState` | Ein Run: `hero`, `map`, `progress`, `node`, `balls`, `coins`, `relics`, `curses`, `results`, `mastery` (Stufe des Runs als Nummer, 1 = Mastery I, 0 aus; bis Struktur 7 ein Index) … |
| `SaveSlot.achievements` | Erfolge: id → Zeitpunkt (auch entfernte ids wie `endless-3` bleiben stehen) |
| `SaveSlot.stats` (`Totals`) | Statistik über alle Modi, `modes` pro Modus |
| `SaveSlot.seen` | Einmalige Hinweise (`powers`) |

Alte gespeicherte Werte, die der Code beim Lesen umsetzt: `'adventure'` → `'herotrail'`, `floor` → `progress`, `bestFloor` → `bestProgress`, `levelId` → `stageId`, `level` → `stage`,
`'lv'` → `stage`, `'bin'` → `bowl`, `heat` → `mastery`, `motes` → `coins`; ab Version 6: Skill `springsong` → `shrineblessing`, Stop `'spring'` → `'shrine'`.

Gespeicherte und übertragene Namen, die bei der Umbenennung Stage → Level (Build 161) und Mastery → Mastery Tier bewusst
unverändert blieben, damit alte Spielstände, Replays und Online-Spiele mit älteren Builds lesbar bleiben: `MapNode.stage`,
Stop-Art `'stage'`, `stageId` (Level mitten im Spiel), `run.stages`, `stats.jackpotStages`, Replay-Kopf `stage` und `mastery`,
Lobby `stage` und `mastery`, Online-Phase `'stage'`, Mod `stagePegs`, Stop-Art `stage` in Effekten (`kinds`, `stage`),
`wild.mastery`, `run.mastery`, `coop.mastery`.
