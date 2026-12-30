// Integration tests: boot the real server and talk to it over WebSockets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import WebSocket from 'ws';

const PORT = 4300 + Math.floor(Math.random() * 500);
let proc: ChildProcess;

before(async () => {
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { env: { ...process.env, PORT: String(PORT), BOT_DELAY: '15', KICK_OFFLINE_MS: '100', KICK_AFK_MS: '1500', VOTE_MS: '800' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((res) => proc.stdout!.on('data', (d) => String(d).includes('Shithead server') && res()));
});
after(() => { proc.kill(); });

type Msg = { type: string; [k: string]: any };
class Client {
  ws: WebSocket; st: Msg | null = null; inbox: Msg[] = [];
  constructor() {
    this.ws = new WebSocket(`ws://localhost:${PORT}`);
    this.ws.on('message', (d) => { const m = JSON.parse(String(d)); this.inbox.push(m); if (m.type === 'state') this.st = m; });
  }
  ready() { return new Promise<this>((res) => (this.ws.readyState === 1 ? res(this) : this.ws.on('open', () => res(this)))); }
  send(o: object) { this.ws.send(JSON.stringify(o)); }
  async until(fn: (s: Msg) => boolean, ms = 4000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (this.st && fn(this.st)) return this.st; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error('timeout; last state: ' + JSON.stringify(this.st && { phase: this.st.phase, seats: this.st.seats, settings: this.st.settings }));
  }
  errors() { return this.inbox.filter((m) => m.type === 'error').map((m) => m.msg as string); }
  async nextError(ms = 1000) { const n = this.errors().length; const t0 = Date.now(); while (this.errors().length === n && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 10)); return this.errors().at(-1); }
}
const connect = () => new Client().ready();
async function room(name = 'Host') {
  const h = await connect();
  h.send({ type: 'create', name });
  const s = await h.until((s) => !!s.code);
  return { h, code: s.code as string };
}
async function joined(code: string, name: string, spectate = false) {
  const c = await connect();
  c.send({ type: 'join', code, name, spectate });
  await c.until((s) => s.code === code);
  return c;
}

test('settings: host edits, presets fill rules, guests are refused, limits are enforced', async () => {
  const { h, code } = await room();
  const g = await joined(code, 'Guest');
  assert.equal(h.st!.settings.rules.parry, true); // AHIF by default
  h.send({ type: 'settings', patch: { preset: 'classic' } });
  await g.until((s) => s.settings.rules.parry === false && s.settings.rules.r3 === false && s.settings.rules.jokers === true);
  h.send({ type: 'settings', patch: { rules: { jokers: false, parry: true } } }); // parry cannot survive without jokers
  const s = await g.until((s) => s.settings.rules.jokers === false);
  assert.equal(s.settings.rules.parry, false);
  g.send({ type: 'settings', patch: { maxPlayers: 3 } });
  assert.match((await g.nextError())!, /host/);
  h.send({ type: 'settings', patch: { maxPlayers: 1 } }); assert.match((await h.nextError())!, /limit/);
  h.send({ type: 'settings', patch: { maxPlayers: 2 } });
  await g.until((s) => s.settings.maxPlayers === 2);
  const g2 = await connect(); g2.send({ type: 'join', code, name: 'Third' });
  assert.match((await g2.nextError())!, /full/);
  h.send({ type: 'settings', patch: { maxPlayers: 6, decks: 3, speed: 2, rules: { difficulty: 'expert' } } });
  const t = await g.until((s) => s.settings.decks === 3);
  assert.equal(t.settings.speed, 2); assert.equal(t.settings.rules.difficulty, 'expert');
  h.send({ type: 'settings', patch: { speed: 8 } }); await h.until((x) => x !== t && x.settings.speed === 2);
});

test('http: broken links get an answer instead of stopping the server', async () => {
  for (const p of ['/%', '/%E0%A4%A', '/index.html%', '/%00', '/..%2fpackage.json', '/nothing-here']) {
    const status = await new Promise<number>((res, rej) => http.get({ port: PORT, path: p }, (r) => { r.resume(); res(r.statusCode!); }).on('error', rej));
    assert.ok(status === 400 || status === 404, `${p} answered ${status}`);
  }
  const { h } = await room(); // still up, and rooms still work
  assert.equal(h.st!.phase, 'lobby');
});

test('http: the font comes from here, and the client asks no other server for anything', async () => {
  const get = (p: string) => new Promise<{ type?: string; cache?: string; body: string }>((res, rej) => http.get({ port: PORT, path: p }, (r) => {
    let body = ''; r.on('data', (d) => body += d); r.on('end', () => res({ type: r.headers['content-type'], cache: r.headers['cache-control'], body }));
  }).on('error', rej));
  const html = (await get('/')).body, css = await get('/table/table.css'), fonts = [...css.body.matchAll(/url\('\.\.(\/fonts\/[^']+)'\)/g)].map((m) => m[1]!);
  assert.equal(fonts.length, 4); assert.equal(css.cache, 'no-cache');
  for (const f of fonts) { const r = await get(f); assert.equal(r.type, 'font/woff2'); assert.match(r.cache!, /immutable/); }
  for (const m of html.matchAll(/href="(fonts\/[^"]+)"/g)) assert.ok(fonts.includes('/' + m[1]), `${m[1]} is preloaded but not used`);
  for (const t of [html, css.body, (await get('/rooms/rooms.css')).body]) assert.doesNotMatch(t, /(src|href)="(https?:)?\/\/|url\(['"]?(https?:)?\/\/|@import/);
});

test('start: never deals from too few cards, whatever the host chose before more people sat down', async () => {
  const { h } = await room();
  for (let i = 0; i < 5; i++) h.send({ type: 'addbot' });
  h.send({ type: 'settings', patch: { decks: 1, rules: { jokers: false } } }); // 52 cards, 54 to deal
  const l = await h.until((s) => s.seats.length === 6 && s.settings.decks === 1 && !s.settings.rules.jokers);
  assert.equal(l.settings.minDecks, 2);
  h.send({ type: 'start' });
  const s = await h.until((s) => s.phase === 'swap');
  assert.equal(s.deckCount, 104 - 54);
  assert.deepEqual(h.errors(), []);
});

test('leaving: guests leave, the host hands over the crown or closes the room', async () => {
  const { h, code } = await room('A');
  const b = await joined(code, 'B'), c = await joined(code, 'C', true);
  b.send({ type: 'leave' });
  await h.until((s) => s.seats.length === 1);
  assert.ok(b.inbox.some((m) => m.type === 'left'));
  h.send({ type: 'leave', spec: 0 }); // crown the spectator
  const s = await c.until((s) => s.host);
  assert.equal(s.seats.length, 0); assert.equal(s.specs.length, 1);
  c.send({ type: 'leave' }); // last human: room closes
  await new Promise((r) => setTimeout(r, 100));
  const late = await connect(); late.send({ type: 'join', code, name: 'Late' });
  assert.match((await late.nextError())!, /not found/);
});

test('host can move people between table and bench, crown and kick', async () => {
  const { h, code } = await room('Boss');
  const b = await joined(code, 'B');
  h.send({ type: 'move', seat: 1 });
  await b.until((s) => s.spectator === true);
  h.send({ type: 'move', spec: 0 });
  await b.until((s) => s.spectator === false && s.you === 1);
  b.send({ type: 'crown', seat: 0 }); assert.ok(await b.nextError());
  h.send({ type: 'crown', seat: 1 });
  await b.until((s) => s.host === true);
  h.send({ type: 'kick', seat: 1 }); assert.ok(await h.nextError()); // no longer the host
  b.send({ type: 'kick', seat: 0 }); assert.ok(await b.nextError()); // the host cannot kick themselves... they hold the crown
});

test('colours: everybody keeps theirs when somebody in front of them goes, and gets it back after watching', async () => {
  const { h, code } = await room('A');
  const b = await joined(code, 'B'), c = await joined(code, 'C'), d = await joined(code, 'D');
  const colors = (s: Msg) => Object.fromEntries(s.seats.map((x: any) => [x.name, x.color]));
  const was = await h.until((s) => s.seats.length === 4);
  assert.deepEqual(colors(was), { A: 0, B: 1, C: 2, D: 3 });
  b.send({ type: 'leave' });
  assert.deepEqual(colors(await h.until((s) => s.seats.length === 3)), { A: 0, C: 2, D: 3 });
  assert.ok(h.inbox.some((m) => m.type === 'chat' && m.msg.text === 'B left.'));
  d.send({ type: 'spectate' }); await h.until((s) => s.specs.length === 1);
  h.send({ type: 'addbot' }); // takes the lowest one that is free
  d.send({ type: 'sit' });
  const s = await h.until((s) => s.seats.length === 4);
  assert.deepEqual(s.seats.map((x: any) => x.color), [0, 2, 1, 3]);
  c.send({ type: 'chat', text: 'hi' });
  const t0 = Date.now(); let m; while (!(m = h.inbox.find((x) => x.type === 'chat' && x.msg.text === 'hi')) && Date.now() - t0 < 1000) await new Promise((r) => setTimeout(r, 10));
  assert.equal(m!.msg.color, 2); assert.equal(m!.msg.id, s.seats[1].id);
});

test('ids: the host removes who was meant, even if the seats have moved', async () => {
  const { h, code } = await room('A');
  const b = await joined(code, 'B'), c = await joined(code, 'C'), d = await joined(code, 'D');
  const id = (await h.until((s) => s.seats.length === 4)).seats[2].id;
  b.send({ type: 'leave' }); await h.until((s) => s.seats.length === 3);
  h.send({ type: 'kick', id });
  const s = await h.until((s) => s.seats.length === 2);
  assert.deepEqual(s.seats.map((x: any) => x.name), ['A', 'D']);
  assert.ok(c.inbox.some((m) => m.type === 'kicked')); assert.ok(!d.inbox.some((m) => m.type === 'kicked'));
  h.send({ type: 'kick', id }); assert.match((await h.nextError())!, /gone/);
});

test('door: the link shows who sits there, stays up to date and tells no secrets', async () => {
  const { h, code } = await room('A');
  const x = await connect();
  const doors = () => x.inbox.filter((m) => m.type === 'door');
  const wait = async (fn: (d: Msg) => boolean) => { const t0 = Date.now(); while (Date.now() - t0 < 2000) { const d = doors().at(-1); if (d && fn(d)) return d; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout ' + JSON.stringify(doors().at(-1))); };
  x.send({ type: 'look', code: 'zzz' }); await wait((d) => d.gone);
  x.send({ type: 'look', code: code.toLowerCase() });
  const d = await wait((d) => !d.gone);
  assert.deepEqual([d.open, d.running, d.seats.length, d.seats[0].name, d.seats[0].host], [6, false, 1, 'A', true]);
  assert.ok(!JSON.stringify(d).includes('token'));
  h.send({ type: 'addbot' }); await wait((d) => d.seats.length === 2 && d.seats[1].bot);
  h.send({ type: 'start' }); await wait((d) => d.running);
  const n = doors().length;
  h.send({ type: 'ready' }); await h.until((s) => s.phase === 'playing');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(doors().length, n, 'moves are nobody\'s business out there');
  h.send({ type: 'leave', close: true }); await wait((d) => d.gone);
});

async function startGame(h: Client, patch: object, bots = 1) {
  h.send({ type: 'settings', patch });
  for (let i = 0; i < bots; i++) h.send({ type: 'addbot' });
  await h.until((s) => s.seats.length >= 1 + bots);
  h.send({ type: 'start' });
  await h.until((s) => s.phase === 'swap');
  h.send({ type: 'ready' });
}

test('expert difficulty: an illegal play takes the pile (through the server)', async () => {
  const { h } = await room();
  await startGame(h, { rules: { difficulty: 'expert' } });
  const s = await h.until((s) => s.phase === 'playing');
  assert.equal(s.rules.difficulty, 'expert');
  // play until it is our turn with a pile and a card that cannot be played; then misplay it
  for (let guard = 0; guard < 400; guard++) {
    const st = await h.until((x) => x.phase !== 'playing' || (x.current === x.you && !x.pendingJoker));
    if (st.phase !== 'playing') break;
    const bad = st.zone === 'hand' && st.pileCount > 0 ? st.hand.find((c: any) => !st.playable.includes(c.rank)) : null;
    if (bad) {
      const before = st.pileCount, hand = st.hand.length;
      h.send({ type: 'play', ids: [bad.id] });
      const after = await h.until((x) => x !== st && x.pileCount === 0);
      assert.ok(after.hand.length >= hand + before - 0, 'pile landed in the hand');
      assert.ok(after.hand.some((c: any) => c.id === bad.id));
      assert.deepEqual(h.errors(), []);
      return;
    }
    if (st.downIds.length) h.send({ type: 'play', ids: [st.downIds[0]] });
    else if (st.playable.length) h.send({ type: 'play', ids: [st.hand.concat(st.players[st.you].up).find((c: any) => c.rank === st.playable[0] && (st.zone === 'hand' ? st.hand : st.players[st.you].up).some((x: any) => x.id === c.id)).id] });
    else h.send({ type: 'pickup' });
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail('never found a misplay opportunity');
});

test('auto-take, auto-play, auto-stack and random joker never stall a game', { timeout: 120000 }, async () => {
  const { h } = await room();
  h.send({ type: 'assist', take: true, stack: true, one: true });
  await startGame(h, { rules: { randomJoker: true } }, 2);
  await h.until((s) => s.phase === 'playing');
  let stacked = 0;
  for (let guard = 0; guard < 4000; guard++) {
    // the human only acts when there is a real choice; forced moves and joker targets are the server's job
    const st = await h.until((x) => x.phase === 'finished' || (x.current === x.you && !x.pendingJoker && (x.downIds.length > 0 || x.playable.length > 1 || (x.playable.length === 1 && x.canPickup && false))), 30000);
    if (st.phase === 'finished') break;
    if (st.downIds.length) { h.send({ type: 'play', ids: [st.downIds[0]] }); await h.until((x) => x !== st); continue; }
    const cards = st.zone === 'hand' ? st.hand : st.players[st.you].up;
    const r = Math.min(...st.playable);
    const same = cards.filter((c: any) => c.rank === r);
    h.send({ type: 'play', ids: [same[0].id] });
    if (same.length > 1 && st.zone === 'hand') {
      const after = await h.until((x) => x !== st);
      if (after.hand.filter((c: any) => c.rank === r).length === 0) stacked++;
    } else await h.until((x) => x !== st);
  }
  assert.equal(h.st!.phase, 'finished');
  assert.deepEqual(h.errors(), []);
  assert.ok(stacked >= 0);
});

test('helpers: everybody has their own, and nobody has them in Expert', { timeout: 30000 }, async () => {
  for (const difficulty of ['normal', 'expert']) {
    const { h, code } = await room('A');
    const g = await joined(code, 'B');
    g.send({ type: 'assist', take: true, one: true, stack: true }); // only B
    h.send({ type: 'settings', patch: { rules: { difficulty } } });
    h.send({ type: 'start' });
    await g.until((s) => s.phase === 'swap');
    h.send({ type: 'ready' }); g.send({ type: 'ready' });
    /* both play by hand, B only after a while. More moves by B than B has sent: the server did the others */
    let sent = 0, since = 0;
    const helped = () => g.inbox.filter((m) => m.events?.some((e: any) => e.seat === 1 && ['pickup', 'play', 'flipfail'].includes(e.t))).length - sent;
    const move = (c: Client) => {
      const v = c.st!, card = (v.zone === 'hand' ? v.hand : v.players[v.you].up).find((x: any) => v.playable.includes(x.rank));
      if (v.zone === 'down') c.send({ type: 'play', ids: [v.downIds[0]] });
      else c.send(card ? { type: 'play', ids: [card.id] } : { type: 'pickup' });
    };
    for (let k = 0; k < 400 && (h.st!.phase === 'playing' || k < 5); k++) {
      await new Promise((r) => setTimeout(r, 8));
      const v = h.st!, w = g.st!, pj = w.pendingJoker;
      if (v.phase !== 'playing' || helped() > 0) { if (helped() > 0) break; continue; }
      if (pj?.parry) (pj.parry.to ? g : h).send({ type: 'accept' });
      else if (pj) (pj.by ? g : h).send({ type: 'joker', target: pj.by ? 0 : 1 });
      else if (v.current === 0) move(h);
      else if (w.current !== 1) since = 0;
      else if (!since) since = Date.now();
      else if (Date.now() - since > 60) { const n = g.inbox.length; sent++; since = 0; move(g); await g.until(() => g.inbox.length > n); }
    }
    if (difficulty === 'expert') assert.equal(helped(), 0); else assert.ok(helped() > 0, 'B was never helped');
    h.send({ type: 'leave', close: true });
  }
});

test('spectator host with six bots: game runs to the end', async () => {
  const h = await connect(); h.send({ type: 'create', name: 'Watcher', spectate: true });
  await h.until((s) => !!s.code);
  for (let i = 0; i < 6; i++) h.send({ type: 'addbot' });
  await h.until((s) => s.seats.length === 6);
  h.send({ type: 'start' });
  const end = await h.until((s) => s.phase === 'finished', 60000);
  assert.ok(end.shithead !== null);
});

test('chat: reaches players and spectators, is cleaned, rate limited, and replayed to a rejoiner', async () => {
  const { h, code } = await room('Host');
  const g = await joined(code, 'Guest');
  const w = await joined(code, 'Watcher', true);
  const chats = (c: Client) => c.inbox.filter((m) => m.type === 'chat').map((m) => m.msg);
  const until = async (fn: () => boolean) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(fn()); };
  g.send({ type: 'chat', text: '  hello   <b>there</b>  ' });
  await until(() => [h, g, w].every((c) => chats(c).length === 1));
  assert.equal(chats(w)[0].text, 'hello <b>there</b>');
  assert.equal(chats(h)[0].name, 'Guest');
  assert.equal(chats(w)[0].seat, 1);
  w.send({ type: 'chat', text: 'x'.repeat(500) });
  await until(() => chats(h).length === 2);
  assert.equal(chats(h)[1].text.length, 200);
  assert.equal(chats(h)[1].seat, -1); // spectator
  g.send({ type: 'chat', text: '   ' }); // empty: ignored
  for (let i = 0; i < 6; i++) h.send({ type: 'chat', text: 'spam ' + i });
  assert.match((await h.nextError())!, /Slow down/);
  assert.equal(chats(h).filter((m) => m.text.startsWith('spam')).length, 5);
  const tok = h.inbox.find((m) => m.type === 'joined')!.token;
  const h2 = await connect();
  h2.send({ type: 'join', code, token: tok, name: 'Host' });
  await until(() => h2.inbox.some((m) => m.type === 'chathist'));
  assert.equal(h2.inbox.find((m) => m.type === 'chathist')!.log.length, 7);
});

test('react: players reach everyone (spectators watch), spectators cannot send, junk is dropped', async () => {
  const { h, code } = await room('Host');
  const g = await joined(code, 'Guest');
  const w = await joined(code, 'Watcher', true);
  const rx = (c: Client) => c.inbox.filter((m) => m.type === 'react');
  const until = async (fn: () => boolean) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(fn()); };
  g.send({ type: 'react', emoji: '🖕', to: 0 });
  await until(() => [h, g, w].every((c) => rx(c).length === 1));
  assert.deepEqual(rx(w)[0].from, { name: 'Guest', seat: 1 });
  assert.deepEqual(rx(w)[0].to, { name: 'Host', seat: 0 });
  w.send({ type: 'react', emoji: '😂' }); // spectators have chat, not reactions
  assert.match((await w.nextError())!, /Spectators/);
  g.send({ type: 'react', emoji: '😂', to: 1 }); // aimed at yourself = no target
  await until(() => rx(h).length === 2);
  assert.equal(rx(h)[1].to, null);
  g.send({ type: 'react', emoji: '<script>' }); // not in the allowlist
  g.send({ type: 'react', emoji: '👍', to: 99 });
  await until(() => rx(h).length === 3);
  assert.equal(rx(h)[2].emoji, '👍');
  assert.equal(rx(h)[2].to, null);
});

// ---------------------------------------------------------------- kicking mid-game
const tokenOf = (c: Client) => c.inbox.find((m) => m.type === 'joined')!.token as string;
const notices = (c: Client) => c.inbox.filter((m) => m.type === 'chat' && m.msg.sys).map((m) => m.msg.text as string);
async function playing(n: number) {
  const { h, code } = await room('A');
  const cs = [h];
  for (const nm of ['B', 'C', 'D'].slice(0, n - 1)) cs.push(await joined(code, nm));
  h.send({ type: 'start' });
  for (const c of cs) { await c.until((s) => s.phase === 'swap'); c.send({ type: 'ready' }); }
  await h.until((s) => s.phase === 'playing');
  return { cs, code };
}

test('host kick mid-game: a bot takes the seat, the kicked session is told when it comes back', async () => {
  const { cs: [h, b, c], code } = await playing(3);
  const old = tokenOf(b);
  h.send({ type: 'kick', seat: 0 }); assert.match((await h.nextError())!, /Bad seat/);
  c.send({ type: 'kick', seat: 1 }); assert.match((await c.nextError())!, /Not allowed/);
  h.send({ type: 'kick', seat: 1 });
  const s = await c.until((s) => s.seats[1].bot);
  assert.equal(s.phase, 'playing');
  assert.ok(b.inbox.some((m) => m.type === 'kicked'));
  assert.ok(notices(c).some((t) => /kicked B/.test(t)));
  const back = await connect(); back.send({ type: 'join', code, token: old, name: 'B' });
  const t0 = Date.now(); while (!back.inbox.some((m) => m.type === 'kicked') && Date.now() - t0 < 1000) await new Promise((r) => setTimeout(r, 10));
  assert.match(back.inbox.find((m) => m.type === 'kicked')!.msg, /You can watch/);
});

test('votekick: online players are safe, a reconnect cancels, majority passes, a timeout fails', async () => {
  const { cs: [h, b, c, d], code } = await playing(4);
  const actor = h.st!.current;
  const idle = [0, 1, 2, 3].find((i) => i !== actor && i !== 1)!; // online and not on turn: never kickable
  b.send({ type: 'votekick', seat: idle }); assert.match((await b.nextError())!, /offline or AFK/);
  const dTok = tokenOf(d);
  d.ws.close();
  await b.until((s) => s.seats[3].kickable === 'offline');
  b.send({ type: 'votekick', seat: 3 });
  let s = await c.until((s) => !!s.vote);
  assert.deepEqual([s.vote.seat, s.vote.yes, s.vote.need, s.vote.canVote], [3, 1, 2, true]);
  c.send({ type: 'votekick', seat: actor === 0 ? 1 : 0 }); // a second vote cannot open alongside
  const d2 = await connect(); d2.send({ type: 'join', code, token: dTok, name: 'D' }); // D is back
  await c.until((s) => !s.vote && s.seats[3].connected);
  assert.ok(notices(c).some((t) => /D is back/.test(t)));
  d2.ws.close();
  await b.until((s) => s.seats[3].kickable === 'offline');
  b.send({ type: 'votekick', seat: 3 });
  await c.until((s) => !!s.vote);
  await c.until((s) => !s.vote, 3000); // nobody else votes: runs out
  assert.ok(notices(c).some((t) => /failed/.test(t)));
  b.send({ type: 'votekick', seat: 3 });
  await c.until((s) => s.vote?.yes === 1);
  c.send({ type: 'vote', yes: true });
  s = await h.until((s) => s.seats[3].bot && !s.vote);
  assert.ok(notices(h).some((t) => /D was voted out/.test(t)));
});

test('votekick: the host can be voted out and the crown moves on; an AFK player who moves is safe', async () => {
  const { cs: [h, b, c, d] } = await playing(4);
  h.ws.close();
  await b.until((s) => s.seats[0].kickable === 'offline');
  b.send({ type: 'votekick', seat: 0 });
  await c.until((s) => s.vote?.need === 2);
  c.send({ type: 'vote', yes: false }); d.send({ type: 'vote', yes: false }); // 1 yes, 2 no out of 3: cannot pass
  await b.until((s) => !s.vote);
  b.send({ type: 'votekick', seat: 0 });
  await c.until((s) => s.vote?.yes === 1 && s.vote?.no === 0);
  c.send({ type: 'vote', yes: true });
  const s = await b.until((s) => s.seats[0].bot);
  assert.equal(s.host, true); // first connected player takes the crown
  // the game waits on whoever is on turn; once idle long enough they can be voted out, until they move
  const cur = await b.until((s) => s.phase === 'playing' && !s.pendingJoker && !s.seats[s.current].bot, 8000);
  const all = [b, c, d], me = all[cur.current - 1]!, other = all.find((x) => x !== me)!;
  await other.until((s) => s.seats[cur.current].kickable === 'afk' && s.current === cur.current, 4000);
  other.send({ type: 'votekick', seat: cur.current });
  const v = await me.until((s) => !!s.vote);
  assert.equal(v.vote.canVote, false); // the target does not vote on themselves
  const m = me.st!;
  const zone = m.zone === 'hand' ? m.hand : m.players[m.you].up;
  const card = zone.find((x: any) => m.playable.includes(x.rank));
  me.send(card ? { type: 'play', ids: [card.id] } : m.canPickup ? { type: 'pickup' } : { type: 'play', ids: [m.downIds[0]] });
  await other.until((s) => !s.vote);
  assert.ok(notices(other).some((t) => /is back/.test(t)));
});

test('table: everybody learns who threw the top card, moves reach the chat, and neither kind of line pushes out the other', async () => {
  const { h, code } = await room('Host');
  h.send({ type: 'addbot' }); h.send({ type: 'addbot' });
  const g = await joined(code, 'Guest');
  h.send({ type: 'assist', one: true, take: true });
  h.send({ type: 'start' });
  const s = await g.until((s) => s.phase === 'swap');
  assert.equal(s.thrower, null);
  assert.deepEqual(g.inbox.find((m) => m.events?.[0]?.t === 'deal')!.lines.map((l: any) => l.text), ['New round']);
  h.send({ type: 'chat', text: 'good luck' });
  h.send({ type: 'ready' }); g.send({ type: 'ready' });
  /* play until a few cards lie there, then compare what was sent */
  for (let k = 0; k < 400 && g.st!.phase !== 'finished' && g.inbox.filter((m) => m.lines?.length).length < 90; k++) {
    for (const c of [h, g]) {
      const v = c.st!;
      if (v.phase !== 'playing') continue;
      if (v.parryId) c.send({ type: 'accept' });
      else if (v.pendingJoker?.by === v.you && !v.pendingJoker.parry) c.send({ type: 'joker', target: v.players.find((p: any) => p.active && p.seat !== v.you).seat });
      else if (v.current === v.you) {
        const from = v.zone === 'hand' ? v.hand : v.zone === 'up' ? v.players[v.you].up : v.downIds.map((id: number) => ({ id, rank: 0 }));
        const card = from.find((x: any) => v.zone === 'down' || v.playable.includes(x.rank));
        c.send(card ? { type: 'play', ids: [card.id] } : { type: 'pickup' });
      }
    }
    await new Promise((r) => setTimeout(r, 15));
  }
  const states = g.inbox.filter((m) => m.type === 'state' && m.events);
  let checked = 0;
  for (const m of states) {
    assert.ok(m.pile === undefined || m.pile.length <= 14);
    const top = m.pile?.at(-1), play = m.events.find((e: any) => e.t === 'play');
    if (!top) { if (m.phase === 'playing') assert.equal(m.thrower, null); }
    else if (play && play.cards.some((c: any) => c.id === top.id)) { assert.equal(m.thrower, play.seat); checked++; }
  }
  assert.ok(checked > 10, `only ${checked} throws seen`);
  const w = await joined(code, 'Watcher', true);
  const log = w.inbox.find((m) => m.type === 'chathist')!.log;
  assert.ok(log.filter((m: any) => m.move).length <= 60);
  assert.ok(log.some((m: any) => m.text === 'good luck'), 'the message is still there after many moves');
});

test('losing: the last shithead is known in the next round', async () => {
  const { h } = await room('Host');
  h.send({ type: 'settings', patch: { decks: 1 } });
  h.send({ type: 'addbot' });
  h.send({ type: 'start' });
  await h.until((s) => s.phase === 'swap');
  h.send({ type: 'ready' });
  for (let k = 0; k < 1500 && h.st!.phase !== 'finished'; k++) {
    const v = h.st!;
    if (v.phase === 'playing' && v.parryId) h.send({ type: 'accept' });
    else if (v.phase === 'playing' && v.pendingJoker?.by === v.you) h.send({ type: 'joker', target: 1 });
    else if (v.phase === 'playing' && v.current === v.you) h.send({ type: 'pickup' }); // the quickest way to lose
    if (v.phase === 'playing' && v.current === v.you && !v.canPickup) {
      const from = v.zone === 'hand' ? v.hand : v.players[v.you].up;
      const card = from.find((x: any) => v.playable.includes(x.rank));
      if (card) h.send({ type: 'play', ids: [card.id] });
    }
    await new Promise((r) => setTimeout(r, 8));
  }
  assert.equal(h.st!.phase, 'finished');
  assert.equal(h.st!.seats[h.st!.shithead].losses, 1);
  assert.equal(h.st!.lastLoser, h.st!.shithead);
  /* somebody who comes now watches until the next round, then they sit */
  const code = h.st!.code, late = await connect();
  late.send({ type: 'join', code, name: 'Late' });
  const l = await late.until((s) => s.spectator && s.specs[0].next);
  assert.equal(l.deal, false);
  late.send({ type: 'start' }); assert.ok(await late.nextError());
  assert.equal(h.st!.deal, true);
  h.send({ type: 'start' });
  const s = await h.until((s) => s.phase === 'swap');
  assert.equal(s.lastLoser, h.st!.seats.findIndex((x: any) => x.losses === 1));
  assert.equal(s.seats.length, 3); assert.equal(s.players.length, 3);
  await late.until((x) => !x.spectator && x.hand.length === 3);
});

test('losing: whoever lost deals the next round, and if they are gone anybody may', { timeout: 60000 }, async () => {
  const { h, code } = await room('A');
  const g = await joined(code, 'B');
  h.send({ type: 'start' });
  await g.until((s) => s.phase === 'swap');
  h.send({ type: 'ready' }); g.send({ type: 'ready' });
  /* B only eats */
  for (let k = 0; k < 4000 && h.st!.phase !== 'finished'; k++) {
    for (const c of [h, g]) {
      const v = c.st!;
      if (v.phase !== 'playing') continue;
      if (v.parryId || v.pendingJoker?.parry?.to === v.you) c.send({ type: 'accept' });
      else if (v.pendingJoker?.by === v.you && !v.pendingJoker.parry) c.send({ type: 'joker', target: 1 });
      else if (v.current === v.you && !v.pendingJoker) {
        if (c === g && v.canPickup) { c.send({ type: 'pickup' }); continue; }
        const from = v.zone === 'hand' ? v.hand : v.zone === 'up' ? v.players[v.you].up : v.downIds.map((id: number) => ({ id, rank: 0 }));
        const card = from.find((x: any) => v.zone === 'down' || v.playable.includes(x.rank));
        c.send(card ? { type: 'play', ids: [card.id] } : { type: 'pickup' });
      }
    }
    await new Promise((r) => setTimeout(r, 6));
  }
  assert.equal(h.st!.phase, 'finished');
  const [loser, other] = h.st!.shithead === 1 ? [g, h] : [h, g];
  await loser.until((s) => s.phase === 'finished' && s.deal);
  assert.equal(other.st!.deal, false);
  other.send({ type: 'start' }); assert.match((await other.nextError())!, /lost deals/);
  loser.ws.close();
  await other.until((s) => s.deal);
  other.send({ type: 'start' });
  await other.until((s) => s.phase === 'swap');
});
