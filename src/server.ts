import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import * as E from './engine.ts';
import { deriveEvents, tell, type Ev } from './events.ts';

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

/** Somebody in the room. The id is public and stays when they change places, so nobody is mixed up when seats move. */
interface Member { id: number; name: string; color: number /* one of six, theirs as long as they are here */; token: string; ws: WebSocket | null; assist: Assist }
interface Seat extends Member {
  bot?: boolean;
  offSince?: number; // when the socket dropped; feeds the votekick offline grace
  lastAct?: number; // last accepted game action; feeds the loadout-phase AFK clock
  losses?: number; // rounds lost in this room
  missed?: boolean; // the room was told that they are offline
}
interface Spec extends Member { cam: number; next?: boolean /* sits down as soon as the round is cleared away */ }
/** What the server does for somebody who asked for it. Everybody decides for themselves, and nobody has it in Expert. */
interface Assist { take: boolean; one: boolean; stack: boolean }
const ASSISTS = ['take', 'one', 'stack'] as const;
/** Room settings: the host edits these in the lobby; the engine only ever sees `rules`. */
interface Settings { maxPlayers: number; decks: number /* 0 = automatic */; speed: 1 | 2 /* bots and table, for everybody */; rules: E.Rules }
interface Room {
  settings: Settings;
  code: string;
  hostToken: string;
  specs: Spec[]; // spectators: watch only, see no hands
  seats: Seat[]; // seat index == engine seat
  game: E.State | null;
  lastActive: number;
  botTimer?: NodeJS.Timeout;
  door: Set<WebSocket>; // they have the link and look at the seats, but are not in yet
  doorSaw?: string; // what was sent to them last
  chat: ChatMsg[]; // recent in-room chat, replayed to whoever (re)joins
  vote?: Vote; // at most one votekick at a time
  seenGame?: E.State | null; // the game state turnSince was last stamped for
  turnSince: number; // when the game last changed, i.e. when it started waiting on whoever acts now
  thrower: number | null; // whose card lies on top of the pile
  loser?: string; // token of whoever lost the last round
  drunk: number[]; // seats that had the shot and have not finished their next turn
  afkTimer?: NodeJS.Timeout; // rebroadcasts when somebody becomes kickable or a vote runs out
}
interface ChatMsg { name: string; seat: number /* -1 = spectator */; id?: number; color?: number; text: string; t: number; sys?: boolean; move?: boolean /* what happened in the game, told by the server */ }
/** Votekick, mid-game only. Ballots are keyed by token so seat moves cannot mix them up. */
interface Vote { token: string /* target */; name: string; why: Why; yes: Set<string>; no: Set<string>; ends: number; expired?: boolean }
type Why = 'offline' | 'afk';
const KICK_OFFLINE_MS = Number(process.env.KICK_OFFLINE_MS ?? 20_000);
const KICK_AFK_MS = Number(process.env.KICK_AFK_MS ?? 60_000);
const VOTE_MS = Number(process.env.VOTE_MS ?? 30_000);
const CHAT_KEEP = 50, MOVES_KEEP = 60, CHAT_MAX = 200;
const PILE_SHOWN = 14; // cards of the pile a client gets to see
const GRACE_MS = Number(process.env.GRACE_MS ?? 5000); // a reload is not worth a line in the chat
const REACTIONS = ['🖕', '😂', '😡', '😭', '👍', '👏', '🔥', '💀', '🤡', '😈', '🙏', '🫡', '🫀', '🍅'];
const rooms = new Map<string, Room>();

const genCode = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    const c = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
    if (!rooms.has(c)) return c;
  }
};

const server = http.createServer((req, res) => {
  let url: string;
  try { url = decodeURIComponent((req.url ?? '/').split('?')[0]!); } catch { res.writeHead(400).end('Bad request'); return; }
  if (url === '/') url = '/index.html';
  const file = path.normalize(path.join(PUBLIC, url));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('Not found');
    return;
  }
  const ext = path.extname(file); // a font never changes, another one gets another name
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

const chatTimes = new Map<string, number[]>(); // per-member send times, for the rate limit
const wss = new WebSocketServer({ server, maxPayload: 4096 });

const send = (ws: WebSocket | null, msg: unknown) => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
};

const pubCard = (c: E.Card) => ({ id: c.id, rank: c.rank, suit: c.suit });

let lastId = 0;
const member = (name: string, color: number, ws: WebSocket | null, token = randomBytes(12).toString('hex')): Member =>
  ({ id: ++lastId, name, color, token, ws, assist: { take: false, one: false, stack: false } });
/** A colour nobody at the table has, if possible the one somebody had before. */
function freeColor(room: Room, want = -1): number {
  const free = [0, 1, 2, 3, 4, 5].filter((c) => !room.seats.some((s) => s.color === c));
  return free.includes(want) ? want : free[0] ?? 0;
}
const waiting = (room: Room) => room.specs.filter((s) => s.next);
const isFull = (room: Room) => room.seats.length + waiting(room).length >= room.settings.maxPlayers;

/** Whoever lost deals the next round. If that is a bot or somebody who is gone, any player may, and so may the host. */
function mayDeal(room: Room, token: string): boolean {
  const g = room.game;
  if (!g) return token === room.hostToken;
  if (g.phase !== 'finished') return false;
  const s = g.shithead === null ? undefined : room.seats[g.shithead];
  if (s && !s.bot && s.ws) return s.token === token;
  return token === room.hostToken || room.seats.some((x) => x.token === token);
}

/** What somebody sees who has the link but is not in the room yet. */
function door(room: Room) {
  const who = (s: Member & { bot?: boolean }) => ({ id: s.id, name: s.name, color: s.color, bot: !!s.bot, host: s.token === room.hostToken, connected: !!s.ws || !!s.bot });
  return {
    type: 'door', code: room.code, open: room.settings.maxPlayers, running: !!room.game && room.game.phase !== 'finished',
    seats: [...room.seats, ...waiting(room)].map(who), specs: room.specs.filter((s) => !s.next).map(who),
  };
}
function showDoor(room: Room, only?: WebSocket) {
  if (!only && !room.door.size) return;
  const d = JSON.stringify(door(room));
  if (only) { if (only.readyState === WebSocket.OPEN) only.send(d); return; }
  if (d === room.doorSaw) return;
  room.doorSaw = d;
  for (const ws of room.door) if (ws.readyState === WebSocket.OPEN) ws.send(d);
}

/** Per-viewer projection: never leaks other hands, face-down cards or deck order. */
type Viewer = { seat: number } | { spec: Spec };

function view(room: Room, who: Viewer) {
  const g = room.game;
  const spec = 'spec' in who ? who.spec : null;
  const seat = spec ? Math.max(0, Math.min(spec.cam, (g?.players.length ?? 1) - 1)) : (who as { seat: number }).seat;
  const token = spec ? spec.token : room.seats[seat]!.token;
  const base = {
    type: 'state',
    code: room.code,
    you: spec && !g ? -1 : seat, // a spectator's "you" is the seat whose side of the table they watch from
    spectator: !!spec,
    host: token === room.hostToken,
    deal: mayDeal(room, token),
    hostSeat: room.seats.findIndex((s) => s.token === room.hostToken),
    seats: room.seats.map((s, i) => ({ seat: i, id: s.id, name: s.name, color: s.color, connected: !!s.ws || !!s.bot, bot: !!s.bot, kickable: kickWhy(room, i), losses: s.losses ?? 0 })),
    lastLoser: room.loser === undefined ? null : room.seats.findIndex((s) => s.token === room.loser),
    vote: voteView(room, token),
    settings: { ...room.settings, autoDecks: E.defaultDecks(Math.max(2, room.seats.length)), minDecks: E.minDecks(Math.max(2, room.seats.length), room.settings.rules.jokers) },
    specs: room.specs.map((s, i) => ({ idx: i, id: s.id, name: s.name, next: !!s.next, connected: !!s.ws, host: s.token === room.hostToken, me: s === spec })),
  };
  if (!g) return { ...base, phase: 'lobby' };
  const me = g.players[seat]!;
  const watching = !!spec;
  return {
    ...base,
    phase: g.phase,
    current: g.current,
    direction: g.direction,
    deckCount: g.deck.length,
    pileCount: g.pile.length,
    pile: g.pile.slice(-PILE_SHOWN).map(pubCard),
    thrower: room.thrower,
    drunk: room.drunk,
    rules: g.rules,
    restriction: E.restriction(g.pile, g.rules),
    pendingJoker: g.pendingJoker,
    finished: g.finished,
    shithead: g.shithead,
    log: g.log.slice(-12),
    players: g.players.map((p, i) => ({
      seat: i,
      name: p.name,
      handCount: p.hand.length,
      up: p.up.map(pubCard),
      downCount: p.down.length,
      ready: p.ready,
      active: E.isActive(g, i),
    })),
    hand: watching ? [] : me.hand.map(pubCard),
    zone: watching ? null : E.zoneOf(me),
    playable: watching ? [] : E.playableRanks(g, seat),
    canPickup: watching ? false : E.canPickup(g, seat),
    parryId: watching ? null : g.pendingJoker?.parry?.to === seat ? (me.hand.find((c) => c.rank === E.JOKER)?.id ?? null) : null,
    downIds: watching ? [] : E.zoneOf(me) === 'down' && g.current === seat && g.phase === 'playing' && !g.pendingJoker ? me.down.map((c) => c.id) : [],
  };
}

function broadcast(room: Room, events?: Ev[], lines: ChatMsg[] = []) {
  const now = Date.now();
  room.lastActive = now;
  if (room.game !== room.seenGame) { room.seenGame = room.game; room.turnSince = now; }
  checkVote(room, now);
  const out = (ws: WebSocket | null, who: Viewer) => send(ws, events ? { ...view(room, who), events, lines } : view(room, who));
  room.seats.forEach((s, i) => out(s.ws, { seat: i }));
  room.specs.forEach((sp) => out(sp.ws, { spec: sp }));
  showDoor(room);
  scheduleBots(room);
  scheduleAfk(room);
}

/** One stream of messages and moves. Neither may push the other one out. */
function keep(room: Room, m: ChatMsg) {
  room.chat.push(m);
  const same = room.chat.filter((x) => !!x.move === !!m.move);
  if (same.length > (m.move ? MOVES_KEEP : CHAT_KEEP)) room.chat.splice(room.chat.indexOf(same[0]!), 1);
}

/** The game went from `before` to `room.game`: remember what clients cannot know by themselves, then tell everybody. */
function moved(room: Room, before: E.State, seat: number, msg: { type: string; [k: string]: unknown }) {
  const g = room.game!, events = deriveEvents(before, g, seat, msg);
  const played = events.find((e) => e.t === 'play');
  const top = g.pile[g.pile.length - 1];
  if (!top) room.thrower = null;
  else if (played && (played.cards as { id: number }[]).some((c) => c.id === top.id)) room.thrower = seat;
  if (msg.type === 'play' || msg.type === 'pickup') room.drunk = room.drunk.filter((i) => i !== seat);
  if (events.some((e) => e.shot)) room.drunk = [...room.drunk, seat];
  if (events.some((e) => e.t === 'end') && g.shithead !== null) {
    const s = room.seats[g.shithead]!;
    s.losses = (s.losses ?? 0) + 1;
    room.loser = s.token;
  }
  const lines = tell(g, events).map((l): ChatMsg => ({ name: g.players[l.seat]!.name, seat: l.seat, color: room.seats[l.seat]!.color, text: l.text, t: Date.now(), move: true }));
  lines.forEach((l) => keep(room, l));
  broadcast(room, events, lines);
}

function postChat(room: Room, m: ChatMsg) {
  keep(room, m);
  for (const x of [...room.seats, ...room.specs]) send(x.ws, { type: 'chat', msg: m });
}
const sysMsg = (text: string): ChatMsg => ({ name: '', seat: -1, text, t: Date.now(), sys: true });

// ---------------------------------------------------------------- votekick

/** Since when the game has been waiting on this seat, or undefined if it is not waiting on it. */
function idleSince(room: Room, i: number): number | undefined {
  const g = room.game;
  if (g?.phase === 'swap') return g.players[i]!.ready ? undefined : room.seats[i]!.lastAct ?? room.turnSince; // others swapping must not reset it
  if (g?.phase === 'playing') return E.actingSeat(g) === i ? room.turnSince : undefined;
  return undefined; // finished: nobody's turn, only offline counts
}

/** Why a seat may be voted out right now (mid-game only), or null. */
function kickWhy(room: Room, i: number, now = Date.now()): Why | null {
  const s = room.seats[i];
  if (!room.game || !s || s.bot) return null;
  if (!s.ws && now - (s.offSince ?? now) >= KICK_OFFLINE_MS) return 'offline';
  return now - (idleSince(room, i) ?? now) >= KICK_AFK_MS ? 'afk' : null;
}

/** Ms until the next seat becomes kickable or the running vote times out, so clients learn about it without polling. */
function nextFlip(room: Room, now: number): number | null {
  let best = Infinity;
  const at = (t: number) => { if (t > now && t < best) best = t; };
  room.seats.forEach((s, i) => {
    if (s.bot) return;
    if (!s.ws && s.offSince !== undefined) at(s.offSince + KICK_OFFLINE_MS);
    const t = idleSince(room, i);
    if (t !== undefined) at(t + KICK_AFK_MS);
  });
  if (room.vote) at(room.vote.ends);
  return best === Infinity ? null : best - now;
}

function scheduleAfk(room: Room) {
  clearTimeout(room.afkTimer); room.afkTimer = undefined;
  if (!room.game || (!room.seats.some((s) => s.ws) && !room.specs.some((s) => s.ws))) return;
  const d = nextFlip(room, Date.now());
  if (d !== null) room.afkTimer = setTimeout(() => { room.afkTimer = undefined; broadcast(room); }, d + 25);
}

/** Connected human players other than the target: the only ones who vote. */
const voters = (room: Room, target: string) => room.seats.filter((s) => !s.bot && s.ws && s.token !== target);

/** Settle the running vote: passes on a strict majority of current voters, fails once that is out of reach or time runs out. */
function checkVote(room: Room, now: number) {
  const v = room.vote;
  if (!v) return;
  const end = (text: string) => { room.vote = undefined; postChat(room, sysMsg(text)); };
  const ti = room.seats.findIndex((s) => s.token === v.token);
  if (ti < 0 || !room.game) return end('Vote cancelled.');
  if (!kickWhy(room, ti, now)) return end(room.game.phase === 'finished' ? 'Vote cancelled.' : `${v.name} is back. Vote cancelled.`);
  const vs = voters(room, v.token);
  const yes = vs.filter((s) => v.yes.has(s.token)).length, no = vs.filter((s) => v.no.has(s.token)).length;
  if (vs.length && yes * 2 > vs.length) {
    end(`${v.name} was voted out. A bot takes their seat.`);
    return toBot(room, ti, 'You were voted out. A bot has your seat now.');
  }
  if (!vs.length || (vs.length - no) * 2 <= vs.length || now >= v.ends) return end(`Vote to kick ${v.name} failed.`);
}

function voteView(room: Room, me: string) {
  const v = room.vote;
  if (!v) return null;
  const vs = voters(room, v.token), ti = room.seats.findIndex((s) => s.token === v.token);
  return {
    seat: ti, name: v.name, why: kickWhy(room, ti) ?? v.why,
    yes: vs.filter((s) => v.yes.has(s.token)).length, no: vs.filter((s) => v.no.has(s.token)).length,
    need: Math.floor(vs.length / 2) + 1, endsIn: Math.max(0, v.ends - Date.now()),
    mine: v.yes.has(me) ? 'yes' : v.no.has(me) ? 'no' : null,
    canVote: vs.some((s) => s.token === me),
  };
}

/** Mid-game removal (leave, host kick, passed vote): a bot takes over the seat. The caller broadcasts. */
function toBot(room: Room, i: number, kickMsg?: string) {
  const s = room.seats[i]!;
  if (s.token === room.hostToken) { // the crown goes to a connected player first, then a connected spectator
    const humans = [...room.seats.filter((x) => !x.bot && x !== s), ...room.specs];
    const heir = humans.find((x) => x.ws && room.seats.includes(x as Seat)) ?? humans.find((x) => x.ws) ?? humans[0];
    if (heir) room.hostToken = heir.token;
  }
  if (room.vote?.token === s.token) room.vote = undefined;
  if (kickMsg) send(s.ws, { type: 'kicked', msg: kickMsg, watch: true }); // watch: the round goes on, they may look on
  if (s.ws) conns.set(s.ws, {});
  const token = randomBytes(12).toString('hex');
  if (room.loser === s.token) room.loser = token; // name, colour, cards and the hat stay
  s.bot = true; s.id = ++lastId; s.assist = { take: false, one: false, stack: false }; s.ws = null; s.offSince = undefined; s.missed = undefined; s.token = token;
}

// ---------------------------------------------------------------- bots

const BOT_NAMES = ['Botty', 'Clanker', 'Sparky', 'Gizmo', 'Rusty', 'Widget', 'Bolt', 'Cogsworth'];
const BOT_DELAY = Number(process.env.BOT_DELAY ?? 1100);

/** Lowest-value choice first; specials (2, 3, 10, joker) are kept back unless nothing else works. */
function botPick(g: E.State, seat: number, moves: E.Action[]): E.Action {
  const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
  if (g.phase === 'swap') return moves[0]!;
  const byId = new Map(E.allCards(g).map((c) => [c.id, c]));
  const plays = moves.filter((m): m is Extract<E.Action, { t: 'play' }> => m.t === 'play');
  const p = g.players[seat]!;
  if (E.zoneOf(p) === 'down') return rnd(plays);
  if (!plays.length) return moves.find((m) => m.t === 'pickup') ?? moves[0]!;
  if (Math.random() < 0.08) return rnd(plays); // a little noise so two bots can never cycle forever
  const cost = (m: Extract<E.Action, { t: 'play' }>) => {
    const ranks = m.ids.map((id) => byId.get(id)!.rank);
    const special = ranks.some((r) => E.isWild(r, g.rules));
    return (special ? 100 : 0) + Math.max(...ranks) - m.ids.length * 0.1;
  };
  return plays.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

function botMsg(a: E.Action): { type: string; [k: string]: unknown } {
  return a.t === 'play' ? { type: 'play', ids: a.ids } : a.t === 'joker' ? { type: 'joker', target: a.target } : { type: a.t };
}

const NO_HELP: Assist = { take: false, one: false, stack: false };
const assistOf = (room: Room, seat: number): Assist => (room.game?.rules.difficulty === 'expert' ? NO_HELP : room.seats[seat]!.assist);

type Auto = { seat: number; a: E.Action; delay: number };

/** The next move the server makes by itself: bots, the random joker target, and what humans have asked it to do for them. */
function nextAuto(room: Room, g: E.State): Auto | null {
  const speed = room.settings.speed, D = BOT_DELAY / speed;
  const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
  if (g.phase === 'swap') {
    const i = room.seats.findIndex((s, k) => s.bot && !g.players[k]!.ready);
    return i < 0 ? null : { seat: i, a: { t: 'ready' }, delay: Math.min(600, BOT_DELAY) / speed };
  }
  if (g.phase !== 'playing') return null;
  const seat = E.actingSeat(g);
  const moves = E.legalMoves(g, seat);
  if (!moves.length) return null;
  const pj = g.pendingJoker;
  if (pj && !pj.parry && g.rules.randomJoker) return { seat, a: rnd(moves.filter((m) => m.t === 'joker')), delay: D * 0.8 };
  if (room.seats[seat]?.bot) {
    let a = botPick(g, seat, moves);
    if (pj && !pj.parry) a = rnd(moves.filter((m) => m.t === 'joker'));
    else if (pj?.parry) a = moves.find((m) => m.t === 'parry') ?? moves[0]!;
    return { seat, a, delay: D };
  }
  if (pj) return null;
  const as = assistOf(room, seat);
  const plays = moves.filter((m): m is Extract<E.Action, { t: 'play' }> => m.t === 'play');
  if (!plays.length) return as.take && moves.some((m) => m.t === 'pickup') ? { seat, a: { t: 'pickup' }, delay: D } : null;
  if (as.one && E.zoneOf(g.players[seat]!) !== 'down') {
    const byId = new Map(E.allCards(g).map((c) => [c.id, c]));
    const rankOf = (m: Extract<E.Action, { t: 'play' }>) => (new Set(m.ids.map((id) => byId.get(id)!.rank)).size === 1 ? byId.get(m.ids[0]!)!.rank : -1);
    // with auto-stack on, "play 2 of 3 fives" is not a separate option: only the whole rank counts
    const opts = as.stack ? plays.filter((m) => { const r = rankOf(m); return r < 0 || !plays.some((o) => rankOf(o) === r && o.ids.length > m.ids.length); }) : plays;
    if (opts.length === 1) return { seat, a: opts[0]!, delay: D };
  }
  return null;
}

function scheduleBots(room: Room) {
  if (room.botTimer) { clearTimeout(room.botTimer); room.botTimer = undefined; }
  const g = room.game;
  if (!g || g.phase === 'finished') return;
  if (!room.seats.some((s) => s.ws) && !room.specs.some((s) => s.ws)) return; // nobody watching: do not burn CPU
  const next = nextAuto(room, g);
  if (!next) return;
  room.botTimer = setTimeout(() => {
    room.botTimer = undefined;
    const cur = room.game;
    if (!cur || cur !== g) return scheduleBots(room);
    const r = E.applyAction(cur, next.seat, next.a);
    if (!r.ok) { console.error('auto move rejected', r.error); return; }
    room.game = r.state;
    moved(room, cur, next.seat, botMsg(next.a));
  }, next.delay);
}

interface Conn { room?: Room; seat?: number; spec?: Spec; door?: Room }
const conns = new WeakMap<WebSocket, Conn>();

function closeRoom(room: Room, by?: WebSocket) { // by: who closed it, they know already
  clearTimeout(room.botTimer); clearTimeout(room.afkTimer);
  for (const m of [...room.seats, ...room.specs]) if (m.ws && m.ws !== by) { send(m.ws, { type: 'closed' }); conns.set(m.ws, {}); }
  for (const ws of room.door) send(ws, { type: 'door', code: room.code, gone: true });
  room.door.clear();
  rooms.delete(room.code);
}

const cleanName = (n: unknown) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';

function handle(ws: WebSocket, msg: any) {
  const conn = conns.get(ws)!;
  const err = (m: string) => send(ws, { type: 'error', msg: m });

  const leaveDoor = () => { conn.door?.door.delete(ws); conn.door = undefined; };

  switch (msg.type) {
    case 'look': { // the invite page: who sits there, kept up to date until they come in
      leaveDoor();
      if (!msg.code || conn.room) return;
      const code = String(msg.code).toUpperCase().slice(0, 4), room = rooms.get(code);
      if (!room) return send(ws, { type: 'door', code, gone: true });
      conn.door = room; room.door.add(ws);
      return showDoor(room, ws);
    }
    case 'create': {
      leaveDoor();
      const code = genCode();
      const me = member(cleanName(msg.name), 0, ws);
      const room: Room = { code, door: new Set(), chat: [], settings: { maxPlayers: E.MAX_PLAYERS, decks: 0, speed: 1, rules: { ...E.AHIF } }, hostToken: me.token, specs: [], seats: [], game: null, thrower: null, drunk: [], lastActive: Date.now(), turnSince: Date.now() };
      if (msg.spectate) {
        const sp: Spec = { ...me, cam: 0 };
        room.specs.push(sp); conn.spec = sp;
      } else { room.seats.push(me); conn.seat = 0; }
      rooms.set(code, room);
      conn.room = room;
      send(ws, { type: 'joined', code, token: me.token, seat: conn.seat ?? -1 });
      return broadcast(room);
    }
    case 'join': {
      const room = rooms.get(String(msg.code ?? '').toUpperCase());
      if (!room) return err('Room not found');
      leaveDoor();
      // Rejoin with token
      const si = msg.token ? room.seats.findIndex((s) => s.token === msg.token) : -1;
      const sj = msg.token ? room.specs.findIndex((s) => s.token === msg.token) : -1;
      if (si >= 0 || sj >= 0) {
        const s = si >= 0 ? room.seats[si]! : room.specs[sj]!;
        if (s.ws && s.ws !== ws) s.ws.close();
        s.ws = ws;
        if (si >= 0) {
          const back = room.seats[si]!;
          back.offSince = undefined;
          if (back.missed) { back.missed = undefined; postChat(room, sysMsg(`${back.name} is back.`)); }
        }
        conn.room = room; conn.seat = si >= 0 ? si : undefined; conn.spec = sj >= 0 ? room.specs[sj] : undefined;
        send(ws, { type: 'joined', code: room.code, token: s.token, seat: si });
        send(ws, { type: 'chathist', log: room.chat });
        return broadcast(room);
      }
      if (msg.token) { // a stale session: this seat was kicked or handed to a bot while they were away
        send(ws, { type: 'kicked', msg: room.game ? 'A bot has your seat now. You can watch.' : 'You were removed from the table', watch: !!room.game });
        return;
      }
      const me = member(cleanName(msg.name), freeColor(room), ws), over = room.game?.phase === 'finished';
      if (!msg.spectate) {
        if (room.game && !over) return err('Game already started: you can join as a spectator');
        if (isFull(room)) return err('All seats are taken: the table is full');
      }
      if (msg.spectate || over) { // after a round the table is not cleared yet: they watch until the next one
        if (room.specs.length >= 30) return err('Too many spectators');
        const sp: Spec = { ...me, cam: 0, next: !msg.spectate };
        room.specs.push(sp);
        conn.room = room; conn.spec = sp; conn.seat = undefined;
        send(ws, { type: 'joined', code: room.code, token: me.token, seat: -1 });
        send(ws, { type: 'chathist', log: room.chat });
        if (room.game) postChat(room, sysMsg(sp.next ? `${sp.name} plays the next round.` : `${sp.name} is watching.`)); // the lobby lists them anyway
        return broadcast(room);
      }
      room.seats.push(me);
      conn.room = room; conn.seat = room.seats.length - 1; conn.spec = undefined;
      send(ws, { type: 'joined', code: room.code, token: me.token, seat: conn.seat });
      send(ws, { type: 'chathist', log: room.chat });
      return broadcast(room);
    }
  }

  const room = conn.room;
  const seat = conn.seat;
  const spec = conn.spec;
  if (!room || (seat === undefined && !spec)) return err('Not in a room');
  const myToken = spec ? spec.token : room.seats[seat!]!.token;
  const isHost = myToken === room.hostToken;
  const reindex = () => {
    room.seats.forEach((s, i) => { if (s.ws) conns.get(s.ws)!.seat = i; });
  };

  if (msg.type === 'chat') { // everyone in the room, spectators included
    const text = String(msg.text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    if (!text) return;
    const now = Date.now(), recent = (chatTimes.get(myToken) ?? []).filter((t) => now - t < 5000);
    if (recent.length >= 5) return err('Slow down: too many messages');
    chatTimes.set(myToken, [...recent, now]);
    const me = spec ?? room.seats[seat!]!;
    return postChat(room, { name: me.name, id: me.id, seat: spec ? -1 : seat!, color: spec ? undefined : me.color, text, t: now });
  }
  if (msg.type === 'react') { // quick emoji, optionally aimed at one seat; not stored, just shown
    if (spec) return err('Spectators cannot react');
    const emoji = String(msg.emoji ?? '');
    if (!REACTIONS.includes(emoji)) return;
    const now = Date.now(), recent = (chatTimes.get(myToken) ?? []).filter((t) => now - t < 5000);
    if (recent.length >= 5) return err('Slow down: too many messages');
    chatTimes.set(myToken, [...recent, now]);
    const ts = msg.to === undefined || msg.to === null ? -1 : Number(msg.to);
    const target = Number.isInteger(ts) && ts !== seat ? room.seats[ts] : undefined;
    const r = {
      emoji,
      from: { name: room.seats[seat!]!.name, seat: seat! },
      to: target ? { name: target.name, seat: ts } : null,
    };
    for (const x of [...room.seats, ...room.specs]) send(x.ws, { type: 'react', ...r });
    return;
  }
  if (msg.type === 'assist') { // what the server does for me. It may be my turn right now
    const me = spec ?? room.seats[seat!]!;
    for (const k of ASSISTS) if (typeof msg[k] === 'boolean') me.assist[k] = msg[k];
    return scheduleBots(room);
  }
  if (msg.type === 'cam') { // spectators pick whose side of the table they watch from
    if (!spec) return err('Not a spectator');
    spec.cam = Math.max(0, Number(msg.seat) | 0);
    return send(ws, view(room, { spec }));
  }
  if (msg.id !== undefined) { // somebody by their id, wherever they are by now
    const i = room.seats.findIndex((s) => s.id === msg.id), j = room.specs.findIndex((s) => s.id === msg.id);
    if (i < 0 && j < 0) return err('They are already gone');
    if (i >= 0) msg.seat = i; else msg.spec = j;
  }
  if (spec) {
    const allowed = ['start', 'lobby', 'kick', 'addbot', 'rmbot', 'settings', 'crown', 'move', 'leave', 'sit', 'spectate'];
    if (!allowed.includes(msg.type)) return err('Spectators cannot play');
  }
  const free = (ws: WebSocket | null) => { if (ws) conns.set(ws, {}); };
  const memberAt = (m: { seat?: unknown; spec?: unknown }) =>
    m.spec !== undefined ? room.specs[Number(m.spec)] : m.seat !== undefined ? room.seats[Number(m.seat)] : undefined;
  /** Table <-> bench moves keep the member's token and connection. */
  const toBench = (i: number) => {
    const [m] = room.seats.splice(i, 1);
    const sp: Spec = { id: m!.id, name: m!.name, color: m!.color, token: m!.token, ws: m!.ws, assist: m!.assist, cam: 0 };
    room.specs.push(sp);
    if (sp.ws) { const c = conns.get(sp.ws)!; c.spec = sp; c.seat = undefined; }
    reindex();
  };
  const toTable = (sp: Spec) => {
    room.specs.splice(room.specs.indexOf(sp), 1);
    room.seats.push({ id: sp.id, name: sp.name, color: freeColor(room, sp.color), token: sp.token, ws: sp.ws, assist: sp.assist });
    if (sp.ws) { const c = conns.get(sp.ws)!; c.spec = undefined; c.seat = room.seats.length - 1; }
  };
  const seatWaiting = () => waiting(room).forEach((sp) => { if (room.seats.length < room.settings.maxPlayers) toTable(sp); else sp.next = false; });
  if (msg.type === 'votekick') { // any player, mid-game, against an offline or AFK player; starting it counts as a yes
    const t = Number(msg.seat), target = room.seats[t];
    if (!room.game || !target || t === seat) return err('Not allowed');
    const why = kickWhy(room, t);
    if (!why) return err('Only offline or AFK players can be voted out');
    if (room.vote) {
      if (room.vote.token !== target.token) return err('Another vote is running');
      room.vote.no.delete(myToken); room.vote.yes.add(myToken);
      return broadcast(room);
    }
    room.vote = { token: target.token, name: target.name, why, yes: new Set([myToken]), no: new Set(), ends: Date.now() + VOTE_MS };
    postChat(room, sysMsg(`${room.seats[seat!]!.name} started a vote to kick ${target.name} (${why === 'afk' ? 'AFK' : 'offline'}).`));
    return broadcast(room);
  }
  if (msg.type === 'vote') {
    const v = room.vote;
    if (!v) return err('No vote running');
    if (v.token === myToken) return err('You cannot vote on yourself');
    const yes = msg.yes === true;
    (yes ? v.no : v.yes).delete(myToken); (yes ? v.yes : v.no).add(myToken);
    return broadcast(room);
  }
  if (msg.type === 'sit') { // spectator -> player: now in the lobby, with the next round when one has just ended
    if (!spec || spec.next || (room.game && room.game.phase !== 'finished')) return err('Not allowed');
    if (isFull(room)) return err('All seats are taken: the table is full');
    if (room.game) { spec.next = true; postChat(room, sysMsg(`${spec.name} plays the next round.`)); } else toTable(spec);
    return broadcast(room);
  }
  if (msg.type === 'spectate') { // player -> spectator (lobby only), or no longer waiting for the next round
    if (spec?.next) { spec.next = false; return broadcast(room); }
    if (spec || room.game || seat === undefined) return err('Not allowed');
    toBench(seat);
    return broadcast(room);
  }
  if (msg.type === 'move') { // host seats a spectator or benches a player (lobby only)
    if (!isHost || room.game) return err('Not allowed');
    const m = memberAt(msg);
    if (!m) return err('Bad target');
    if (msg.spec !== undefined) {
      if (room.seats.length >= room.settings.maxPlayers) return err('Table is full');
      toTable(m as Spec);
    } else {
      if ((m as Seat).bot) return err('Bots only play');
      toBench(Number(msg.seat));
    }
    return broadcast(room);
  }
  if (msg.type === 'crown') { // hand the host role to somebody else
    const m = memberAt(msg);
    if (!isHost || !m || (m as Seat).bot || m.token === myToken) return err('Not allowed');
    room.hostToken = m.token;
    return broadcast(room);
  }
  if (msg.type === 'leave') {
    const humans = [...room.seats.filter((x) => !x.bot), ...room.specs].filter((x) => x.token !== myToken);
    if (isHost) {
      if (msg.close || !humans.length) { send(ws, { type: 'left' }); conns.set(ws, {}); return closeRoom(room, ws); }
      const named = memberAt(msg);
      const heir = named && !(named as Seat).bot && named.token !== myToken ? named
        : humans.find((x) => x.ws && room.seats.includes(x as Seat)) ?? humans.find((x) => x.ws) ?? humans[0]!;
      room.hostToken = heir.token;
    }
    if (spec) room.specs.splice(room.specs.indexOf(spec), 1);
    else if (room.game) { postChat(room, sysMsg(`${room.seats[seat!]!.name} left, a bot plays on.`)); toBot(room, seat!); }
    else { const [gone] = room.seats.splice(seat!, 1); reindex(); postChat(room, sysMsg(`${gone!.name} left.`)); }
    send(ws, { type: 'left' });
    free(ws);
    return broadcast(room);
  }
  if (msg.type === 'settings') { // host edits the room, lobby only
    if (!isHost) return err('Only the host can change the settings');
    if (room.game) return err('Settings are locked once a game has started');
    const st = room.settings, p = msg.patch ?? {};
    if (p.maxPlayers !== undefined) {
      const n = Math.floor(Number(p.maxPlayers));
      if (!(n >= E.MIN_PLAYERS && n <= E.MAX_PLAYERS)) return err('Bad player limit');
      if (n < room.seats.length) return err(`Free a seat first: ${room.seats.length} are seated`);
      st.maxPlayers = n;
    }
    if (p.decks !== undefined) {
      const d = Math.floor(Number(p.decks));
      if (!(d >= 0 && d <= 4)) return err('Bad deck count');
      st.decks = d;
    }
    if (p.speed === 1 || p.speed === 2) st.speed = p.speed;
    if (p.preset === 'classic' || p.preset === 'ahif') st.rules = { ...(p.preset === 'classic' ? E.CLASSIC : E.AHIF), difficulty: st.rules.difficulty, shot: st.rules.shot };
    if (p.rules && typeof p.rules === 'object') st.rules = E.normalizeRules({ ...st.rules, ...p.rules });
    return broadcast(room);
  }

  const apply = (r: E.Result) => {
    if (!r.ok) return err(r.error);
    const before = room.game;
    room.game = r.state;
    room.seats[seat!]!.lastAct = Date.now();
    if (before) moved(room, before, seat!, msg);
  };

  switch (msg.type) {
    case 'start': {
      if (room.game && room.game.phase !== 'finished') return err('Already started');
      if (!mayDeal(room, myToken)) return err(room.game ? 'Whoever lost deals the next round' : 'Only the host can start');
      seatWaiting();
      if (room.seats.length < E.MIN_PLAYERS) return err('Need at least 2 players');
      // more people may have sat down since the host chose the decks: never deal from too few
      const decks = room.settings.decks && Math.max(room.settings.decks, E.minDecks(room.seats.length, room.settings.rules.jokers));
      room.game = E.newGame(room.seats.map((s) => s.name), Math.random, decks || undefined, room.settings.rules);
      room.seats.forEach((s) => { s.lastAct = Date.now(); });
      room.thrower = null; room.drunk = [];
      const last = room.seats.find((s) => s.token === room.loser);
      const lines = [...(last ? [`${last.name} lost the last round`] : []), 'New round'].map((text): ChatMsg => ({ name: '', seat: -1, text, t: Date.now(), move: true }));
      lines.forEach((l) => keep(room, l));
      return broadcast(room, [{ t: 'deal' }], lines);
    }
    case 'lobby': // back to lobby after a game
      if (!isHost) return err('Only the host can do that');
      if (room.game?.phase !== 'finished') return err('Game is still running');
      room.game = null;
      seatWaiting();
      return broadcast(room);
    case 'kick': { // host removes a player (lobby only) or a spectator (any time)
      if (!isHost) return err('Not allowed');
      if (msg.spec !== undefined) {
        const [gone] = room.specs.splice(Number(msg.spec), 1);
        if (!gone || gone.token === room.hostToken) { if (gone) room.specs.push(gone); return err('Bad target'); }
        send(gone.ws, { type: 'kicked' });
        if (gone.ws) conns.set(gone.ws, {});
        return broadcast(room);
      }
      if (room.game) { // mid-game: a bot takes the seat, like leaving
        const t = Number(msg.seat), target = room.seats[t];
        if (!target || target.token === room.hostToken) return err('Bad seat');
        if (target.bot) return err('Bots only play');
        postChat(room, sysMsg(`${spec ? spec.name : room.seats[seat!]!.name} kicked ${target.name}. A bot takes their seat.`));
        toBot(room, t, 'You were removed. A bot has your seat now.');
        return broadcast(room);
      }
      const t = Number(msg.seat);
      if (!room.seats[t] || room.seats[t]!.token === room.hostToken) return err('Bad seat');
      const [gone] = room.seats.splice(t, 1);
      send(gone!.ws, { type: 'kicked' });
      reindex();
      if (gone!.ws) conns.set(gone!.ws, {});
      if (!gone!.bot) postChat(room, sysMsg(`${gone!.name} was removed.`));
      return broadcast(room);
    }
    case 'addbot': {
      if (!isHost || room.game) return err('Not allowed');
      if (room.seats.length >= room.settings.maxPlayers) return err('All seats are taken: the table is full');
      const used = new Set(room.seats.map((s) => s.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) ?? 'Bot' + room.seats.length;
      room.seats.push({ ...member(name, freeColor(room), null), bot: true });
      return broadcast(room);
    }
    case 'rmbot': { // removes the given bot, or the most recently added one
      if (!isHost || room.game) return err('Not allowed');
      let t = msg.seat === undefined ? -1 : Number(msg.seat);
      if (t < 0) for (let i = room.seats.length - 1; i >= 0; i--) if (room.seats[i]!.bot) { t = i; break; }
      if (!room.seats[t]?.bot) return err('No bot to remove');
      room.seats.splice(t, 1);
      reindex();
      return broadcast(room);
    }
    case 'swap':
      return apply(E.swap(room.game ?? ({} as E.State), seat!, Number(msg.handId), Number(msg.upId)));
    case 'ready':
      if (!room.game) return err('No game');
      return apply(E.setReady(room.game, seat!, msg.ready !== false));
    case 'play': {
      if (!room.game || !Array.isArray(msg.ids)) return err('Bad request');
      let ids: number[] = msg.ids.map(Number);
      const g = room.game, me = g.players[seat!]!, z = E.zoneOf(me);
      if (assistOf(room, seat!).stack && g.phase === 'playing' && z && z !== 'down') { // throw the whole rank at once
        const cards = ids.map((id) => me[z].find((c) => c.id === id));
        if (cards.length && cards.every((c) => c && c.rank === cards[0]!.rank)) ids = me[z].filter((c) => c.rank === cards[0]!.rank).map((c) => c.id);
      }
      msg.ids = ids; // events are derived from what was actually played
      return apply(E.play(g, seat!, ids));
    }
    case 'pickup':
      if (!room.game) return err('No game');
      return apply(E.pickup(room.game, seat!));
    case 'joker':
      if (!room.game) return err('No game');
      return apply(E.jokerTarget(room.game, seat!, Number(msg.target)));
    case 'parry':
      if (!room.game) return err('No game');
      return apply(E.parry(room.game, seat!));
    case 'accept':
      if (!room.game) return err('No game');
      return apply(E.acceptJoker(room.game, seat!));
    default:
      return err('Unknown message');
  }
}

wss.on('connection', (ws) => {
  conns.set(ws, {});
  ws.on('message', (data) => {
    let msg: any;
    try { msg = JSON.parse(String(data)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    try { handle(ws, msg); } catch (e) { console.error(e); send(ws, { type: 'error', msg: 'Server error' }); }
  });
  ws.on('close', () => {
    const { room, seat, spec, door } = conns.get(ws) ?? {};
    door?.door.delete(ws);
    if (!room) return;
    const s = spec ?? (seat === undefined ? undefined : room.seats[seat]);
    if (!s || s.ws !== ws) return;
    s.ws = null;
    if (!spec) {
      const gone = s as Seat;
      gone.offSince = Date.now();
      setTimeout(() => {
        if (gone.ws || gone.bot || gone.missed || !room.game || room.game.phase === 'finished' || !room.seats.includes(gone) || !rooms.has(room.code)) return;
        gone.missed = true;
        postChat(room, sysMsg(`${gone.name} is offline.`));
      }, GRACE_MS).unref();
    }
    broadcast(room);
  });
  ws.on('error', () => {});
});

// Keepalive pings (phones/proxies) and stale room cleanup.
setInterval(() => {
  for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.ping();
  const now = Date.now();
  for (const [code, r] of rooms)
    if (now - r.lastActive > 6 * 3600_000 && r.seats.every((s) => !s.ws) && r.specs.every((s) => !s.ws)) { clearTimeout(r.botTimer); clearTimeout(r.afkTimer); rooms.delete(code); }
}, 25_000);

server.listen(PORT, () => console.log(`Shithead server on http://localhost:${PORT}`));
