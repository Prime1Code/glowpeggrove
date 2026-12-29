# Net Inspector

A development tool that listens in on an online room (Online Duel, Online Co-op, Wildwood Co-op) and shows its
messages decrypted. It runs from the Vite development server only; the build contains `index.html` alone, so
players never get it.

```
npm run dev
# http://localhost:5173/debug/netinspector.html
```

1. Open a room in the game and copy the invite link (before the guest joins: the brokers keep no messages, so
   the inspector only sees what is sent after it started).
2. Paste the link into the inspector, pick the brokers, *Listen*.
3. Send the link to the other player.

With a local test broker (`server/mqtt/docker-compose.local.yml`), open both the game and the inspector with
`?brokers=ws://localhost:9001/mqtt`; the inspector then starts with the brokers of `BROKERS` unticked and that broker
filled in.

## What it shows

- **Players**: name, host or guest, build (from their `hello`), messages, rate and traffic; running numbers
  still missing, messages that arrived late (after later ones), nacks sent, silences (no message for more than
  6 s, when the game shows "waiting for …"). A note appears if the two players run different builds.
- **Brokers**: connection state, copies received, how often each delivered a message first, and the median
  delay behind the first copy.
- **Timeline**: one lane per player; `tk` heartbeats as ticks, `shoot`, `flip`/`spin`, `ck`, `shotEnd`/`end`
  (diamonds), `hello`/`bye` and the rest as dots; late or resent messages ringed red, silences shaded red.
  *Span* zooms, dragging pans (and stops *Live*), a click selects a message.
- **Messages**: filter by player and type (`tk` hidden by default); a click shows the content as JSON and each
  copy's arrival per broker.
- **Export / Import**: the capture as JSON (`glowpeg-netcapture`, version 1): the decrypted messages and their
  arrival times, never the room key. Captures contain player names: treat them like the invite link.

## What it does not do

- It never publishes: no `hello`, no `nack`. So it cannot ask for messages it missed, and the game never sees
  it as a player (only MQTT CONNECT, SUBSCRIBE, PING and DISCONNECT go to the brokers).
- It does not detect desyncs by itself: only the device whose turn it is sends its digest (`shotEnd`, `end`);
  the watching device compares and corrects silently. A shadow simulation that replays the turn and compares
  digests would be a later step.

## Code

`debug/netinspector.ts` uses the game's own `MqttConn` (src/net/mqtt.ts) and, from src/net/room.ts, `BROKERS`,
`ROOM_CODE`, `validRoomKey`, `derive` (key and topic from the room code) and `openEnvelope` (decrypting one
message), so it always reads the same format as the game.

# Relic reveal test page

The relic reveal (src/relicreveal.ts) on its own: the relic choice after a level or an Elite Level, Keepsake, the
shrine and the shop, drawn with the game's renderer (menu backdrop), stylesheet, sounds and card markup
(src/relicmarkup.ts). The bar at the bottom picks the situation and each card's rarity; *Reroll* in the screen
plays the short reveal of a reroll. It only reads the settings (quality, volume) and writes nothing to localStorage.
Like the Net Inspector it runs from the development server only.

```
npm run dev
# http://localhost:5173/debug/relicreveal.html
```

Welche Töne beim Aufdecken zu welcher Seltenheit gehören, und frühere Zuordnungen zum Zurückholen: `debug/relic-sounds.md`.

# Rival Lab

Lets rivals (heroes played by the computer, `src/rivals.ts`) play without graphics, in Node, and
prints what they did. Not part of the build.

```
npx vite build --ssr debug/rivallab.ts --outDir node_modules/.rivallab --config debug/rivallab.vite.js
node node_modules/.rivallab/rivallab.js solo all 8 20 0      # hero (or all), shots thought through, games, first game
node node_modules/.rivallab/rivallab.js step 8 4 22 0        # two strengths against each other
node node_modules/.rivallab/rivallab.js taste nyx 12 14 0    # same positions: the hero's choice / a neutral one
node node_modules/.rivallab/rivallab.js char nyx 8 10 0      # a hero with its character against the same hero without
node node_modules/.rivallab/rivallab.js live 8 16            # uneven frames and slow motion: do shots fly as planned?
node node_modules/.rivallab/rivallab.js coop 8 8 11 0        # both players of a co-op fight (then: mastery, worth of boss ball orange)
node node_modules/.rivallab/rivallab.js cost 24              # how long a turn's thinking takes
node node_modules/.rivallab/rivallab.js station 11 0         # every match of the Rival Trail with its house rule
node node_modules/.rivallab/rivallab.js trail 0 8 8 0 4      # Rival Trail: every 4th rival on a mastery tier (0 Normal to 3) against a yardstick of 8 shots
node node_modules/.rivallab/rivallab.js goal 0 24 4 0 3        # a player's points in each match of every 3rd station (for the third star's goal)
node node_modules/.rivallab/rivallab.js ends duel 8 4 0 1       # does every round end? (duel, own: as in the Wildwood, coop)
node node_modules/.rivallab/rivallab.js way 4 12 0           # wayside matches with random relics and curses
```
