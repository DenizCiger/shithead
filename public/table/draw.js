/* Draws the whole table as one picture from one state. No memory in here: the same state gives the same HTML.
   The one idea: the yellow is the shit. It is a puddle under the pile and pours to whoever has to act. Pink is a Joker's pile.
   What a level may show: assisted says which cards fit and why, normal only that a card has a power, expert only whose turn it is. */
import {
  K,
  Y,
  W,
  P,
  G,
  TAB,
  WALL,
  FLO,
  RIM,
  DK,
  MU,
  INK,
  pa,
  mix,
  svg,
  esc,
  rnd,
  rankName,
  sayRank,
  word,
  fit,
  cut,
  goo,
  pour,
  C,
  L,
  B,
  headSvg,
  face,
  back,
  edges,
  slab,
  chip,
  nth,
  tint,
  icb,
  btn,
  textWidth,
} from './paper.js';
import { place, heap, quiet, theirs } from './place.js';

export const EMOJI = ['🖕', '😂', '😡', '😭', '👍', '👏', '🔥', '💀', '🤡', '😈', '🙏', '🫡', '🫀', '🍅'];
const DRUNK = '#f0a020';

const at = (q, html, cls = '', { z, style = '', tag = 'div', attrs = '' } = {}) =>
  `<${tag} class="o ${cls}" ${attrs} style="left:${q.x}px;top:${q.y}px;width:${q.w}px;height:${q.h}px;${q.r ? `transform:rotate(${q.r}deg);` : ''}${z ? `z-index:${z};` : ''}${style}">${html}</${tag}>`;

const nameSize = (name, size, room) => Math.max(8, Math.min(size, (size * room) / textWidth(name, size)));
const nameTag = (p, size, room) => `<b class="nm" style="font-size:${nameSize(p.name, size, room).toFixed(1)}px">${esc(p.name)}</b>`;

/* ---------------------------------------------------------------- places that depend on the picture */
const numberAt = (g) => {
  const u = g.pile.w / 112;
  return [g.pile.cx + 80 * u, g.pile.cy + 58 * u, 25 * Math.max(u, 0.84)];
};
/** The middle of a head. */
export const headAt = (x, i) => {
  const { g } = x,
    q = i ? g.seats[i] : g.mine;
  if (!i) return [q.x + q.h / 2, q.y + q.h / 2];
  return x.desk ? [q.x + 30, q.y + 30] : x.land ? [q.x + 18, q.y + 32] : [q.x + (q.w < 90 ? 22 : 34), q.y + 22];
};
const promptBox = (x) => {
  const { g } = x;
  if (x.st.joker?.to !== 0) return g.prompt;
  return x.port ? { x: 6, y: g.at(380), w: 378, h: 96 } : x.land ? { x: 196, y: 202, w: 440, h: 54 } : { x: g.pile.cx - 277, y: 422, w: 554, h: 70 };
};
const myName = (x) => x.st.players[0].name;
const myBox = (x) => {
  const m = x.g.mine;
  return B(m.x - 7, m.y - 3, m.h + 14 + Math.max(44, 1.1 * textWidth(myName(x), x.desk ? 24 : 18)) + 14, m.h + 6, 6);
};
/** Who comes after this turn. With two players left there is nothing to say. */
export function nextUp({ turn, dir, joker, victim, aim, players }) {
  const n = players.length;
  if (turn < 0 || joker || victim || aim || players.filter((p) => !p.out).length < 3) return -1;
  let i = turn;
  do i = (i + dir + n) % n;
  while (players[i].out);
  return i;
}
/* my cards wherever they lie: the hand, or the three open ones */
const mineNow = (x) => {
  const { st, g } = x;
  if (st.own === 'blind')
    return g.slots.map((q, i) => ({ ...q, k: 1, c: [0, '', i], on: st.players[0].down[i], up: st.sel[0] === i })).filter((e) => e.on);
  if (st.own !== 'up') return g.hand;
  return g.slots
    .map((q, i) => ({ ...q, k: 1, c: st.players[0].up[i], up: false }))
    .filter((e) => e.c)
    .map((e) => ({ ...e, up: st.sel.includes(e.c[2]) }));
};

/* ---------------------------------------------------------------- the yellow */
function flow(x) {
  const { g, st, port, desk } = x,
    vic = st.victim,
    hot = st.joker;
  if (st.turn < 0) return { main: '', mine: '', line: [], color: Y };
  const p = g.pile,
    u = p.w / 112,
    a = [],
    b = [],
    line = [],
    mine = !st.turn,
    s = promptBox(x),
    sb = s.y + s.h,
    seat = (i) => {
      const q = desk ? { ...g.seats[i], h: 60 } : g.seats[i],
        side = desk && Math.abs(q.cx - p.cx) > 200;
      return { ...q, ex: side ? (q.cx < p.cx ? q.x + q.w - 20 : q.x + 20) : q.cx, ey: side ? q.y + 34 : q.y + q.h - 10 };
    };
  /* the puddle grows with the pile, the number stands in it */
  if (st.count && !hot) {
    const n = Math.min(30, st.count),
      [nx, ny, r] = numberAt(g);
    a.push(C(p.cx - 2 * u, p.cy + 38 * u, (49 + n) * u));
    if (!vic) a.push(L(p.cx + 30 * u, p.cy + 56 * u, 26 * u, nx, ny, r));
  }
  const help = st.level === 'assisted',
    live = mineNow(x)
      .filter((e) => !help || st.own === 'blind' || (hot ? e.c[0] === 15 : st.can(e.c[0])))
      .map((e) => ({ ...e, rise: (e.up ? 20 : 0) + 5 * edges(e.k) }));
  if (hot) {
    /* a thrown Joker: from one place over the pile to another */
    const m = myBox(x),
      reach = (i) => {
        const q = seat(i);
        a.push(B(q.x - 3, q.y - 5, q.w + 6, q.h + 8, 6), L(q.ex, q.ey, 20 * u + 4, p.cx, p.cy, 58 * u));
      };
    a.push(C(p.cx, p.cy, 88 * u));
    if (hot.from) reach(hot.from);
    else a.push(m, L(m.x + (port ? 0 : m.a), m.y - m.b, 20, p.cx, p.cy, 50 * u));
    if (hot.to) reach(hot.to);
    else {
      const mx = port ? 60 : m.x + m.a;
      a.push(
        B(s.x, s.y, s.w, s.h, 8),
        L(p.cx, p.cy + 40 * u, 56 * u, s.x + s.w / 2, s.y + 16, 60 * u + 10),
        m,
        L(port ? mx : s.x + 30, port ? sb - 20 : s.y + s.h / 2, 20, mx, m.y, 18),
      );
      if (help) live.forEach((e) => b.push(B(e.x - 7, e.y - e.rise - 7, e.w + 14, e.h + e.rise + 14, 6)));
    }
  } else if (!mine) {
    const q = seat(st.turn);
    a.push(B(q.x - 2, q.y - 4, q.w + 4, q.h + 6, 6));
    if (st.count) line.push(pour([q.ex, q.ey - 6, 26 * u + 4], [(q.ex + p.cx) / 2, (q.ey + p.cy) / 2], [p.cx, p.cy, 46 * u], 8 * u));
  } else if (quiet(st) || theirs(st)) {
    /* expert: it is my turn, and that is all it says */
    const q = g.strip;
    a.push(B(q.x, q.y, q.w, q.h, 6));
    if (st.count)
      line.push(
        port
          ? pour([286, g.at(344), 26], [296, g.at(420)], [290, q.y + 10, 30], 9)
          : pour([q.x + q.w - 20, q.y + 30, 26 * u], [(q.x + q.w + p.cx) / 2, (q.y + p.cy) / 2 + 20], [p.cx, p.cy, 46 * u], 8 * u),
      );
  } else {
    /* my turn: puddle, sentence, one pour. Assisted: a pool under the cards that may answer. Normal: the whole hand stands in one line */
    const sw = vic ? 272 : port ? 214 : 256,
      f = port ? 1 : 0.7;
    a.push(B(s.x, s.y, sw, s.h, 5));
    if (st.count) a.push(L(p.cx - 14 * u, p.cy + 60 * u, 36 * u, Math.min(p.cx - 14 * u, s.x + sw - 50), s.y + 12, 36 * u));
    if (live.length && !vic) {
      const last = Math.max(...live.map((e) => e.y + e.h)),
        low = live.filter((e) => e.y + e.h > last - 34),
        apart = low.map((e, i) => i && e.x - low[i - 1].x > 1.5 * Math.min(e.w, 75) + 20),
        run = low.slice(apart.lastIndexOf(true) + (apart.lastIndexOf(true) < 0 ? 1 : 0)),
        z = run[run.length - 1],
        sx = s.x + sw - (port ? 16 : 30);
      if (help) {
        live.forEach((e) => a.push(B(e.x - 5, e.y - e.rise - 4, e.w + 10, e.h + e.rise + 4 + 12 * f, 7)));
        a.push(L(run[0].x + 16, last + 3, 11 * f, z.x + z.w * 0.62, last + 3, 17 * f));
      } else
        new Set(live.map((e) => e.y)).forEach((y) => {
          const l = live.filter((e) => e.y === y),
            n = l[l.length - 1];
          a.push(B(l[0].x - 6, y + l[0].h - 20, n.x + n.w - l[0].x + 12, 20 + 12 * f, 5));
        });
      /* it falls right of the log. In normal it never ends at one card: at the edge or in the middle */
      const tx = port
          ? Math.min(345, Math.max(268, z.x + z.w * 0.5))
          : help
            ? Math.max(run[0].x + 24, Math.min(z.x + z.w - 24, sx))
            : (run[0].x + z.x + z.w) / 2,
        hit = run.reduce((m, e) => (Math.abs(e.x + e.w / 2 - tx) < Math.abs(m.x + m.w / 2 - tx) ? e : m)),
        on = tx > hit.x && tx < hit.x + hit.w,
        ty = on && help ? hit.y - hit.rise + 4 : last + 4,
        r = Math.max(5, 17 - (ty - sb) * 0.2),
        x0 = Math.abs(tx - sx) < 70 ? tx : sx - 8;
      a.push(L(x0 - 44, sb - 20 * f, 18 * f, x0 + 2, sb - 20 * f, 20 * f));
      line.push(pour([x0, sb - 20 * f, 19 * f], [tx, sb + 1], [tx, ty, on ? 21 * f + 4 : 9], r));
      if (!on) a.push(L(hit.x + hit.w / 2, last - 14, 30, tx, last + 2, 12));
      if (help)
        live.forEach((e) => {
          if (e.y + e.h > last - 34) return;
          const n = low.reduce((m, k) => (Math.abs(k.x - e.x) < Math.abs(m.x - e.x) ? k : m));
          line.push(pour([e.x + e.w / 2, e.y + e.h, 22], [n.x + n.w / 2, e.y + e.h + 8], [n.x + n.w / 2, n.y + 6, 20], 9));
        });
    }
  }
  return {
    main: a.length ? goo(a, g.W, g.H, 16, mine && !hot ? 2 : 3.6) : '',
    mine: b.length ? goo(b, g.W, g.H, 16, 3.6) : '',
    line,
    color: hot ? P : mine && !theirs(st) ? Y : MU,
  };
}
const SHEET = {
  land: [
    'M-900 46 210 42 560 45 1744 40 1744 256 520 260 230 257 -900 260z',
    'M-900 260 230 257 520 260 1744 256 1744 268 520 272 230 269 -900 271z',
  ],
  desk: [
    'M64 92 330 52 700 44 1010 50 1204 78 1244 300 1222 498 900 506 420 502 70 510 40 300z',
    'M70 510 420 502 900 506 1222 498 1217 518 900 526 420 522 76 530z',
  ],
};
function table(x) {
  const { g, st, vp } = x,
    b = 510 - g.low,
    [sheet, edge] = SHEET[vp] || [
      `M-900 113 120 109 262 112 1290 107 1290 ${b - 4} 292 ${b} 140 ${b - 4} -900 ${b}z`,
      `M-900 ${b} 140 ${b - 4} 292 ${b} 1290 ${b - 4} 1290 ${b + 36} 262 ${b + 40} 120 ${b + 36} -900 ${b + 39}z`,
    ],
    wall = { port: 142, land: 74 }[vp],
    f = x.desk && st.picker?.to === st.turn ? { main: '', mine: '', line: [], color: Y } : flow(x),
    picked = st.victim
      ? g.seats
          .slice(1)
          .map((q) => pa(goo([B(q.x, q.y - 4, q.w, (x.desk ? 64 : q.h) + 6, 6)], g.W, g.H, 16, 2), P))
          .join('')
      : '';
  return svg(
    g.W,
    g.H,
    pa(`M0 0H${g.W}V${g.H}H0z`, FLO) +
      (wall ? pa(`M-900 -600H${g.W + 900}V${wall}H-900z`, WALL) : '') +
      `<g transform="scale(${x.desk ? 0.769 : 1} 1)">${pa(sheet, TAB)}${pa(edge, RIM)}</g>` +
      `<g class="flow"><g class="run">${pa(f.main, f.color)}${f.line.map((d) => pa(d, st.turn || theirs(st) ? MU : Y)).join('')}</g>${f.mine ? pa(f.mine, Y) : ''}</g>` +
      (picked && `<g class="pinks">${picked}</g>`) +
      (x.desk && st.picker ? pickerStem(x) : ''),
  );
}

/* ---------------------------------------------------------------- people */
const plainCard = (c, o, x) => face(c, { ...o, level: x.st.level, powers: x.st.powers });
const chips = (list, w, x) =>
  list
    .map((r) => `<i style="width:${w}px;height:${Math.round(w * 1.4)}px">${plainCard([r, 'S'], { w, h: Math.round(w * 1.4), role: 'chip' }, x)}</i>`)
    .join('');
/* a strip under the name says what is up with somebody. One at a time, the most important one */
const strip = (p, x) =>
  p.off
    ? chip('Offline', K, W)
    : p.out
      ? chip('Out ' + nth[p.place], x.st.victim ? W : G)
      : p.done
        ? chip('Ready', W)
        : nextUp(x.st) === p.seat
          ? chip('Next', G)
          : p.drunk
            ? chip('Drunk', DRUNK)
            : '';
function seat(p, x, b) {
  const { desk, land, st } = x,
    hit = st.joker?.from === p.seat,
    nar = b.w < (land ? 126 : 90),
    out = p.out,
    col = p.off ? mix(TAB, W, 0.3) : p.color,
    lit = hit || st.joker?.to === p.seat || st.victim || (p.turn && !st.joker),
    fg = desk && st.picker?.to === p.seat ? W : lit ? K : out ? G : W,
    mood = hit ? 'grin' : '',
    tall = p.fresh || p.drunk,
    gone = out ? (st.victim ? ' ou' : ' ou gone') : '',
    tag = strip(p, x);
  /* one object for the hand: a few backs, the front one carries the number */
  const fan = (cw, s, dh) => {
    if (out) return '';
    const m = Math.max(1, Math.min(nar ? 2 : 3, p.hand)),
      w = cw + s * (m - 1),
      h = Math.round(cw * 1.4);
    if (!p.hand) return `<span class="fan none" style="width:${w}px;height:${h}px"><b style="left:0;width:${cw}px;height:${h}px"></b></span>`;
    return `<span class="fan" style="width:${w}px;height:${h}px">${Array.from({ length: m }, (_, i) => `<i style="left:${i * s}px">${slab(cw, h, col, { s: i, line: K, lw: 1.5 })}</i>`).join('')}<b style="left:${w - cw}px;width:${cw}px;height:${h}px">${word('' + p.hand, fit('' + p.hand, cw - 5, dh), K)}</b></span>`;
  };
  /* the three on the table: open cards on closed ones, each keeps its place */
  const mini = (w) => {
    if (out) return '';
    const h = Math.round(w * 1.4);
    return `<span class="mini">${[0, 1, 2]
      .map((j) => {
        const c = p.up[j],
          d = p.down[j];
        return `<i style="width:${w}px;height:${h}px">${d ? `<u class="${c ? '' : 'sole'}" style="background:${col}"></u>` : ''}${c ? plainCard(c, { w, h, role: 'reserve' }, x) : ''}</i>`;
      })
      .join('')}</span>`;
  };
  if (desk)
    return `<div class="pl desk${gone}" style="color:${fg}">${headSvg(p, p.fresh ? 80 : 58, { mood })}${nameTag(p, 24, tag ? 110 : 160)}${tag}</div>`;
  if (land)
    return `<div class="pl land${nar ? ' nar' : ''}${gone}" style="color:${fg}">${headSvg(p, p.fresh ? 58 : 44, { mood })}${nameTag(p, nar ? 13 : 15, b.w - (nar ? 74 : 78))}${tag}${fan(nar ? 21 : 22, 2.4, 16)}${mini(19)}</div>`;
  return `<div class="pl port${nar ? ' nar' : ''}${gone}" style="color:${fg}"><div class="r1">${headSvg(p, (nar ? 45 : 60) + (tall ? 12 : 0), { mood, sink: tall ? (nar ? 164 : 158) : nar ? 124 : 122 })}${fan(nar ? 23 : 31, nar ? 2 : 5, nar ? 17 : 22)}</div>${nameTag(p, nar ? 14 : 16, b.w - 8)}${tag}${mini(nar ? 20 : 25)}</div>`;
}
function me(x) {
  const { st, g } = x,
    p = st.players[0],
    { x: X, y, h } = g.mine,
    q = quiet(st);
  if (p.out && st.own !== 'watch') return '';
  const tag = p.off
    ? chip('Offline', K, W)
    : p.out
      ? chip('Out ' + nth[p.place], G)
      : nextUp(st) === 0
        ? chip('Next', G)
        : p.done
          ? chip('Ready', W)
          : p.drunk
            ? chip('Drunk', DRUNK)
            : '';
  return `<div class="me" style="left:${X}px;top:${y}px;height:${h}px;color:${q || (st.joker && st.joker.to * st.joker.from === 0) || (st.own === 'watch' && !st.turn) ? K : W}">${headSvg(p, h, { mood: st.joker?.from === 0 ? 'grin' : '' })}${q ? '' : nameTag(p, x.desk ? 24 : 18, x.port ? 118 : x.land ? 96 : 118) + tag}</div>`;
}

/* ---------------------------------------------------------------- words and buttons */
function prompt(x) {
  const { st, g, port, land } = x,
    p = st.prompt,
    s = promptBox(x);
  if (st.joker?.to === 0) {
    const o = { lean: 0.16, jit: 2, seed: 3 },
      h = port ? 38 : land ? 30 : 42,
      name = st.players[st.joker.from].name;
    return at(
      s,
      `<div class="shout">${word(name, fit(name, port ? 344 : land ? 210 : 240, h, o), K, o)}<div><span>sends you</span>${word('' + st.joker.n, port ? 36 : h + 4, K, o)}<span>card${st.joker.n === 1 ? '' : 's'}</span></div></div>`,
      'prompt danger',
      { z: 80 },
    );
  }
  if (!p) return '';
  const you = p.tone === 'you',
    big = you ? (st.victim ? 30 : port ? 40 : 30) : 20,
    w = you ? (st.victim ? 272 : port ? 214 : 256) : theirs(st) && port ? 246 : g.prompt.w,
    also =
      p.also?.length && st.level === 'assisted' && !st.players[0].out && !theirs(st)
        ? `<div class="also"><span>or</span>${chips(p.also, port ? 24 : 22, x)}</div>`
        : '';
  if (quiet(st)) return at(g.prompt, '<div class="pr own"><strong>Your turn</strong></div>', 'prompt you', { z: 80 });
  const words = p.pre + (p.big || '') + (p.post || ''),
    full = you ? (port ? 30 : 25) : 22,
    size = Math.min(full, (full * (w - (you ? 24 : also ? 130 : 12))) / (textWidth(words, full) + (p.big ? 14 : 0)));
  return at(
    g.prompt,
    `<div class="pr ${you ? 'you' : 'wt'}"><div style="${you ? `width:${w}px` : ''}">${you && p.act ? `<em>${p.act}</em>` : ''}<strong style="font-size:${size.toFixed(1)}px">${esc(p.pre)}${p.big ? word(p.big, (big * size) / full, you ? K : W) : ''}${esc(p.post || '')}</strong></div>${also}</div>`,
    'prompt ' + p.tone,
    { z: 80 },
  );
}
/** Throw what? The ranks as they will lie there. */
const throwing = (st) => {
  const all = [...st.hand, ...st.players[0].up.filter(Boolean)],
    r = st.sel.map((id) => all.find((c) => c[2] === id)?.[0]).filter(Boolean);
  return r.length > 4
    ? `${rankName(r[0])}${new Set(r).size > 1 ? rankName(r[1]) : ''} ×${new Set(r).size > 1 ? r.length / 2 : r.length}`
    : r.map(rankName).join(' ');
};
const action = (id, q, label, { ranks, note, quiet: eat, hot } = {}) =>
  at(
    q,
    `${eat ? slab(q.w, q.h, hot ? K : 'none', { s: 2, line: hot ? P : G }) : slab(q.w, q.h, Y, { s: 1 })}<span class="bt ${eat ? 'eat' : 'go'}${hot ? ' hot' : ''}"><span>${label}</span>${ranks ? word(ranks, fit(ranks, q.w - 104, 30), K) : ''}${note ? `<small>${note}</small>` : ''}</span>`,
    'btn',
    { z: 90, tag: 'button', attrs: `data-do="${id}"` },
  );
const hint = (q, t) => at(q, t, 'tip', { z: 61 });
const outline = (q, t) => at(q, `${slab(q.w, q.h, 'none', { s: 1, line: mix(FLO, W, 0.4) })}<span>${t}</span>`, 'gh', { z: 61 });
/* the buttons are always at the same places, and one alone on a phone is as wide as two. Nothing to press: only what I can do meanwhile */
function buttons(x) {
  const { st, g, port } = x,
    wide = port ? { x: 10, y: g.go.y, w: 370, h: g.go.h } : g.go;
  if (st.own === 'watch') {
    const q = g.eat, // the words beside it need the rest
      half = { ...q, w: q.w / 2 - 4 },
      two = st.kick && !st.vote,
      sure = st.kick?.sure,
      l = two && !port ? half : q,
      k = port ? { ...q, y: q.y - 58, h: 48 } : { ...half, x: q.x + half.w + 8 };
    return (
      at(l, btn('leave', l.w, l.h, 'Leave', 'none', G), '', { z: 90 }) +
      (two ? at(k, btn('out', k.w, k.h, sure ? 'Sure?' : 'Kick', sure ? P : 'none', sure ? '' : G), '', { z: 90 }) : '')
    );
  }
  if (st.own === 'swap') return st.players[0].done ? hint(wide, st.waiting) : action('ready', wide, 'Ready');
  if (st.joker?.to === 0)
    return (
      action('parry', g.parry, 'Parry', { note: st.level === 'assisted' ? 'send it back' : '' }) +
      action('accept', g.eatJ, 'Eat pile', { quiet: true, hot: true })
    );
  if (st.players[0].out) return '';
  if (st.turn || st.joker) return (x.desk && st.picker) || st.joker || st.turn < 0 ? '' : hint(wide, 'Tap a player to throw an emoji.');
  if (st.victim || st.aim) return '';
  if (st.stuck) return action('eat', port ? wide : g.eat, 'Eat pile'); // nothing fits: only one thing to do, so that one is yellow
  const eat = st.take ? action('eat', g.eat, 'Eat pile', { quiet: true }) : '',
    go = eat ? g.go : wide;
  if (st.own === 'blind') return eat + (st.sel.length ? action('throw', go, 'Flip') : '');
  return eat + (st.sel.length ? action('throw', go, 'Throw', { ranks: throwing(st) }) : outline(go, 'Pick a card'));
}
/** On phones the last entries of the chat lie on the table and open it. What lies on the pile is not told again. */
export const entry = (e) =>
  e.move || e.sys ? esc(e.text) : `<b${e.seat >= 0 ? ` style="color:${tint(e.color, 0.5)}"` : ''}>${esc(e.name)}</b> ${esc(e.text)}`;
function log(x) {
  const { st, g } = x;
  if (x.desk || st.own === 'swap' || st.vote || (st.joker?.to === 0 && x.port)) return '';
  const l = st.log,
    k = st.thrower == null ? -1 : l.findLastIndex((e) => e.move);
  return at(
    g.log,
    `<button class="lg" data-do="chat" aria-label="Open chat">${l
      .filter((_, i) => i !== k)
      .slice(-g.log.lines)
      .map((e) => `<span class="${e.move || e.sys ? 'mv' : 'ms'}">${entry(e)}</span>`)
      .join('')}</button>`,
    'log',
  );
}
const top = (x) =>
  x.desk
    ? ''
    : at(
        x.g.top,
        `<div class="tp">${icb('help', 'Help')}${icb('settings', 'Settings')}${icb('chat', x.st.unread ? `Chat, ${x.st.unread} new` : 'Chat', x.st.unread ? `<em>${Math.min(99, x.st.unread)}</em>` : '')}</div>`,
        'top',
        { z: 95 },
      );

/* ---------------------------------------------------------------- my own area when it is not a hand */
const mine = (q, c, x, { up, dead, attrs }) =>
  at(
    { ...q, y: q.y - (up ? 20 : 0) },
    plainCard(c, { w: q.w, h: q.h, role: 'hand', dead, count: 1, strip: q.w }, x),
    'card' + (up ? ' up' : '') + (dead ? ' dead' : ''),
    { tag: 'button', attrs: `${attrs} data-k="c${c[2]}" aria-label="${sayRank(c[0])}"` },
  );
const under = (q, i, color, dx = 5, dy = 6) =>
  at({ ...q, x: q.x + dx, y: q.y + dy }, back({ w: q.w, h: q.h, color }), 'card down', { attrs: `data-k="d${i}"` });
function own(x) {
  const { st, g } = x,
    p = st.players[0],
    say = (q, t, cls = '') => at(q, t, 'lb ' + cls);
  if (st.own === 'swap') {
    const done = p.done;
    return (
      say(g.say, done ? 'You are ready.' : 'Tap a card in each row to swap them.', 'big') +
      say(g.l1, 'On the table') +
      g.mid.map((q, i) => (p.down[i] ? under(q, i, p.color) : '')).join('') +
      g.mid.map((q, i) => (p.up[i] ? mine(q, p.up[i], x, { up: st.picked === p.up[i][2], attrs: `data-up="${p.up[i][2]}"` }) : '')).join('') +
      say(g.l2, 'In your hand') +
      g.slots
        .map((q, i) => (st.hand[i] ? mine(q, st.hand[i], x, { up: st.picked === st.hand[i][2], attrs: `data-card="${st.hand[i][2]}"` }) : ''))
        .join('')
    );
  }
  if (st.own === 'up')
    return (
      say(g.l2, 'Your open cards') +
      g.slots.map((q, i) => (p.down[i] ? under(q, i, p.color) : '')).join('') +
      g.slots
        .map((q, i) =>
          p.up[i] ? mine(q, p.up[i], x, { up: st.sel.includes(p.up[i][2]), dead: dead(x, p.up[i][0]), attrs: `data-card="${p.up[i][2]}"` }) : '',
        )
        .join('')
    );
  if (st.own === 'blind')
    return (
      say(g.l2, st.turn ? 'Your closed cards' : 'Flip one. No peeking.', 'hot') +
      g.slots
        .map((q, i) =>
          p.down[i]
            ? at(
                { ...q, y: q.y - (st.sel[0] === i ? 20 : 0) },
                back({ w: q.w, h: q.h, color: p.color }),
                'card down' + (st.sel[0] === i ? ' up' : ''),
                { tag: 'button', attrs: `data-blind="${i}" data-k="d${i}" aria-label="Closed card ${i + 1}"` },
              )
            : '',
        )
        .join('')
    );
  /* watching: their place, their open cards, their hand from behind */
  const n = Math.min(6, p.hand),
    [w, h, sx] = [70, 98, 26],
    q0 = { x: g.cx - (w + sx * (n - 1)) / 2, y: x.desk ? 546 : x.land ? 280 : g.at(572), w, h };
  return (
    reserve(x) +
    Array.from({ length: n }, (_, i) =>
      at({ ...q0, x: q0.x + i * sx }, back({ w, h, color: p.color, count: i === n - 1 && p.hand > 6 ? p.hand : null }), 'card', {
        attrs: 'data-k="w"',
      }),
    ).join('') +
    say(g.tip, "You're watching. Tap a player to sit behind them.", 'tp2')
  );
}
/* in assisted a card that does not fit steps back */
const dead = (x, r) => {
  const { st } = x;
  if (st.level !== 'assisted') return false;
  if (st.joker) return st.joker.to === 0 && r !== 15;
  return !st.turn && !st.victim && !st.aim && !st.can(r);
};
const reserve = (x) => {
  const { st, g } = x,
    p = st.players[0];
  return p.out
    ? ''
    : g.reserve
        .map(
          (q, i) =>
            (p.down[i]
              ? at({ ...q, x: q.x + 4, y: q.y + 4 }, back({ w: q.w, h: q.h, color: p.color }), 'card back mydown', { attrs: `data-k="d${i}"` })
              : '') +
            (p.up[i]
              ? at(q, plainCard(p.up[i], { w: q.w, h: q.h, role: 'reserve' }, x), 'card face reserve mine', { attrs: `data-k="c${p.up[i][2]}"` })
              : ''),
        )
        .join('');
};

/* ---------------------------------------------------------------- what opens on top */
const emos = (w, h, f = () => 0) =>
  EMOJI.map((e, i) => `<button data-emoji="${i}" style="width:${w}px;height:${h}px;margin:0 ${f(i, 8)}px 0 ${f(i, 5)}px">${e}</button>`).join('');
/* the seat I tapped and the picker are one dark piece with common edges */
const pickerStem = (x) => {
  const q = x.g.seats[x.st.picker.to],
    p = x.g.pick,
    [a, b] = [p.x, p.x + p.w];
  return pa(`M${a} ${q.y - 6} ${b} ${q.y - 9} ${b} ${p.y + 12} ${a} ${p.y + 12}z`, DK);
};
function picker(x) {
  const { g, st } = x,
    q = g.pick,
    { to, out, sure } = st.picker,
    name = esc(st.players[to].name),
    word2 = sure ? 'Sure?' : out === 'kick' ? 'Kick them out' : 'Vote them out',
    kick = out
      ? btn('out', 4 * q.cw - 2, q.ch - 2, word2, sure ? P : 'none', sure ? '' : G).replace(
          '<button',
          `<button aria-label="${out === 'kick' ? 'Kick' : 'Vote out'} ${name}"`,
        )
      : '';
  return `<div class="ov pi" style="left:${q.x}px;top:${q.y}px;width:${q.w}px;height:${q.h}px"><svg class="sl" width="${q.w}" height="${q.h}">${pa(`M0 0H${q.w}V${q.h - 3}L${q.w * 0.6} ${q.h} 0 ${q.h - 2}z`, DK)}</svg><div class="em pk" role="group" aria-label="Throw at ${name}" style="left:${(q.w - q.cols * q.cw) / 2}px;top:${q.pad}px;width:${q.cols * q.cw}px">${emos(q.cw, q.ch)}${kick}</div></div>`;
}
const grid = ({ port, land }, cls = '') => {
  const [w, h] = port ? [72, 58] : land ? [58, 56] : [70, 80];
  return `<div class="em${cls}" style="width:${(port ? 5 : 7) * w}px">${emos(w, h, port ? (i, k) => (i === k ? 36 : 0) : undefined)}</div>`;
};
/** The emojis for one player on a phone: a drawer over my cards, where they also lie once I am out. It is a layer of its own, so opening it
    neither moves nor stops anything on the table. */
export function drawer(x) {
  const { g, st, port } = x;
  if (!st.picker || x.desk) return '';
  const { to, out, sure } = st.picker,
    { name } = st.players[to],
    q = g.seats[to],
    y = port ? g.tray.y + 8 : 252,
    h = g.H - y,
    room = port ? g.W - 80 - (out ? 108 : 0) : 230,
    words = 'Throw at ' + name,
    size = nameSize(words, port ? 30 : 28, room),
    kick = out
      ? btn('out', 100, 44, sure ? 'Sure?' : out === 'kick' ? 'Kick' : 'Vote out', sure ? P : 'none', sure ? '' : G).replace(
          '<button',
          `<button aria-label="${out === 'kick' ? 'Kick' : 'Vote out'} ${esc(name)}"`,
        )
      : '';
  return `<div class="dr" role="group" aria-label="Throw at ${esc(name)}"><div class="fr" style="left:${q.x - 4}px;top:${q.y - 6}px;width:${q.w + 8}px;height:${q.h + 10}px">${slab(q.w + 8, q.h + 10, 'none', { s: 1, line: W, lw: 3 })}</div><div class="dw ${x.vp}" style="top:${y}px;height:${h}px"><svg class="sl" width="${g.W}" height="${h}">${pa(`M-900 3 90 0 ${g.W - 120} 4 ${g.W + 900} 1V${h + 900}H-900z`, DK)}</svg><div class="dh"><b style="font-size:${size.toFixed(1)}px">${esc(words)}</b>${kick}</div>${grid(x)}${icb('close', 'Close')}</div></div>`;
}
function bench(x) {
  const { st } = x,
    lost = st.rules.jokers;
  return `<div class="bn ${x.vp}"><div class="bh"><b>You're out. ${nth[st.players[0].place]}!</b><span>${st.throwing == null ? 'Pick one, then tap a player.' : 'Now tap a player.'}</span></div>${grid(x, st.throwing == null ? '' : ' chosen').replace(`data-emoji="${st.throwing}"`, `data-emoji="${st.throwing}" aria-pressed="true"`)}${lost ? '<small>A Joker can still bring you back.</small>' : ''}</div>`;
}
/** The vote about somebody. Next to the table on a phone, in the chat column on a desk. */
export function voteCard(v, w, port) {
  const t = v.me ? 'They want you out' : `Vote ${v.name} out?`,
    iw = w - (port && v.canVote ? 188 : 24),
    bw = port ? 96 : iw * 0.62,
    size = Math.min(port ? 22 : 24, ((port ? 22 : 24) * (iw - 44)) / textWidth(t, port ? 22 : 24)),
    why = v.me
      ? v.swap
        ? 'Press Ready to stay.'
        : 'Make a move to stay.'
      : `${v.why === 'afk' ? "They're away" : "They're offline"}.${port && !v.canVote ? '' : ' A bot takes over.'}`,
    so = v.canVote ? '' : `${port ? ' ' : '<br>'}${v.yes} of ${v.need} voted yes.`,
    press = (id, bw2, t2, fill, line, sub) => btn(id, bw2, 46, t2, fill, line, sub).replace('<button', `<button aria-pressed="${v.mine === id}"`);
  return (
    `<p style="width:${iw}px"><b style="font-size:${size.toFixed(1)}px">${esc(t)}</b><span class="vs">${v.left} s</span><br>${why}${so}</p>` +
    (v.canVote
      ? `<div>${press('yes', bw, 'Yes', v.mine === 'yes' ? W : Y, '', `${v.yes} of ${v.need}`)}${press('no', port ? 56 : iw - bw - 8, 'No', v.mine === 'no' ? W : 'none', v.mine === 'no' ? '' : G)}</div>`
      : '')
  );
}
function above(x) {
  const { st, g, port, land } = x;
  let s = '';
  if (st.picker && x.desk) s += picker(x);
  if (st.vote && g.vote)
    s += `<div class="ov vt" style="left:${g.vote.x}px;top:${g.vote.y}px;width:${g.vote.w}px;height:${g.vote.h}px">${slab(g.vote.w, g.vote.h, DK, { s: 1 })}${voteCard(st.vote, g.vote.w, port)}</div>`;
  if (st.offline) {
    const y = port ? g.at(384) : land ? 204 : 426,
      h = port ? 58 : land ? 50 : 64;
    s += `<div class="off"></div><div class="ov of" style="left:-4px;top:${y}px;width:${g.W + 8}px;height:${h}px">${slab(g.W + 8, h, INK, { s: 1 })}<b>Connection lost. Trying again...</b></div>`;
  }
  return s && `<div class="on-top">${s}</div>`;
}

/* ---------------------------------------------------------------- the picture */
export function render(st, vp, height) {
  const g = place(vp, st, height),
    x = { st, g, vp, [vp]: true },
    out = [];
  st.players.forEach((p) => (p.turn = st.turn === p.seat));
  out.push(at({ x: 0, y: 0, w: g.W, h: g.H }, table(x), 'table'));
  const cls = (p) => (p.turn ? ' turn' : '') + (p.out ? ' out' : '');
  st.players.slice(1).forEach((p) => {
    const b = g.seats[p.seat],
      tap = {
        z: x.desk && p.off && st.picker?.to === p.seat && st.picker.out ? 101 : 0,
        attrs: `data-seat="${p.seat}" role="button" tabindex="0" aria-label="${esc(p.name)}"`,
      };
    if (vp !== 'desk') return out.push(at(b, seat(p, x, b), 'seat' + cls(p), tap));
    out.push(at({ ...b, h: 60 }, seat(p, x, b), 'seat' + cls(p), tap));
    if (p.out) return;
    /* one object for the hand: up to five backs, the front one carries the number */
    const k = Math.min(5, p.hand),
      w = 46,
      color = p.off ? mix(TAB, W, 0.3) : p.color;
    for (let j = 0; j < k; j++) {
      const d = j - (k - 1) / 2;
      out.push(
        at(
          { x: b.x + 125 + d * 16 - w / 2, y: b.y + 62 + d * d * 0.25, w, h: 64, r: d * Math.min(4, 40 / k) },
          back({ w, h: 64, color, cut: p.abs, count: j === k - 1 ? p.hand : null }),
          'card back opp s' + p.seat,
        ),
      );
    }
    [0, 1, 2].forEach((j) => {
      const q = { x: b.x + 125 - 66 + j * 46, y: b.y + 130, w: 40, h: 56 };
      if (p.down[j])
        out.push(
          at({ ...q, x: q.x + 3, y: q.y + 6 }, back({ w: 40, h: 56, color, cut: p.abs }), 'card back res s' + p.seat, {
            attrs: `data-k="${p.seat}d${j}"`,
          }),
        );
      if (p.up[j])
        out.push(
          at(q, plainCard(p.up[j], { w: 40, h: 56, role: 'reserve' }, x), 'card face reserve res s' + p.seat, { attrs: `data-k="${p.seat}u${j}"` }),
        );
    });
  });
  const layers = Math.min(3, st.stock);
  for (let i = layers - 1; i >= 0; i--)
    out.push(
      at({ ...g.deck, x: g.deck.x + i * 2, y: g.deck.y + i * 3 }, back({ w: g.deck.w, h: g.deck.h, count: i ? null : st.stock }), 'card back deck'),
    );
  if (!st.own) out.push(reserve(x));
  /* the pile: every card keeps its face and the place where it landed. Only the one on top lies in the middle */
  const last = st.pile.length - 1,
    lay = heap(st.pile, st.count, rnd),
    { pile } = g;
  st.pile.forEach((c, i) => {
    const q = lay[i],
      isTop = i === last,
      tag = isTop && st.thrower != null && !st.joker && !st.aim ? st.players[st.thrower] : null;
    out.push(
      at(
        { x: pile.cx - pile.w / 2 + q.x * pile.w, y: pile.cy - pile.h / 2 + q.y * pile.h, w: pile.w, h: pile.h, r: q.r },
        plainCard(c, { w: pile.w, h: pile.h, tag }, x),
        'card face pile' + (isTop ? ' top' : ''),
        { z: 20 + i },
      ),
    );
  });
  if (st.count && !st.joker && !st.victim && !st.aim) {
    const [cx, cy, r] = numberAt(g),
      s = r * 1.2,
      q = cut('' + st.count, s),
      f = Math.min(1, (1.5 * r) / q.w),
      z = r + 1;
    out.push(
      at(
        { x: pile.cx - pile.w / 2, y: pile.cy - pile.h / 2, w: pile.w, h: pile.h },
        `<svg class="num" role="img" aria-label="${st.count} cards" style="left:${cx - pile.cx + pile.w / 2 - z}px;top:${cy - pile.cy + pile.h / 2 - z}px" width="${2 * z}" height="${2 * z}" viewBox="${-z} ${-z} ${2 * z} ${2 * z}">${pa('M-50 -90 45 -100 98 -40 92 50 40 100 -55 90 -100 35 -95 -45z', st.turn || theirs(st) ? MU : Y, `transform="scale(${r / 100})"`)}<g transform="scale(${f.toFixed(3)}) translate(${-q.w / 2} ${-s / 2})">${pa(q.d, K)}</g></svg>`,
        'pile-over',
        { z: 40 },
      ),
    );
  }
  out.push(log(x), me(x));
  if (st.own) out.push(`<div class="own">${own(x)}</div>`);
  g.hand.forEach((e, j) => {
    const d = dead(x, e.c[0]) || !!st.victim,
      y = e.y + (e.up ? -20 : d ? 8 : 0),
      next = g.hand.slice(j + 1).find((n) => n.y === e.y && n.x > e.x);
    out.push(
      at(
        { x: e.x, y, w: e.w, h: e.h },
        plainCard(e.c, { w: e.w, h: e.h, role: 'hand', dead: d, idle: st.turn > 0, count: e.k, strip: Math.round(next ? next.x - e.x : e.w) }, x),
        'card face hand' + (d ? ' dead' : '') + (st.victim ? ' faint' : '') + (e.up ? ' up' : ''),
        { z: 50 + j, tag: 'button', attrs: `data-hand="${j}" aria-label="${sayRank(e.c[0])}${e.k > 1 ? ', ' + e.k : ''}" aria-pressed="${e.up}"` },
      ),
    );
  });
  out.push(prompt(x), buttons(x));
  if (st.players[0].out && st.own !== 'watch') out.push(at(g.tray, bench(x), 'bench', { z: 60 }));
  out.push(top(x), above(x), drawer(x));
  return { html: out.join(''), x };
}
