# Own MQTT broker (templates)

Templates for running an own MQTT broker for the online modes (Online Duel, Online Co-op, Wildwood Co-op).
The broker only relays the rooms' end-to-end encrypted messages (see `src/net/room.ts`): no game logic, no
database, nothing stored on disk. Since build 181 the game uses it as `wss://gpgmqtt.hejapp.com/mqtt`, the only broker
in `BROKERS` (`src/net/room.ts`): if it is down, no online match can start.

| File | What |
|---|---|
| `docker-compose.yml` | Server: Mosquitto behind an existing nginx-proxy (jwilder / nginxproxy) with the Let's Encrypt companion |
| `docker-compose.local.yml` | Development machine: a local test broker on `ws://localhost:9001/mqtt` |
| `mosquitto.conf` | One plain WebSocket listener on 9001 (TLS is done by nginx-proxy), no persistence, memory cap |
| `acl` | Anonymous clients may only use the game's room topics (`gg1/#`) |

## Server

1. Replace the values marked `← …` in `docker-compose.yml`: subdomain (`VIRTUAL_HOST`, `LETSENCRYPT_HOST`),
   and e-mail (or remove `LETSENCRYPT_EMAIL` if the companion has `DEFAULT_EMAIL`). The nginx-proxy's network
   is set to `mangui_mangui`; if yours has another name (`docker network ls`), change it there.
2. An A (and if used AAAA) record for the subdomain points to the server, so Let's Encrypt can check it.
3. `mosquitto.conf` and `acl` must be readable for the container user (uid 1883), e.g. `chmod 644`.
4. `docker compose up -d`, then `docker logs glowpeg-mqtt`.

The broker publishes no port: nginx-proxy reaches it over its Docker network and serves it as
`wss://<subdomain>/mqtt` on port 443. The container is capped at 32 MB RAM and 1 MB of logs.

## Local

```
docker compose -f docker-compose.local.yml up
```

Then open the game with `?brokers=ws://localhost:9001/mqtt` (accepted on localhost only) in two windows.

## Tested and not tested

Tested in a development container (Docker 29.9.3, `eclipse-mosquitto:2`, December 2026), with the game's own
`Room` and `MqttConn` from `src/net/` running in Node 22:
- both compose files pass `docker compose config`;
- local variant: two `Room`s with a random test room key find each other; 50 messages arrive complete and in
  order; a message on `foo/bar` is not delivered, one on `gg1/…` is (ACL); no warnings in the log;
- server variant, with a stand-in network named `nginx-proxy`: the container joins it, publishes no port
  (not reachable on `localhost:9001`), is reachable over the network with the same results, has the
  `VIRTUAL_*` / `LETSENCRYPT_*` variables, a 32 MB memory limit and the 1 MB json-file log;
- measured there: image 42.4 MB unpacked, about 3 MB RAM in use when idle.

Tested against the running broker `gpgmqtt.hejapp.com` (December 2026, build 181): Let's Encrypt certificate,
WebSocket upgrade to `/mqtt` and MQTT CONNECT answered with CONNACK, from Node and from Chromium; two of the game's
`Room`s in two Chromium pages with only this broker found each other within a second, and 50 messages arrived
complete and in order.

Not tested before it ran: a real nginx-proxy with the Let's Encrypt companion (certificate, WebSocket upgrade through the
proxy, `wss://` from a browser), timeouts of long idle connections through the proxy, load with many rooms.
If connections through the proxy keep dropping, a file `vhost.d/<subdomain>` with `proxy_read_timeout 300s;`
for nginx-proxy is the first thing to try.
