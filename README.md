# Shithead

Online multiplayer Shithead (2-6 players) with custom rules.

    npm install
    npm start   # http://localhost:3000 (PORT env var supported)
    npm test    # rule tests + random-playout fuzz

Share the 4-letter table code or the invite link. Rooms live in server memory; players reconnect via a token in localStorage.
Rules are in src/engine.ts (pure); src/server.ts is the authoritative WebSocket server; src/events.ts turns each
accepted action into presentation events (what to animate) that ride along with the state snapshot.

Client (public/): plain JavaScript modules, no build step. `app.js` knows where we are (at the door, in the lobby, at the table,
after a round) and passes on what the server says; `net.js` is the connection, `stage.js` the scaled picture everything is drawn on,
`prefs.js` what only concerns this player (effects, sound, volume, help), kept in localStorage.

`game.js` runs the table: it queues what the server sends, plays it and takes taps, drags and keys. `table/` draws it: `read.js` turns a snapshot and its events into one state and one move,
`place.js` says where everything lies (upright phone, phone on its side, computer), `draw.js` makes the picture from that state,
`motion.js` plays the move from the old picture to the new one, `talk.js` is the chat, `paper.js` the shapes they all use.

`rooms.js` runs everything around the table: start, invite, lobby, ending, rules, settings, leaving. `rooms/` draws it: `draw.js`
the pages, `motion.js` what moves on them, `rules.js` what the rules are called and do, `morph.js` redraws without disturbing a field
or a scroll position. `sfx.js` makes the sounds (Arcade, Lethal). The font (Barlow Condensed, SIL Open Font License) lies
in `fonts/`: the client loads nothing from other servers.

Joker rule: the caster picks who takes the pile. If the target holds a Joker in their hand they may parry: the stack flies back
at the caster (the parry Joker is burned), who may parry again if they hold one, and so on. Otherwise the target takes the pile.
Decks: one 54-card deck per two players, rounded up (the host can override 1-4).

## Rooms

An invite link shows the table before anybody joins (`look`, answered by `door` messages): who sits there, who watches, what is free.
Seats have no gaps, colours belong to the person and not to the seat. The host runs the lobby: bots (`addbot`/`rmbot`), table <-> bench
moves, crown hand-over, kicks, and room settings (`settings` patch, lobby only). Anyone can `leave`; a leaving host picks an heir or
closes the room, and a player leaving a running game is replaced by a bot. Spectators (the bench) see the table but no hands.
After a round whoever lost deals the next one; if that is a bot or somebody offline, anybody at the table or the host may. Who sits down
after a round plays the next one.

Room settings: max players (2-6), decks, rules and speed (normal or fast, for bots and animations).

- Rules (`E.Rules`): jokers, parry, 3 transparent, 4 reverse, 8 skip, 10 burn, four-of-a-kind burn, 67 combo, random joker target.
  Presets: **Classic** (jokers, 10 and x4 burn) and **AHIF** (everything but random joker). 2, 7, J and picking up are always on.
- Difficulty: *Assisted* dims unplayable cards, *Normal* does not (illegal throws are blocked), *Expert* takes the pile for an illegal throw.
- Help (`assist`, everybody for themselves, done by the server, never in Expert): eat the pile when nothing fits, throw the only card that fits,
  throw equal cards together.

## Deploy (Docker + Caddy)

    docker compose up -d --build

Caddyfile (WebSockets are proxied automatically):

    shithead.example.com {
        reverse_proxy 127.0.0.1:3000
    }

If Caddy itself runs in Docker, replace `127.0.0.1:3000` with the container name (e.g. `shithead:3000`) and put both on the same Docker network.
