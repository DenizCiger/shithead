/* The pages around the table and what their buttons do: start, invite, lobby, ending, rules, settings, leaving.
   app.js says where we are, rooms/draw.js draws it, rooms/motion.js moves it. */
import { page, isWindow } from './rooms/draw.js';
import { switched } from './rooms/rules.js';
import { motion } from './rooms/motion.js';
import { morph } from './rooms/morph.js';
import { SEAT } from './table/paper.js';
import { size, onFit } from './stage.js';
import { S, save, applySound, snd } from './prefs.js';
import { send } from './net.js';
import { chat, lastSaid } from './game.js';

const $ = (q, el = document) => el.querySelector(q);
const pages = $('#page'),
  windows = $('#win'),
  oops = $('#oops');
const pageMotion = motion(pages),
  windowMotion = motion(windows);
const stored = () => {
  try {
    return localStorage.getItem('shithead-name') || '';
  } catch {
    return '';
  }
};

/* where: { screen: 'start' | 'wait' | 'invite' | 'lobby' | 'ending' | 'table', view, door, notice, offline } from app.js. ui: what only I see */
let where = { screen: 'wait' },
  go = {};
const ui = { name: stored(), typed: '', menu: null, who: null, copied: false, heir: null, win: null };

/** hooks: create(), look(code), enter(watch), leave(how): what changes where we are is up to app.js */
export const setup = (hooks) => (go = hooks);

let told = 0;
/** One short line, for what the server refused or what I should know. */
export function tell(text) {
  oops.textContent = text;
  oops.classList.add('on');
  clearTimeout(told);
  told = setTimeout(() => oops.classList.remove('on'), Math.max(2000, text.length * 65));
}

/* ---------------------------------------------------------------- what the drawings need to know */
const person = (p) => ({ ...p, off: !p.connected });
const seatedIn = (v) => v.seats.map((p, i) => person({ ...p, me: !v.spectator && i === v.you, host: i === v.hostSeat }));
function lobby(v) {
  return {
    joined: true,
    code: v.code,
    host: v.host,
    spec: v.spectator,
    open: v.settings.maxPlayers,
    seated: seatedIn(v),
    watching: v.specs.map(person),
    rules: v.settings.rules,
    menu: ui.menu,
    who: ui.who,
    chat: lastSaid(2),
  };
}
const invite = (d) => ({
  joined: false,
  code: d.code,
  open: d.open,
  running: d.running,
  seated: d.seats.map(person),
  watching: d.specs.map(person),
  name: ui.name,
});
function ending(v) {
  const list = v.players.map((p) => ({
      name: p.name,
      color: v.seats[p.seat].color,
      bot: v.seats[p.seat].bot,
      losses: v.seats[p.seat].losses,
      loser: p.seat === v.shithead,
    })),
    me = v.specs.find((p) => p.me),
    s = v.seats[v.shithead],
    free = v.settings.maxPlayers - v.seats.length - v.specs.filter((p) => p.next).length;
  list.sort((a, b) => b.losses - a.losses || b.loser - a.loser);
  return {
    list,
    deal: v.deal,
    dealer: s && !s.bot && s.connected ? s.name : '',
    host: v.host,
    sit: !me ? '' : me.next ? 'next' : free > 0 ? 'can' : '',
    unread: chat.unread,
  };
}
function content() {
  const { screen, view: v, door } = where;
  if (screen === 'start') return ['start', { name: ui.name, typed: ui.typed, notice: where.notice }];
  if (screen === 'invite') return ['room', { ...invite(door), copied: ui.copied, notice: where.notice }];
  if (screen === 'lobby') return ['room', { ...lobby(v), copied: ui.copied }];
  if (screen === 'ending') return ['ending', ending(v)];
  if (screen === 'wait' && where.offline) return ['wait', {}];
  return null;
}
/* the rules that count: the ones of the round, or the ones for the next */
const rulesOf = (v) => (v.phase === 'lobby' || !v.rules ? v.settings.rules : v.rules);
/* everybody who could take over, the ones at the table first. Somebody who is offline only if there is nobody else */
function heirs(v) {
  const all = [...seatedIn(v).filter((p) => !p.bot && !p.me), ...v.specs.filter((p) => !p.me).map((p) => ({ ...person(p), watches: true }))],
    here = all.filter((p) => !p.off);
  return (here.length ? here : all).slice(0, 6);
}
function windowContent() {
  const v = where.view;
  if (!ui.win || !v) return null;
  if (ui.win === 'rules')
    return {
      rules: rulesOf(v),
      edit: v.host && v.phase === 'lobby',
      decks: v.settings.decks,
      auto: v.settings.autoDecks,
      least: v.settings.minDecks,
      speed: v.settings.speed,
    };
  if (ui.win === 'settings')
    return { sound: S.sound, volume: Math.round(S.volume * 100), calm: S.calm, assist: S.assist, expert: rulesOf(v).difficulty === 'expert' };
  const list = v.host ? heirs(v) : [];
  if (!list.some((p) => p.id === ui.heir)) ui.heir = list[0]?.id ?? null;
  const bots = v.seats.some((p) => p.bot),
    text = v.host
      ? bots
        ? 'Only bots are left, so the table closes.'
        : 'Nobody else is here, so the table closes.'
      : v.spectator
        ? 'You stop watching.'
        : v.phase === 'lobby'
          ? 'Your seat becomes free.'
          : v.phase === 'finished'
            ? 'A bot takes your seat.'
            : 'A bot plays your cards.';
  return { host: v.host, heirs: list, pick: ui.heir, text };
}

/* ---------------------------------------------------------------- drawing */
let shown = { screen: '', name: '', html: '', code: '' },
  winShown = '',
  winHtml = '';
export function draw(next = where) {
  if (next.screen !== where.screen && where.screen !== 'wait') oops.classList.remove('on'); // that was about the last page
  where = next;
  const c = content();
  if (where.screen !== 'lobby') ui.menu = ui.who = null;
  if (!where.view) ui.win = null;
  document.querySelector('#app').classList.toggle('paged', !!c);
  if (!c) {
    if (shown.screen) (pageMotion.stop(), pages.replaceChildren());
    shown = { screen: '', name: '', html: '', code: '' };
  } else {
    const [name, state] = c,
      html = `<div class="rm ${name}">${page(name, { ...state, offline: where.offline }, size)}</div>`;
    if (html !== shown.html) {
      const code = state.code || '',
        same = name === shown.name && code === shown.code && shown.vp === size.vp + size.height,
        seats = same && name === 'room',
        was = seats && pageMotion.look();
      if (!same) pageMotion.stop();
      morph(pages, html);
      if (seats) pageMotion.seats(was, S.calm);
      else if (name === 'ending' && shown.name !== 'ending') arrive(state);
      shown = { screen: where.screen, name, html, code, vp: size.vp + size.height };
      snug(pages);
    }
  }
  drawWindow();
  cover(!!winShown);
}
function arrive(state) {
  const lost = state.list.find((p) => p.loser),
    v = where.view,
    mine = lost && !v.spectator && v.shithead === v.you,
    at = where.fresh ? pageMotion.ending({ color: SEAT[lost?.color ?? 0], bot: lost?.bot, name: lost?.name ?? 'Nobody' }, S.calm) : 0;
  if (where.fresh) setTimeout(() => snd(mine ? 'lose' : 'win'), Math.max(0, at - 60));
}
/* the letters differ from browser to browser: a name that still does not fit gets smaller */
function snug(el) {
  for (const e of el.querySelectorAll('.st .nm')) {
    const f = parseFloat(e.style.fontSize);
    if (e.scrollWidth > e.clientWidth + 1 && f > 13) e.style.fontSize = Math.max(13, (f * e.clientWidth) / e.scrollWidth) + 'px';
  }
}
let back = null; // what had the keys before the window opened
function drawWindow() {
  const s = windowContent(),
    name = s ? ui.win : '';
  if (!name) {
    if (!winShown) return;
    const was = winShown;
    winShown = winHtml = '';
    cover(false);
    const clear = () => winShown || windows.replaceChildren();
    if (isWindow(was) && where.view) windowMotion.close(size.vp === 'port', S.calm, clear);
    else (windowMotion.stop(), clear());
    if (back?.isConnected) back.focus({ preventScroll: true });
    back = null;
    return;
  }
  const html = `<div class="rm ${name}${isWindow(name) ? ' mo' : ''}">${page(name, { ...s, offline: where.offline }, size)}</div>`;
  if (html === winHtml) return;
  winHtml = html;
  if (winShown === name) return (morph(windows, html), snug(windows));
  if (!winShown) back = document.activeElement;
  windowMotion.stop();
  windows.innerHTML = html;
  snug(windows);
  winShown = name;
  cover(true);
  if (isWindow(name)) windowMotion.open(size.vp === 'port', S.calm);
  const first = $('.dlg, .sc, .ru2', windows);
  if (first) ((first.tabIndex = first.matches('.sc') ? 0 : -1), first.focus({ preventScroll: true }));
}
/* nothing behind a window can be reached */
const cover = (on) => {
  $('#page').inert = $('#talk').inert = on;
  $('#s').inert = on || where.screen !== 'table';
};
export const covered = () => !!winShown;
/** help, settings, leave: from the table or the chat. */
export function open(name) {
  ui.win = name === 'help' ? 'rules' : name;
  ui.heir = null;
  draw();
}
const shut = () => ((ui.win = null), draw());
onFit(() => ((shown.html = winHtml = ''), draw()));

/* ---------------------------------------------------------------- what the buttons do */
const patch = (p) => send({ type: 'settings', patch: p });
const needName = () => {
  if (ui.name.trim()) return false;
  $('#name')?.focus();
  tell('What is your name?');
  return true;
};
let copying = 0;
async function copy() {
  const url = `${location.origin}/?room=${where.view?.code || where.door?.code}`;
  let ok = false;
  try {
    await navigator.clipboard.writeText(url);
    ok = true;
  } catch {
    /* only allowed on a secure page: the old way for all the others */
    const t = document.createElement('textarea');
    t.value = url;
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    try {
      ok = document.execCommand('copy');
    } catch {}
    t.remove();
  }
  if (!ok) return tell(url);
  ui.copied = true;
  clearTimeout(copying);
  copying = setTimeout(() => ((ui.copied = false), draw()), 1600);
  draw();
}
function join() {
  if (ui.typed.length < 4) return void ($('#code')?.focus(), tell('The code has four letters.'));
  go.look(ui.typed);
}
const closeMenus = () => ((ui.menu = ui.who = null), draw());
const act = {
  create: () => needName() || go.create(ui.name),
  join,
  copy,
  watch: () => needName() || go.enter(ui.name, true),
  sit: () => (where.screen === 'invite' ? needName() || go.enter(ui.name, false) : send({ type: 'sit' })),
  stand: () => send({ type: 'spectate' }),
  start: () => send({ type: 'start' }),
  lobby: () => send({ type: 'lobby' }),
  chat: () => chat.show(true),
  /* the seats */
  bot: () => send({ type: 'addbot' }),
  close: () => patch({ maxPlayers: where.view.settings.maxPlayers - 1 }),
  open: () => patch({ maxPlayers: where.view.settings.maxPlayers + 1 }),
  menu: (id) => ((ui.menu = id ? +id : null), (ui.who = null), draw()),
  who: (id) => ((ui.who = +id), (ui.menu = null), draw()),
  bench: () => (send({ type: 'move', id: ui.menu }), closeMenus()),
  boss: () => (send({ type: 'crown', id: ui.menu }), closeMenus()),
  kick(id) {
    const bot = id && where.view.seats.find((p) => p.id === +id)?.bot;
    send({ type: bot ? 'rmbot' : 'kick', id: id ? +id : ui.menu });
    closeMenus();
  },
  seat: () => (send({ type: 'move', id: ui.who }), closeMenus()),
  heir1: () => (send({ type: 'crown', id: ui.who }), closeMenus()),
  out: () => (send({ type: 'kick', id: ui.who }), closeMenus()),
  /* windows */
  rules: () => open('rules'),
  settings: () => open('settings'),
  leave: () => open('leave'),
  back: shut,
  heir: (id) => ((ui.heir = +id), draw()),
  go: () => (send({ type: 'leave', ...(ui.heir ? { id: ui.heir } : {}) }), shut()),
  all: () => (send({ type: 'leave', close: true }), shut()),
  /* the rules */
  level: (v) => patch({ rules: { difficulty: v } }),
  preset: (v) => patch({ preset: v }),
  rule: (k) => patch({ rules: switched(where.view.settings.rules, k) }),
  shot: () => patch({ rules: { shot: !where.view.settings.rules.shot } }),
  decks: (n) => patch({ decks: +n }),
  speed: (n) => patch({ speed: +n }),
  /* what only concerns me */
  sound: (v) => (save({ sound: v }), applySound(true), draw()),
  calm: (v) => (save({ calm: v === '1' }), draw()),
  assist: (k) => (save({ assist: { ...S.assist, [k]: !S.assist[k] } }), draw()),
};
function press(e) {
  const b = e.target.closest('[data-a],[data-do]');
  if (!b) return void ((ui.menu != null || ui.who != null) && !e.target.closest('.opn') && closeMenus());
  const [name, value = ''] = (b.dataset.a ?? b.dataset.do).split(':');
  if (name === 'help') return open('rules');
  if (!act[name]) return;
  if (name !== 'sound') snd('button');
  act[name](value);
}
pages.addEventListener('click', press);
windows.addEventListener('click', press);
document.querySelector('#app').addEventListener('input', (e) => {
  const { id, value } = e.target;
  if (id === 'name') {
    ui.name = value;
    try {
      localStorage.setItem('shithead-name', value);
    } catch {}
    if (where.screen === 'invite') draw(); // my name appears where I will sit
  } else if (id === 'code') ui.typed = e.target.value = value.toUpperCase().replace(/[^A-Z]/g, '');
  else if (id === 'volume') (save({ volume: value / 100 }), draw());
});
windows.addEventListener('change', (e) => e.target.id === 'volume' && snd('hit', 2));
pages.addEventListener('keydown', (e) => {
  const { id } = e.target;
  if (e.key !== 'Enter' || e.isComposing) return;
  if (id === 'name') $('.main', pages)?.click();
  else if (id === 'code') join();
  else if (id === 'line' && e.target.value.trim()) (send({ type: 'chat', text: e.target.value }), (e.target.value = ''));
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (winShown) (e.stopImmediatePropagation(), shut());
    else if (ui.menu != null || ui.who != null) closeMenus();
    else if (chat.open && where.screen !== 'table') chat.show(false);
  } else if (e.key === 't' || e.key === 'T' || e.key === '/') {
    /* like on the table */
    if (winShown || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input') || (where.screen !== 'lobby' && where.screen !== 'ending'))
      return;
    e.preventDefault();
    if ($('#line')) $('#line').focus();
    else chat.focus();
  }
});
document.fonts?.load('800 20px "Barlow Condensed"').then(
  () => ((shown.html = winHtml = ''), draw()),
  () => {},
);
