# The Night That Stayed

A story-driven 3D action adventure for the browser. Liv, a lamplighter's granddaughter, relights the lamps of a snowbound fjord village during a midwinter night that will not end.

The game is plain HTML, CSS and JavaScript with [Three.js](https://threejs.org). There is no build step. Progress is saved in the browser's local storage.

## Run with Docker and Traefik

Traefik must already be running and attached to an external Docker network named `webproxy`.

```sh
docker compose up -d --build
```

The game is then served on https://thenight.mfyll.no. To change any of these settings, copy `.env.example` to `.env` and edit it:

| Variable | Default | Meaning |
| --- | --- | --- |
| `GAME_HOST` | `thenight.mfyll.no` | Domain the game is served on |
| `TRAEFIK_ENTRYPOINT` | `websecure` | Traefik entrypoint to listen on |
| `TRAEFIK_TLS` | `true` | Whether the router uses TLS |
| `TRAEFIK_CERTRESOLVER` | empty | Certificate resolver name, such as `letsencrypt` |

To update, run `git pull` and then `docker compose up -d --build`.

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.
