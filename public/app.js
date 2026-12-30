/* Where we are: at the door, in the lobby, at the table or after a round. Takes what the server says and tells the table (game.js) and the pages (rooms.js). */
import { connect, send } from './net.js';
import { S, onPrefs } from './prefs.js';
import { fit } from './stage.js';
import * as table from './game.js';
import * as rooms from './rooms.js';

const { game } = table;
/* the seat I have, so that a reload brings me back to it */
let session = null;
const remember = (s) => {
  session = s;
  try {
    if (s) localStorage.setItem('shithead', JSON.stringify(s));
    else localStorage.removeItem('shithead');
  } catch {}
};
try {
  session = JSON.parse(localStorage.getItem('shithead') || 'null');
} catch {}

const codeInLink = () =>
  (new URLSearchParams(location.search).get('room') || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
const link = (code, how = 'replaceState') => codeInLink() !== code && history[how](null, '', code ? '/?room=' + code : '/');

let view = null, // the room as I see it, once I am in
  door = null, // the room from outside, while I decide
  code = codeInLink(), // the table I was sent to
  notice = '',
  offline = false,
  fresh = false; // the round ended while I was looking
if (code.length < 4) code = '';
/* somebody sent me to another table: that link counts, my old seat waits until I take a new one */
let mine = !!session && (!code || code === session.code);

function draw() {
  const inRoom = !!view,
    over = inRoom && view.phase === 'finished' && table.isOver(),
    screen = inRoom ? (view.phase === 'lobby' ? 'lobby' : over ? 'ending' : 'table') : door ? 'invite' : mine || code ? 'wait' : 'start';
  game.show(inRoom && view.phase !== 'lobby');
  rooms.draw({ screen, view, door, notice, offline, fresh });
}
/* back at the door */
function gone(text = '', stay = false) {
  const was = session?.code || view?.code || code;
  remember(null);
  mine = false;
  view = door = null;
  notice = text;
  game.reset();
  game.history([]);
  code = stay ? was : '';
  link(code);
  if (code) send({ type: 'look', code });
  draw();
}

const heard = {
  joined(m) {
    remember({ code: m.code, token: m.token });
    mine = true;
    door = null;
    code = m.code;
    notice = '';
    link(m.code);
    helpMe();
  },
  state(m) {
    const { events = [], lines = [], ...v } = m;
    view = v;
    game.iAm((v.spectator ? v.specs.find((p) => p.me) : v.seats[v.you])?.id);
    if (events.some((e) => e.t === 'end')) fresh = true;
    if (v.phase !== 'finished') fresh = false;
    if (v.phase === 'lobby') game.reset();
    draw(); // first, so that the table is there when the round begins
    if (v.phase !== 'lobby') game.push({ ...v, lines }, events);
  },
  door(m) {
    if (view || m.code !== code) return;
    if (m.gone) return gone(`Table ${m.code} is gone. Open your own?`);
    door = m;
    draw();
  },
  error(m) {
    if (m.msg === 'Room not found') return gone(`Table ${code || session?.code} is gone. Open your own?`);
    if (view && view.phase !== 'lobby' && !table.isOver()) game.error(m.msg);
    else rooms.tell(m.msg);
  },
  chat: (m) => game.said(m.msg),
  chathist: (m) => game.history(m.log),
  react: (m) => game.react(m),
  kicked(m) {
    if (!m.watch) return gone('You were removed from the table.');
    gone(m.msg, true); // the round goes on without them, they see the table from outside
  },
  closed: () => gone('The table was closed.'),
  left: () => gone(),
};
const helpMe = () => send({ type: 'assist', ...S.assist });
let helped = JSON.stringify(S.assist);
onPrefs(() => {
  if (JSON.stringify(S.assist) === helped) return;
  helped = JSON.stringify(S.assist);
  helpMe();
});

table.setup({ open: rooms.open, covered: rooms.covered, over: draw });
rooms.setup({
  create: (name) => send({ type: 'create', name }),
  look(c) {
    code = c;
    notice = '';
    link(c, 'pushState');
    send({ type: 'look', code: c });
  },
  enter: (name, watch) => send({ type: 'join', code, name, spectate: watch }),
});
/* back from an invite to the start, and forward again */
addEventListener('popstate', () => {
  if (view) return void link(view.code);
  code = codeInLink();
  if (code.length < 4) code = '';
  door = null;
  send({ type: 'look', code });
  draw();
});

let lost = 0;
const online = (on) => {
  clearTimeout(lost);
  const show = () => {
    offline = !on;
    game.offline(!on);
    draw();
  };
  if (on || view) show();
  else lost = setTimeout(show, 1200); // a slow start is not worth a word
};
fit();
online(false);
connect({
  up() {
    online(true);
    if (mine) send({ type: 'join', code: session.code, token: session.token });
    else if (code) send({ type: 'look', code });
  },
  down: () => online(false),
  heard: (m) => heard[m.type]?.(m),
});
