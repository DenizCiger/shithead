/* Shithead client: the game table. It takes the states from net.js, has the table drawn and played (table/), and turns taps, drags and keys into moves.
   The menus are net.js, the look of everything on the table is table/. */
import { EMOJI, voteCard } from './table/draw.js';
import { STAGE, PORT_H, DESK_W } from './table/place.js';
import { memory, remember, read, happened } from './table/read.js';
import { render, headAt } from './table/draw.js';
import { motion } from './table/motion.js';
import { talk } from './table/talk.js';

const $ = (q) => document.querySelector(q);
const table = $('#table'),
  stage = $('#s'),
  air = $('#air'),
  oops = $('#oops');

/* ---------------------------------------------------------------- settings and sound */
const SOUNDS = ['arcade', 'lethal', 'off'];
const S = { fx: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2, sfx: 'lethal', vol: 0.7, speed: 1 };
try {
  const saved = JSON.parse(localStorage.getItem('shitheadSettings') || 'null') || {};
  for (const k in S) if (typeof saved[k] === typeof S[k]) S[k] = saved[k];
} catch {}
S.fx = S.fx === 2 ? 2 : 1; // calm or full
const save = () => {
  try {
    localStorage.setItem('shitheadSettings', JSON.stringify(S));
  } catch {}
};
let ctx = null,
  engine = null,
  pack = null;
const packs = {};
function initAudio() {
  if (ctx) return; // browsers only allow sound after a tap or a key
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engine = SlamSfx.makeEngine(ctx, ctx.destination);
    engine.setVolume(S.vol);
    engine.setIntensity(S.fx);
    applySound();
  } catch (e) {
    console.error(e);
  }
}
function applySound(preview) {
  pack = engine && S.sfx !== 'off' ? (packs[S.sfx] ||= SlamSfx.buildPack(engine, S.sfx)) : null;
  if (!pack) return;
  pack.reset();
  if (preview) (snd('hit', 2), setTimeout(() => snd('raise', 1), 250));
}
const snd = (name, ...args) => {
  try {
    pack?.[name](...args);
  } catch (e) {
    console.error(e);
  }
};
/* the others sound from their seat, and a little quieter */
const from = (seat) => (!seat || !act.x ? null : { pan: ((headAt(act.x, seat)[0] - act.x.g.pile.cx) / act.x.g.pile.cx) * 0.7, opp: true });
const STING = { 2: 'two', 3: 'three', 7: 'seven', 11: 'jack' };
/** Every noise by name. Seats count from me, as on the picture. */
function sound(name, a, b) {
  if (name === 'hit') snd('hit', a, from(b));
  else if (name === 'sting') {
    const o = from(b);
    if (STING[a] && cur?.st.powers.includes(a)) snd(STING[a], { when: 0.06, pan: o ? o.pan : 0, opp: !!o });
  } else if (name === 'out') snd('out', a, from(b));
  else if (name === 'deal' || name === 'raise') snd(name, a, {});
  else if (name === 'block') snd('invalid');
  else if (['whoosh', 'take', 'four', 'eight', 'draw'].includes(name)) snd(name, from(a));
  else snd(name);
}
function applyLook() {
  act.set({ calm: S.fx === 1, rate: S.speed });
  engine?.setIntensity(S.fx);
}
function syncSettings() {
  document
    .querySelectorAll('#settings .seg')
    .forEach((seg) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(S[seg.dataset.k]) === b.dataset.v)));
  $('#vol').value = Math.round(S.vol * 100);
  $('#volv').textContent = Math.round(S.vol * 100) + '%';
}
const openSettings = () => {
  initAudio();
  syncSettings();
  $('#settings').classList.add('open');
};
const closeSettings = () => $('#settings').classList.remove('open');
const openRules = () => RulesUI.open(cur ? cur.v.rules : window.Net?.rules() || null);
function buildSettings() {
  const seg = (k, values, labels) =>
    $(`#settings .seg[data-k="${k}"]`).replaceChildren(
      ...values.map((v, i) => {
        const b = document.createElement('button');
        b.dataset.v = String(v);
        b.textContent = labels[i];
        return b;
      }),
    );
  seg('fx', [1, 2], ['CALM', 'FULL']);
  seg('speed', [1, 2, 4, 8], ['×1', '×2', '×4', '×8']);
  seg('sfx', SOUNDS, ['ARCADE', 'LETHAL', 'OFF']);
  $('#settings').addEventListener('click', (e) => {
    const b = e.target.closest('.seg button');
    if (!b) return void ((e.target.id === 'settings' || e.target.id === 'sclose') && closeSettings());
    const { k } = b.parentNode.dataset,
      { v } = b.dataset;
    if (k === 'speed') ((S.speed = +v), send({ type: 'speed', v: S.speed }));
    else if (k === 'fx') S.fx = +v;
    else ((S.sfx = v), initAudio(), applySound(true));
    applyLook();
    save();
    syncSettings();
  });
  $('#vol').addEventListener('input', (e) => {
    S.vol = e.target.value / 100;
    engine?.setVolume(S.vol);
    save();
    syncSettings();
  });
  $('#vol').addEventListener('change', () => {
    initAudio();
    snd('hit', 2);
  });
  $('#help').addEventListener('click', openRules);
  $('#gear').addEventListener('click', () => ($('#settings').classList.contains('open') ? closeSettings() : openSettings()));
  $('#rules').addEventListener('click', (e) => (e.target.id === 'rules' || e.target.id === 'rclose') && $('#rules').classList.remove('open'));
}

/* ---------------------------------------------------------------- the stage: the largest of the three pictures that fits */
const send = (m) => window.Net?.send(m);
let size = { vp: 'port', height: STAGE.port[1], k: 1, x: 0, y: 0 };
function fit() {
  const w = table.clientWidth || innerWidth,
    h = table.clientHeight || innerHeight,
    vp = w >= 900 && h >= 560 ? 'desk' : w > h ? 'land' : 'port',
    [W, H0] = STAGE[vp];
  let k = Math.min(w / W, h / H0),
    H = H0;
  if (vp === 'port') {
    H = Math.max(PORT_H[0], Math.min(PORT_H[1], Math.floor(h / (w / W))));
    k = Math.min(w / W, h / H);
  }
  const x = (w - W * k) / 2,
    y = (h - H * k) / 2;
  size = { vp, height: H, k, x, y };
  for (const el of [stage, air]) Object.assign(el.style, { width: W + 'px', height: H + 'px', transform: `translate(${x}px,${y}px) scale(${k})` });
  table.classList.remove('port', 'land', 'desk');
  table.classList.add(vp);
  chat.place(vp === 'desk', { left: x + DESK_W * k + 'px', top: 0, height: h / k + 'px', transform: `scale(${k})` });
  act.set({ bleed: [Math.ceil(x / k), Math.ceil(y / k)] });
  redraw();
}

/* ---------------------------------------------------------------- what this screen knows */
/* cur: the state on the table: { v: the server's view, st: what is drawn }. ui: what only I see */
let cur = null,
  mem = memory(),
  shown = false,
  busy = 0,
  hold = null,
  over = 0;
const fresh = () => ({ sel: [], picked: null, picker: null, sure: false, throwing: null, voteEnds: 0 });
let ui = { ...fresh(), offline: false };
let said = []; // everything that was said, so far
const act = motion({ root: stage, air, picture: (st) => render(st, size.vp, size.height), sound });
const chat = talk({ el: $('#talk'), say: (text) => send({ type: 'chat', text }), act: (id) => press(id), changed: () => patch() });
const SEATS = ['#da503c', '#5879ec', '#25c3be', '#fd7a0d', '#36cc6c', '#c39ef7'];
const written = (m) => ({ ...m, color: SEATS[Math.max(0, m.seat) % 6], mine: !!cur && !cur.v.spectator && m.seat === cur.v.you });

const state = (v = cur.v) => read(v, mem, { ...ui, log: said.slice(-4), unread: chat.unread });
/* draw again what is there: something of mine has changed, not the game */
function redraw(ev) {
  if (!cur || !shown) return;
  const st = state();
  cur.st = st;
  if (ev && !document.hidden) act.beat(ev, st);
  else act.draw(st);
  around();
}
function patch() {
  if (!cur || !shown || !act.x) return;
  act.patch({ ...cur.st, log: said.slice(-4), unread: chat.unread });
}
/* what belongs to the state but does not lie on the stage */
function around() {
  const { st } = cur,
    p = st.prompt;
  table.classList.toggle('choosing', !!st.victim);
  chat.now(
    st.my || !!st.victim || st.hit,
    st.hit ? 'A Joker for you' : !p || (st.level === 'expert' && st.my) ? '' : p.pre + (p.big || '') + (p.post || ''),
  );
  vote();
}
/* the seconds run without drawing anything else */
const left = () => Math.max(0, Math.ceil((ui.voteEnds - Date.now()) / 1000));
function vote() {
  const v = cur?.st.vote;
  if (v) v.left = left();
  chat.vote(v && size.vp === 'desk' ? voteCard(v, 276) : '');
}
setInterval(() => {
  if (!cur?.st.vote || !shown) return;
  table.querySelectorAll('.vs').forEach((e) => (e.textContent = left() + ' s'));
}, 500);

/* ---------------------------------------------------------------- the game moves on: one job per message, one after the other */
const jobs = [];
let running = false,
  skip = null,
  turnedOver = null;
const wait = (ms) =>
  new Promise((done) => {
    const t = setTimeout(done, ms);
    skip = () => {
      clearTimeout(t);
      done();
    };
  });
async function pump() {
  if (running) return;
  running = true;
  while (jobs.length) {
    while (hold?.moved) await new Promise((r) => (turnedOver = r)); // a card hangs on the finger
    const job = jobs.shift();
    if (!job) break;
    try {
      /* nobody looks, or we are far behind: the newest state is enough */
      const ms = next(job, document.hidden || jobs.length > 3);
      if (ms > 0) await wait(ms);
    } catch (e) {
      console.error(e);
    }
  }
  running = false;
}
let lines = []; // what is said when the card lies
let saying = 0;
function speak() {
  clearTimeout(saying);
  if (lines.length) chat.add(lines);
  lines = [];
}
function next({ v, events, news, ends }, quietly) {
  speak();
  const was = cur,
    first = !was || was.v.you !== v.you || was.v.spectator !== v.spectator || was.v.players.length !== v.players.length;
  busy = 0;
  if (first) ((mem = memory()), (ui = { ...ui, ...fresh() }));
  remember(mem, v, events);
  cur = { v, st: null };
  if (ends) ui.voteEnds = ends;
  lines = news.map(written);
  said.push(...lines);
  if (said.length > 160) said = said.slice(-120);
  /* what I had in my hand may be gone */
  const me = v.players[v.you],
    mine = v.zone === 'hand' ? v.hand : v.zone === 'up' ? me.up : [],
    turnMine = !v.spectator && v.phase === 'playing' && v.current === v.you && !v.pendingJoker;
  ui.sel = !turnMine
    ? []
    : v.zone === 'down'
      ? ui.sel.filter((i) => mem.down[v.you][i] !== null)
      : ui.sel.filter((id) => mine.some((c) => c.id === id));
  if (v.phase !== 'swap' || me.ready || ![...v.hand, ...me.up].some((c) => c.id === ui.picked)) ui.picked = null;
  if (v.pendingJoker || v.phase === 'finished') ui.picker = null;
  if (me.active) ui.throwing = null;
  ui.sure = false;
  const st = (cur.st = state()),
    rel = (i) => (i - v.you + v.players.length) % v.players.length;
  let ev = null;
  if (events.length && (!first || events[0].t === 'deal')) ev = happened(v, events, was?.st, st);
  if (!ev && !first) {
    const i = v.seats.findIndex((s, k) => s.bot && was.v.seats[k] && !was.v.seats[k].bot);
    if (i >= 0 && v.phase !== 'finished') ev = { e: 'leave', who: rel(i) };
    else if (v.phase === 'playing' && was.v.phase === 'playing' && was.st.turn !== st.turn) ev = { e: 'next' };
  }
  if (ev?.e === 'deal') (($('#fit').style.display = 'none'), document.body.classList.remove('ended'), pack?.reset());
  clearTimeout(over);
  let time = { free: 0, end: 0, land: 0 };
  if (!shown) return 0;
  if (ev && !quietly) time = act.beat(ev, st);
  else act.draw(st);
  around();
  if (time.land > 0) saying = setTimeout(speak, time.land);
  else speak();
  if (v.phase === 'finished') over = setTimeout(ending, quietly || !ev ? 0 : Math.max(time.free, 900 / S.speed) + 700 / S.speed);
  return time.free;
}

/* the ending keeps its old look until the other screens get theirs */
function ending() {
  if (!cur || cur.v.phase !== 'finished' || !shown) return;
  const { v } = cur,
    lost = !v.spectator && v.shithead === v.you,
    places = $('#places'),
    box = $('#fit');
  if (document.body.classList.contains('ended')) return;
  snd(lost ? 'lose' : 'win');
  $('#over').style.setProperty('--oc', lost ? '#ff2e88' : '#ffe600');
  $('#oh').textContent = lost ? 'SHITHEAD' : v.spectator ? 'GAME OVER' : 'SURVIVED';
  $('#os').textContent = lost
    ? 'LAST ONE HOLDING CARDS. THAT IS YOU.'
    : v.shithead == null
      ? ''
      : v.players[v.shithead].name.toUpperCase() + ' IS THE SHITHEAD';
  places.replaceChildren(
    ...[...v.finished, v.shithead]
      .filter((s) => s != null)
      .map((s, i, all) => {
        const d = document.createElement('div'),
          b = document.createElement('b'),
          last = i === all.length - 1 && s === v.shithead;
        d.className = last ? 'sh' : '';
        b.textContent = last ? '☠' : '#' + (i + 1);
        d.append(b, !v.spectator && s === v.you ? 'YOU' : v.players[s].name.toUpperCase());
        return d;
      }),
  );
  chat.show(false);
  document.body.classList.add('ended');
  box.style.display = 'block';
  host();
}
function host() {
  $('#again').textContent = cur.v.host ? 'REMATCH' : 'WAITING FOR HOST';
  $('#again').disabled = !cur.v.host;
  $('#tolobby').style.display = cur.v.host ? '' : 'none';
}
const scaleOver = () => ($('#fit').style.transform = `translate(-50%,-50%) scale(${Math.min(innerWidth / 1280, innerHeight / 720)})`);
$('#again').addEventListener('click', () => cur?.v.host && send({ type: 'start' }));
$('#tolobby').addEventListener('click', () => cur?.v.host && send({ type: 'lobby' }));

/* ---------------------------------------------------------------- moves */
const later = (m) => {
  busy = Date.now();
  send(m);
};
const waiting = () => busy && Date.now() - busy < 3000; // an answer that got lost does not lock the table
const zone = () =>
  cur.v.zone === 'hand'
    ? cur.v.hand
    : cur.v.zone === 'up'
      ? cur.st.players[0].up.filter(Boolean).map(([rank, suit, id]) => ({ rank, suit, id }))
      : [];
const cardOf = (id) => zone().find((c) => c.id === id);
let told = 0;
function refuse(text) {
  sound('block');
  act.hint();
  if (!text) return;
  oops.textContent = text;
  oops.classList.add('on');
  clearTimeout(told);
  told = setTimeout(() => oops.classList.remove('on'), 1800);
}
/* same rank, or 6s together with 7s */
function joins(c, others) {
  const ranks = new Set([...others, c].map((x) => x.rank));
  return ranks.size === 1 || (cur.v.rules.combo && ranks.size === 2 && ranks.has(6) && ranks.has(7));
}
function raise(...cards) {
  let now = ui.sel.map(cardOf).filter(Boolean);
  if (now.length && !joins(cards[0], now)) now = [];
  ui.sel = [...now, ...cards].map((c) => c.id);
}
function raiseAll(c) {
  const same = zone().filter((x) => x.rank === c.rank);
  ui.sel = same.map((x) => x.id);
  if (!cur.v.rules.combo || (c.rank !== 6 && c.rank !== 7)) return;
  const other = zone().filter((x) => x.rank === 13 - c.rank);
  if (other.length === same.length) ui.sel = inOrder([...same, ...other]).map((x) => x.id);
}
/* a 67 goes 6, 7, 6, 7 */
function inOrder(cards) {
  if (!cards.every((c) => c.rank === 6 || c.rank === 7)) return cards;
  const six = cards.filter((c) => c.rank === 6),
    seven = cards.filter((c) => c.rank === 7),
    out = [];
  for (let i = 0; i < Math.max(six.length, seven.length); i++) out.push(...[six[i], seven[i]].filter(Boolean));
  return out;
}
/* it bumps against the pile and comes back */
function bounce(ids, text) {
  ui.sel = [];
  redraw({ e: 'no', ids });
  if (text) refuse(text);
}
function doThrow() {
  if (!cur?.st.my || !ui.sel.length || waiting()) return;
  if (cur.v.zone === 'down') return later({ type: 'play', ids: [mem.down[cur.v.you][ui.sel[0]]] });
  const cards = inOrder(ui.sel.map(cardOf).filter(Boolean)),
    ids = cards.map((c) => c.id),
    six = cards.filter((c) => c.rank === 6).length,
    seven = cards.filter((c) => c.rank === 7).length;
  if (six && seven && six !== seven) return bounce(ids, '6 and 7 only go in pairs');
  if (cur.st.level !== 'expert' && !cur.v.playable.includes(cards[0].rank)) return bounce(ids);
  later({ type: 'play', ids });
}
function doEat() {
  if (!cur?.st.my || waiting()) return;
  if (cur.v.canPickup) later({ type: 'pickup' });
  else refuse();
}
const closePicker = () => {
  if (ui.picker == null) return false;
  ui.picker = null;
  ui.sure = false;
  return true;
};
/** A button on the table or in the chat. */
function press(id) {
  const { v, st } = cur,
    to = st.own === 'watch' ? v.you : ui.picker;
  if (id === 'help') openRules();
  else if (id === 'settings') openSettings();
  else if (id === 'chat') chat.show(true);
  else if (id === 'leave') window.Net.leave();
  else if (id === 'throw') doThrow();
  else if (id === 'eat') doEat();
  else if (id === 'ready') later({ type: 'ready' });
  else if (id === 'parry' || id === 'accept') waiting() || later({ type: id });
  else if (id === 'yes' || id === 'no') send({ type: 'vote', yes: id === 'yes' });
  else if (id === 'out' && to != null) {
    if (!v.host) (send({ type: 'votekick', seat: to }), closePicker());
    else if (ui.sure) (send({ type: 'kick', seat: to }), closePicker(), (ui.sure = false));
    else ui.sure = true;
    redraw();
  }
}
function throwEmoji(i, abs) {
  send({ type: 'react', emoji: EMOJI[i], to: abs });
}
function tapSeat(i) {
  const { v, st } = cur,
    { abs } = st.players[i];
  if (v.spectator) return send({ type: 'cam', seat: abs });
  if (st.victim) return waiting() || later({ type: 'joker', target: abs });
  if (st.players[0].out && v.phase === 'playing')
    return ui.throwing == null ? act.hint(stage.querySelector('.bh span')) : throwEmoji(ui.throwing, abs);
  if (v.phase === 'finished') return;
  const same = ui.picker === abs;
  ui.sure = false;
  ui.picker = same || st.hit ? null : abs;
  sound(ui.picker == null ? 'lower' : 'raise', 0);
  redraw();
}
function tapEmoji(i) {
  if (cur.st.players[0].out) {
    ui.throwing = ui.throwing === i ? null : i;
    return redraw();
  }
  if (ui.picker == null) return;
  throwEmoji(i, ui.picker);
  closePicker();
  redraw();
}

/* ---------------------------------------------------------------- fingers. A card stands up when it is pressed, so a drag carries it at once.
   Everything else happens when the finger leaves, if it is still on the same thing: the table may be drawn anew in between */
const CARD = '[data-hand],[data-card],[data-up],[data-blind]',
  THING = '[data-do],[data-emoji],[data-seat]';
const nameOf = (el) => el && ['do', 'emoji', 'seat'].map((k) => el.dataset[k] !== undefined && `${k}:${el.dataset[k]}`).find(Boolean);
const point = (e) => ({ x: (e.clientX - size.x) / size.k, y: (e.clientY - size.y) / size.k });
let tap = null,
  lastTap = { id: null, t: 0 };
/** The card under a finger: { id, kind, stack } */
function cardAt(el) {
  const d = el.dataset;
  if (d.hand !== undefined) {
    const e = act.x.g.hand[+d.hand];
    return e && { kind: 'hand', id: e.c[2], rank: e.c[0], ids: e.cards.map((c) => c[2]), up: e.up };
  }
  if (d.blind !== undefined) return { kind: 'blind', id: +d.blind, ids: [+d.blind], up: ui.sel.includes(+d.blind) };
  const id = +(d.card ?? d.up),
    c = [...cur.st.hand, ...cur.st.players[0].up].find((x) => x?.[2] === id);
  return c && { kind: d.up !== undefined ? 'table' : 'own', id, rank: c[0], ids: [id], up: ui.sel.includes(id) || ui.picked === id };
}
function pressCard(c, e) {
  const { st, v } = cur,
    p = point(e);
  if (st.own === 'swap') {
    if (st.players[0].done) return;
    hold = { swap: true, c, p, was: ui.picked === c.id };
    return;
  }
  if (st.hit && c.rank === 15 && v.parryId != null) return press('parry');
  if (!st.my || waiting()) return void (st.phase === 'playing' && refuse());
  if (c.kind === 'blind') {
    hold = { c, p, was: c.up, ids: [c.id], trail: [] };
    if (!c.up) ((ui.sel = [c.id]), sound('raise', 0), redraw({ e: 'pick' }));
    return;
  }
  if (st.level === 'assisted' && !st.can(c.rank)) return refuse();
  /* one more of a stack with every tap, all of them with two quick ones */
  const now = performance.now(),
    twice = lastTap.id === c.rank && now - lastTap.t < 320,
    free = c.ids.find((id) => !ui.sel.includes(id)),
    up = !twice && free === undefined;
  lastTap = { id: twice ? null : c.rank, t: now };
  hold = { c, p, was: up, trail: [] };
  /* those that stand are pressed, maybe only to pull them: the next one of the stack waits until the finger leaves */
  if (up && c.kind === 'hand') hold.more = zone().find((x) => x.rank === c.rank && !ui.sel.includes(x.id));
  if (twice) (raiseAll({ rank: c.rank }), sound('raise', 2));
  else if (free !== undefined) (raise({ id: free, rank: c.rank }), sound('raise', Math.max(0, ui.sel.length - 1)));
  redraw({ e: 'pick' });
}
/* the elements that hang on the finger */
const carried = () => {
  const want = new Set(hold.swap ? [hold.c.id] : ui.sel),
    kind = hold.c.kind;
  if (kind === 'blind') return [...stage.querySelectorAll(`[data-blind="${hold.c.id}"]`)];
  if (kind === 'hand') return [...stage.querySelectorAll('.card.hand')].filter((_, i) => act.x.g.hand[i].cards.some((c) => want.has(c[2])));
  return [...stage.querySelectorAll('[data-card],[data-up]')].filter((el) => want.has(+(el.dataset.card ?? el.dataset.up)));
};
function carry(p) {
  hold.els.forEach(({ el, x, y }, i) => {
    el.style.translate = `${(p.x - x - i * 14).toFixed(1)}px ${(p.y - 34 - y - i * 8).toFixed(1)}px`;
    el.style.rotate = `${-4 + i * 5}deg`;
  });
}
/* after a tap the browser clicks once more on whatever is there by then, and that may be something new */
const once = (e) => e.cancelable && e.preventDefault();
stage.addEventListener('touchstart', (e) => e.target.addEventListener('touchend', once, { once: true, passive: false }), { passive: true });
stage.addEventListener('mousedown', (e) => {
  e.preventDefault();
  if (chat.typing) document.activeElement.blur();
});
stage.addEventListener('pointerdown', (e) => {
  if (!cur || e.button || hold || !act.x) return;
  const card = e.target.closest?.(CARD),
    thing = e.target.closest?.(THING);
  tap = { thing: nameOf(thing), t: e.target, id: e.pointerId };
  if (!card) return;
  const c = cardAt(card);
  if (!c) return;
  if (closePicker()) redraw();
  pressCard(c, e);
  if (hold) hold.pointer = e.pointerId;
});
addEventListener('pointermove', (e) => {
  if (!hold || e.pointerId !== hold.pointer) return;
  const p = point(e),
    now = performance.now();
  if (!hold.moved) {
    if (Math.hypot(p.x - hold.p.x, p.y - hold.p.y) <= 9) return;
    act.clean();
    hold.moved = true;
    hold.els = carried().map((el) => {
      el.classList.add('drag');
      return { el, x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 };
    });
  }
  hold.trail?.push({ y: p.y, t: now });
  while (hold.trail?.length > 2 && now - hold.trail[0].t > 120) hold.trail.shift();
  carry(p);
});
function drop(e, cancelled) {
  const h = hold,
    p = point(e);
  hold = null;
  turnedOver?.();
  turnedOver = null;
  const g = act.x?.g;
  if (!cur || !g) return;
  if (h.swap) return swapped(h, p, cancelled);
  if (!h.moved) {
    if (!h.was || cancelled) return;
    if (h.more) {
      raise(h.more);
      sound('raise', ui.sel.length - 1);
    } else {
      ui.sel = ui.sel.filter((id) => !h.c.ids.includes(id));
      sound('lower');
    }
    return redraw({ e: 'pick' });
  }
  const o = h.trail[0] || { y: p.y, t: performance.now() },
    speed = (p.y - o.y) / Math.max(1, performance.now() - o.t),
    up = h.p.y - p.y; // upward is negative
  if (!cancelled && cur.st.my && ui.sel.length && (up > 90 || (speed < -0.8 && up > 35))) doThrow();
  if (!waiting()) redraw({ e: 'pick' });
}
/* one card of my hand and one of the table change places: tap both, or pull one onto the other */
function swapped(h, p, cancelled) {
  const g = act.x.g,
    st = cur.st,
    up = st.players[0].up.filter(Boolean).map((c) => c[2]),
    ofTable = (id) => up.includes(id),
    swap = (a, b) => {
      ui.picked = null;
      later({ type: 'swap', handId: ofTable(a) ? b : a, upId: ofTable(a) ? a : b });
    };
  if (h.moved) {
    const [boxes, cards] = h.c.kind === 'table' ? [g.slots, st.hand] : [g.mid, st.players[0].up],
      i = boxes.findIndex((q) => p.x > q.x - 8 && p.x < q.x + q.w + 8 && p.y - 34 > q.y - 40 && p.y - 34 < q.y + q.h + 40);
    if (!cancelled && cards[i]) return swap(h.c.id, cards[i][2]);
    return redraw({ e: 'pick' });
  }
  if (cancelled) return;
  if (ui.picked != null && ofTable(ui.picked) !== ofTable(h.c.id)) return swap(ui.picked, h.c.id);
  ui.picked = h.was ? null : h.c.id;
  sound(h.was ? 'lower' : 'raise', 0);
  redraw({ e: 'pick' });
}
addEventListener('pointerup', (e) => {
  const t = tap;
  tap = null;
  if (hold && e.pointerId === hold.pointer) return drop(e, false);
  if (!cur || !t || t.id !== e.pointerId || !shown) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !stage.contains(el)) return;
  if (t.thing) {
    const now = el.closest(THING);
    if (nameOf(now) === t.thing) fire(now);
    return;
  }
  /* a tap on the pile throws what stands up, a tap anywhere else closes the emojis */
  const p = point(e),
    { pile } = act.x.g;
  if (closePicker()) redraw();
  else if (ui.sel.length && Math.hypot(p.x - pile.cx, p.y - pile.cy) < pile.w) doThrow();
});
addEventListener('pointercancel', (e) => {
  tap = null;
  if (hold && e.pointerId === hold.pointer) drop(e, true);
});
function fire(el) {
  const d = el.dataset;
  if (d.do) (snd('button'), press(d.do));
  else if (d.emoji !== undefined) tapEmoji(+d.emoji);
  else tapSeat(+d.seat);
}
/* the keyboard on a button of the table */
stage.addEventListener('click', (e) => {
  if (e.detail || !cur) return;
  const card = e.target.closest(CARD),
    thing = e.target.closest(THING);
  if (thing) return fire(thing);
  const c = card && cardAt(card);
  if (!c) return;
  const r = card.getBoundingClientRect(),
    at = { clientX: r.x, clientY: r.y };
  pressCard(c, at);
  if (hold) drop(at, false);
});
stage.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.seat !== undefined) (e.preventDefault(), e.stopPropagation(), fire(e.target));
});
let hovered = 0;
stage.addEventListener('pointerover', (e) => {
  if (hold || e.pointerType !== 'mouse' || !cur?.st.my || !e.target.closest?.('button.card:not(.dead)')) return;
  const t = performance.now();
  if (t - hovered > 70) ((hovered = t), snd('hover'));
});

/* ---------------------------------------------------------------- keys */
const somethingOpen = () => $('#settings').classList.contains('open') || $('#rules').classList.contains('open') || !!$('#modal').firstChild;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('#rules').classList.contains('open')) return $('#rules').classList.remove('open');
    if ($('#settings').classList.contains('open')) return closeSettings();
  }
  if (
    !cur ||
    !shown ||
    document.body.classList.contains('ended') ||
    somethingOpen() ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  const { st, v } = cur,
    on = document.activeElement,
    focused = on?.matches?.('button:focus-visible') && table.contains(on);
  if (e.key === 'Escape') {
    if (chat.open) return chat.show(false);
    if (closePicker()) return redraw();
    if (hold?.moved) return drop({ clientX: 0, clientY: 0 }, true);
    if (ui.sel.length || ui.picked != null) ((ui.sel = []), (ui.picked = null), redraw({ e: 'pick' }));
    return;
  }
  if (e.key === 't' || e.key === 'T' || e.key === '/') return (e.preventDefault(), chat.focus());
  if (chat.open || (focused && (e.key === ' ' || e.key === 'Enter'))) return;
  if (e.repeat) return;
  if (st.hit) {
    if (e.key === ' ' || e.key === 'e') (e.preventDefault(), press('accept'));
    else if ((e.key === 'p' || e.key === 'Enter') && v.parryId != null) press('parry');
    return;
  }
  if (e.key === ' ') (e.preventDefault(), st.my && doEat());
  else if (e.key === 'Enter') st.own === 'swap' ? st.players[0].done || press('ready') : doThrow();
  else if (e.code?.startsWith('Digit') && st.my && !waiting()) {
    const i = +e.code.slice(5) - 1;
    if (v.zone === 'down') {
      const slot = [0, 1, 2].filter((k) => mem.down[v.you][k] !== null)[i];
      if (slot === undefined) return;
      ui.sel = ui.sel[0] === slot ? [] : [slot];
    } else {
      /* the stacks counted from the left. Every press takes one more of it, and after the last one they all go back */
      const all = zone(),
        ranks = [...new Set(all.map((c) => c.rank))],
        stack = (v.zone === 'hand' ? ranks.map((r) => all.filter((c) => c.rank === r)) : all.map((c) => [c]))[i];
      if (!stack) return;
      if (st.level === 'assisted' && !st.can(stack[0].rank)) return refuse();
      const next = stack.find((c) => !ui.sel.includes(c.id));
      if (e.shiftKey) raiseAll(stack[0]);
      else if (next) raise(next);
      else ui.sel = ui.sel.filter((id) => !stack.some((c) => c.id === id));
    }
    sound('raise', Math.max(0, ui.sel.length - 1));
    redraw({ e: 'pick' });
  }
});

/* ---------------------------------------------------------------- for net.js */
let pushed = '';
window.Game = {
  /** A state from the server. net.js also calls it when only a menu has changed. */
  push(v, events) {
    const news = v.lines || [],
      { events: _, lines: __, ...rest } = v,
      key = JSON.stringify(rest);
    if (!events.length && !news.length && key === pushed) return;
    pushed = key;
    jobs.push({ v, events, news, ends: v.vote ? Date.now() + v.vote.endsIn : 0 });
    if (!cur && S.speed !== 1 && v.host) send({ type: 'speed', v: S.speed });
    if (document.body.classList.contains('ended') && v.phase === 'finished') setTimeout(() => cur && host());
    pump();
  },
  /** The server said no. */
  error(msg) {
    const mine = busy && ui.sel.length && cur?.st.my && cur.v.zone !== 'down' ? [...ui.sel] : null;
    busy = 0;
    if (mine) bounce(mine, msg);
    else {
      refuse(msg);
      redraw();
    }
  },
  said(m) {
    if (m.move) return;
    const e = written(m);
    said.push(e);
    chat.add([e]);
    patch();
  },
  history(list) {
    said = list.map(written);
    chat.history(said);
    patch();
  },
  react(m) {
    if (!cur || !shown || document.hidden || !m?.from) return;
    const n = cur.v.players.length,
      rel = (i) => (i - cur.v.you + n) % n;
    if (m.from.seat >= 0 && m.from.seat < n) act.lob(rel(m.from.seat), m.to ? rel(m.to.seat) : rel(m.from.seat), m.emoji);
  },
  offline(on) {
    if (ui.offline === on) return;
    ui.offline = on;
    busy = 0;
    redraw();
  },
  reset() {
    if (!cur && !jobs.length) return;
    jobs.length = 0;
    skip?.();
    clearTimeout(over);
    clearTimeout(saying);
    lines = [];
    act.stop();
    cur = hold = tap = null;
    busy = 0;
    pushed = '';
    mem = memory();
    ui = { ...fresh(), offline: ui.offline };
    $('#fit').style.display = 'none';
    document.body.classList.remove('ended');
  },
  view: () => cur?.v || null,
  show(on) {
    if (on === shown) return;
    shown = on;
    table.classList.toggle('on', on);
    if (on) fit();
    else chat.show(false);
  },
};

addEventListener('resize', () => {
  scaleOver();
  if (shown) fit();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) redraw();
});
document.addEventListener('click', (e) => e.target.closest?.('button') && !table.contains(e.target) && snd('button'));
/* phones let sound begin only when the finger leaves, and stop it when the page was away */
const wake = () => {
  initAudio();
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
};
for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(t, wake, { capture: true, passive: true });
/* names are measured to fit, so measure again once the letters are here */
document.fonts?.load('800 20px "Barlow Condensed"').then(
  () => redraw(),
  () => {},
);
buildSettings();
syncSettings();
applyLook();
scaleOver();
