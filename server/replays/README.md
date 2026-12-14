# Short replay links (server)

A small server that keeps shared replays under a short id, so a replay link can be `…/#r=<id>` (about 50
characters) instead of the whole replay (`#replay=…`, 10–20 KB, which messengers such as WhatsApp cut off).
Since build 181 the game shares replays through it (`https://gpgreplays.hejapp.com`, `REPLAY_SERVER` in
`src/replay.ts`); where it cannot be reached the game shares the long `#replay=` link, and long links still open.

One Node file (`server.mjs`), no dependencies, no database: each replay is one file in a Docker volume. It keeps
only what the game shares in a link today (the packed replay: inputs, header with level, mods, player names and
scores); nothing about profiles or saves.

| File | What |
|---|---|
| `server.mjs` | The server (Node 22, port 8080) |
| `Dockerfile` | `node:22-alpine`, runs as the unprivileged user `node`, data in `/data` |
| `docker-compose.yml` | Server: behind the existing nginx-proxy (jwilder / nginxproxy) with the Let's Encrypt companion, network `mangui_mangui` |
| `docker-compose.local.yml` | Development machine: `http://localhost:8080` |

## Interface

| Request | Answer |
|---|---|
| `POST /r`, body: the packed replay as text (`z…` or `j…`, as in a `#replay=` link) | `200 {"id":"…"}` (12 characters); the same replay always gets the same id, so sharing it twice stores it once |
| `GET /r/<id>` | `200` the packed replay as text, `404` if not kept |
| `GET /health` | `200 ok` |

Refused: `400` text that does not unpack to a replay (checked as the game does: header version 1 or 2 and a list
of entries; more than 8 MB unpacked counts as not a replay), `413` more than 64 KB, `403` an upload from a page
not in `ALLOW_ORIGINS`, `429` more new replays from one address in an hour than `UPLOADS_PER_HOUR` (the address
is nginx-proxy's `X-Real-IP`), `507` storage cap reached. In each of these cases the game will share the long
link instead.

## Settings (`environment:` in `docker-compose.yml`)

| Variable | Default | What |
|---|---|---|
| `ALLOW_ORIGINS` | `https://prime1code.github.io,app://glowpeg` | Pages that may upload (comma-separated; `app://glowpeg` is the desktop app in `electron/`). Downloads are open to all |
| `KEEP_DAYS` | `0` | `0` keeps every replay. A number of days removes replays not opened for that long (checked at start and every 6 hours) |
| `MAX_TOTAL_MB` | `1024` | All replays together; above it new uploads are refused, nothing is removed |
| `UPLOADS_PER_HOUR` | `60` | New replays per address and hour |
| `MAX_BYTES` | `65536` | One packed replay |

With `KEEP_DAYS` at `0` an opened replay does not renew its file time. Switching to a number of days later
therefore counts from the upload, not from the last opening: replays older than that are removed at the next start.

## Server

1. Replace the values marked `← …` in `docker-compose.yml`: subdomain (`VIRTUAL_HOST`, `LETSENCRYPT_HOST`) and
   e-mail (or remove `LETSENCRYPT_EMAIL` if the companion has `DEFAULT_EMAIL`). The nginx-proxy's network is
   set to `mangui_mangui`; if yours has another name (`docker network ls`), change it there.
2. An A (and if used AAAA) record for the subdomain points to the server, so Let's Encrypt can check it.
3. `docker compose up -d --build`, then `docker logs glowpeg-replays` (first line: `replay links on :8080, …`).
4. Check: `https://<subdomain>/health` answers `ok`.

The container publishes no port (nginx-proxy reaches it over its network), has a read-only file system apart
from the volume `replays` (`/data`), 64 MB RAM and 1 MB of logs. Back up the volume to keep shared links working
after a server move (`docker run --rm -v replays_replays:/data -v "$PWD":/b alpine tar czf /b/replays.tgz -C /data .`;
the volume name is `<folder>_replays`, see `docker volume ls`).

## Tested and not tested

Tested in a development container (Docker, `node:22-alpine`, Node 22, December 2026) with Testdaten: the replay
link data of a Wildwood level played with a Testprofil (12,049 characters), plus made-up bad inputs:
- `server.mjs` run with Node directly and in the container on a stand-in network named `mangui_mangui`: upload
  gives an id, download gives the same bytes back, uploading the same replay again gives the same id; unknown id
  and malformed paths `404`; not base64url, base64url that is not a replay, JSON without header version `400`;
  70 KB `413`; another `Origin` `403`; CORS preflight `204`; 30 MB of spaces deflated to 40 KB (`400`); with a
  limit of 3, the 4th new upload from one address `429`; `/health` `ok`;
- `KEEP_DAYS=365`: two files dated 400 days back were removed at start, the others kept; opening a replay set its
  file time to now;
- container: runs as `node`, read-only file system, 64 MB limit, no published port (not reachable on
  `localhost:8080`), joins `mangui_mangui`; the replays are still there after a restart; image 239 MB, about
  15 MB RAM when idle;
- both compose files pass `docker compose config`.

Tested against the running server `gpgreplays.hejapp.com` (December 2026) with curl: `/health` `ok`, CORS
preflight `204`, an unknown id `404` with the CORS header, an upload from another origin `403`; the Testdaten replay
(12,049 characters) uploaded from the game's origin gave the id `dJytqwuR9_mm` and came back byte for byte (this
test replay stays on the server).

The game (build 181) against a local copy of the server, in Chromium with a faked share menu: Share after a won
level shares a 37-character `#r=` link; another browser with a profile opens it and plays the replay; an unknown id
and an unreachable server show a message and go to the menu; with the server unreachable Share shares the long
link; with the server slowed to 1.5 s a box with *Share* appears and then shares the short link.

Not tested: `X-Real-IP` from the proxy, an upload from the game page on `prime1code.github.io` itself, a real
phone's share menu, many uploads at once, the storage cap (`507`), a full disk.
