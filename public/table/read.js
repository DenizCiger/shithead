/* Turns what the server says (view + events) into what the table draws and what it plays.
   The server counts seats from the start of the table, the picture counts from me: seat 0 is always at the bottom.
   Everything that is typed by players stays plain text here, draw.js escapes it. */
import { SEAT, rankName } from './paper.js';

const card = (c) => [c.rank, c.suit, c.id];
const JOKER = 15;

/** Ranks that do something in this room. The others are plain numbers and look like it. */
const powersOf = (r) => [2, ...(r.r3 ? [3] : []), ...(r.r4 ? [4] : []), 7, ...(r.r8 ? [8] : []), ...(r.r10 ? [10] : []), 11];

/** The rank that counts on the pile: a glass 3 shows what lies below. */
function topRank(pile, rules) {
  for (let i = pile.length - 1; i >= 0; i--) if (!(rules.r3 && pile[i].rank === 3)) return pile[i].rank;
  return 0;
}
/** What may be thrown on rank t, as words. post says the direction, also lists what fits although the words do not say so. */
export function need(t, rules) {
  if (!t || t === 2) return { any: true, also: [] };
  const plain = (r) => r !== JOKER && (t === 7 ? r <= 7 : t === 11 ? r === 11 : r >= t),
    wild = [2, ...(rules.r3 ? [3] : []), ...(rules.r10 ? [10] : []), ...(rules.jokers ? [JOKER] : [])],
    one = t === 11 || t === 14; // only one rank fits: a J on a J, an A on an A
  return { big: rankName(t), one, post: one ? '' : t === 7 ? ' or lower' : ' or higher', also: wild.filter((r) => !plain(r)) };
}
const cards = (n) => (n === 1 ? ' card' : ' cards');
const list = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** What the client has to remember, because a view only shows the present: which place a card has, and the Joker that lies on the pile. */
export const memory = () => ({ up: [], down: [], joker: null });

/* cards keep their place among the three. A new card takes the place that just became free */
function places(was, now) {
  const out = [null, null, null],
    rest = [];
  for (const id of now) {
    const i = was ? was.indexOf(id) : -1;
    if (i >= 0) out[i] = id;
    else rest.push(id);
  }
  for (const id of rest) {
    const free = was ? out.findIndex((x, i) => x === null && was[i] !== null) : -1;
    out[free >= 0 ? free : out.indexOf(null)] = id;
  }
  return out;
}
/** Take in a new view. Returns what lay where before, for the animation. */
export function remember(mem, v, events = []) {
  if (events.some((e) => e.t === 'deal')) Object.assign(mem, memory());
  const flipped = events.find((e) => e.t === 'flipfail')?.card.id ?? events.find((e) => e.t === 'play' && e.blind)?.cards[0].id;
  v.players.forEach((p) => {
    mem.up[p.seat] = places(
      mem.up[p.seat],
      p.up.map((c) => c.id),
    );
    const was = mem.down[p.seat] || [null, null, null].map((_, i) => (i < p.downCount ? 'x' + i : null));
    let now = was.slice();
    if (p.seat === v.you && v.downIds.length) {
      /* now I know their numbers: known ones stay, the others get the places that are left */
      const known = now.filter((x) => v.downIds.includes(x)),
        fresh = v.downIds.filter((x) => !now.includes(x));
      now = now.map((x) => (known.includes(x) ? x : x === null ? null : (fresh.shift() ?? null)));
    } else {
      const k = now.indexOf(flipped);
      if (k >= 0) now[k] = null;
      while (now.filter((x) => x !== null).length > p.downCount) now[now.findLastIndex((x) => x !== null)] = null;
    }
    mem.down[p.seat] = now;
  });
  const j = events.find((e) => e.t === 'play' && e.cards.some((c) => c.rank === JOKER));
  if (j) mem.joker = card(j.cards.find((c) => c.rank === JOKER));
  if (!v.pendingJoker) mem.joker = null;
  else mem.joker ||= [JOKER, 'X', -1];
}

/** view + memory + what only this screen knows (ui) = the state that draw.js draws. */
export function read(v, mem, ui) {
  const n = v.players.length,
    rel = (i) => (i - v.you + n) % n,
    rules = v.rules,
    level = rules.difficulty,
    pj = v.pendingJoker,
    name = (i) => v.players[i].name;
  const watch = v.spectator,
    playing = v.phase === 'playing',
    swap = v.phase === 'swap';
  const players = v.players
    .map((p) => {
      const s = v.seats[p.seat] || {},
        up = new Map(p.up.map((c) => [c.id, card(c)]));
      return {
        seat: rel(p.seat),
        abs: p.seat,
        name: p.name,
        color: SEAT[s.color],
        bot: !!s.bot,
        off: !s.connected && !s.bot,
        away: !!s.kickable,
        out: !p.active && !swap,
        place: v.finished.indexOf(p.seat) + 1 || v.finished.length + 1,
        hand: p.handCount,
        up: (mem.up[p.seat] || []).map((id) => up.get(id) || null),
        /* only whether a card lies there: they are tested for truth, and 0 is a card's number too */
        down: (mem.down[p.seat] || [null, null, null]).map((x) => (x === null ? null : true)),
        fresh: v.lastLoser === p.seat,
        drunk: !!v.drunk?.includes(p.seat),
        done: swap && p.ready,
      };
    })
    .sort((a, b) => a.seat - b.seat);
  const me = players[0],
    count = v.pileCount,
    acting = !playing ? -1 : rel(pj ? (pj.parry ? pj.parry.to : pj.by) : v.current);
  const pile = v.pile.map(card);
  if (pj) pile.push(mem.joker || [JOKER, 'X', -1]);
  const st = {
    level,
    powers: powersOf(rules),
    rules,
    phase: v.phase,
    turn: acting,
    dir: v.direction,
    players,
    pile,
    count: count + (pj ? 1 : 0),
    stock: v.deckCount,
    thrower: pj ? rel(pj.by) : v.thrower == null ? null : rel(v.thrower),
    hand: v.hand.map(card),
    sel: ui.sel || [],
    picked: ui.picked ?? null,
    can: (r) => v.playable.includes(r),
    take: v.canPickup ? count : 0,
    own: watch ? 'watch' : swap ? 'swap' : me.out ? undefined : v.zone === 'up' ? 'up' : v.zone === 'down' ? 'blind' : undefined,
    log: ui.log || [],
    unread: ui.unread || 0,
    throwing: ui.throwing ?? null,
    offline: !!ui.offline,
    host: v.host,
  };
  st.my = !watch && acting === 0 && !pj && !me.out; // I throw or eat
  st.stuck = st.my && level === 'assisted' && (v.zone === 'hand' || v.zone === 'up') && !v.playable.length;
  /* a Joker lies there: somebody picks who eats the pile, or it is already on its way */
  if (pj?.parry) st.joker = { from: rel(pj.parry.from), to: rel(pj.parry.to), n: count };
  else if (pj && !rules.randomJoker && pj.by === v.you && !watch) st.victim = { n: count };
  else if (pj) st.aim = { by: rel(pj.by), random: rules.randomJoker };
  st.hit = !watch && st.joker?.to === 0;
  st.prompt = prompt(v, st, name);
  if (swap) {
    const late = v.players.filter((p) => !p.ready).map((p) => p.name);
    st.waiting = `Waiting for ${late.length > 2 ? `${late.length} players` : list(late)}`;
  }
  if (ui.picker != null && ui.picker !== v.you && v.players[ui.picker]) {
    const s = v.seats[ui.picker] || {};
    st.picker = { to: rel(ui.picker), out: s.bot ? '' : v.host ? 'kick' : s.kickable && !v.vote && !watch ? 'vote' : '', sure: !!ui.sure };
  }
  st.kick = watch && v.host && !v.seats[v.you]?.bot ? { sure: !!ui.sure } : null; // the host only watches: the one in front can be sent away
  if (v.vote) st.vote = { ...v.vote, me: !watch && v.vote.seat === v.you, swap, left: Math.max(0, Math.ceil((ui.voteEnds - Date.now()) / 1000)) };
  return st;
}

function prompt(v, st, name) {
  if (v.phase !== 'playing') return null;
  const pj = v.pendingJoker,
    count = v.pileCount,
    wait = (pre, big, post) => ({ tone: 'wait', pre, big, post, also: [] });
  if (st.victim) return { tone: 'you', pre: 'Who gets ', big: '' + count, post: `${cards(count)}?`, also: [] };
  if (st.joker) return st.hit ? null : wait(`${name(pj.parry.from)} sends ${name(pj.parry.to)} `, '' + count, cards(count));
  if (st.aim) return wait(`${st.aim.random ? 'The Joker' : name(pj.by)} picks who eats `, '' + count, '');
  if (st.level === 'expert') return st.my ? { tone: 'you', pre: 'Your turn', also: [] } : wait(`${name(v.current)}'s turn`);
  const q = need(topRank(v.pile, v.rules), v.rules),
    a = q.big === 'A' ? 'an ' : 'a ';
  if (st.my)
    return {
      tone: 'you',
      act: 'Your turn',
      also: q.also,
      ...(q.any ? { pre: 'Throw anything' } : { pre: q.one ? `Throw ${a}` : '', big: q.big, post: q.post }),
    };
  const who = name(v.current);
  return { ...(q.any ? wait(`${who} can throw anything`) : wait(`${who} needs ${q.one ? a : ''}`, q.big, q.post)), also: q.also };
}

/* ---------------------------------------------------------------- events: one message from the server is one thing to play */
/** The next active seat from i, in direction dir. Seats and states count from me. */
const step = (st, i, dir) => {
  const n = st.players.length;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (!st.players[i].out) return i;
  }
  return i;
};
/** What happened, for motion.js: { e: kind, who, ... } with seats counted from me. was, now: the drawn states before and after. */
export function happened(v, events, was, now) {
  const n = v.players.length,
    rel = (i) => (i - v.you + n) % n,
    find = (t) => events.find((e) => e.t === t);
  const out = find('out'),
    last = out ? rel(out.seat) : null,
    had = new Set((was?.hand || []).map((c) => c[2])),
    fresh = now.hand.filter((c) => !had.has(c[2]));
  const base = { last, end: !!find('end') };
  if (find('deal')) return { e: 'deal' };
  if (find('begin')) return { e: 'begin', who: rel(find('begin').seat) };
  if (find('ready')) return { e: 'ready', who: rel(find('ready').seat) };
  if (find('swap')) return { e: 'swap', who: rel(find('swap').seat) };
  const play = find('play');
  if (play) {
    const who = rel(play.seat),
      c = play.cards.map(card),
      mine = !who && !v.spectator,
      ev = { ...base, who, c, mine, blind: play.blind, draw: mine ? fresh : [] };
    if (find('burn')) return { ...ev, e: 'burn', n: find('burn').count };
    if (find('joker')) return { ...ev, e: find('joker').pending ? 'joker' : 'fizzle' };
    const four = v.rules.r4 && c[0][0] === 4 ? c.length : 0,
      skip = find('skip'),
      left = now.players.filter((p) => !p.out).length;
    ev.again = now.turn === who;
    if (skip && !base.end)
      (Object.assign(ev, { sk: skip.n, overs: skip.seats.map(rel) }), (ev.said = [...new Set(ev.overs)].filter((i) => i !== now.turn)));
    if (four && !base.end) {
      const before = four % 2 ? -now.dir : now.dir,
        two = left === 2 && last !== who;
      const usual = two ? step(now, who, before) : four % 2 ? step(now, who, before) : now.turn,
        other = two ? who : four % 2 ? now.turn : step(now, who, -now.dir);
      if (usual !== other) Object.assign(ev, { n4: four, two, usual, other });
    }
    return { ...ev, e: 'throw' };
  }
  const p = find('pickup');
  if (p)
    return p.penalty
      ? { ...base, e: 'wrong', who: rel(p.seat), n: p.count, c: p.cards.map(card), shot: !!p.shot, fresh }
      : { ...base, e: 'eat', who: rel(p.seat), n: p.count, fresh };
  const f = find('flipfail');
  if (f) return { ...base, e: 'flipfail', who: rel(f.seat), c: [card(f.card)], n: f.count, fresh };
  const par = find('parry'),
    give = find('give'),
    thr = find('throw');
  if (par)
    return { ...base, e: 'parry', who: rel(par.seat), to: rel(par.to), n: give?.count ?? now.joker?.n, given: !!give, revived: give?.revived, fresh };
  if (give) return { ...base, e: 'give', who: rel(give.by), to: rel(give.target), n: give.count, revived: give.revived, fresh };
  if (thr) return { ...base, e: 'send', who: rel(thr.by), to: rel(thr.target) };
  return null;
}
