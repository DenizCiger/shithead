/* Where everything lies. Three stages with fixed coordinates: port (a phone held upright), land (a phone on its side) and desk.
   The page scales the stage to the window, so nothing in here depends on the real size, except how tall an upright phone is.
   place(vp, st) returns boxes { x, y, w, h } in stage pixels. Same state, same boxes: nothing jumps by itself. */

import { textWidth } from './paper.js';

export const STAGE = { port: [390, 844], land: [844, 390], desk: [1280, 720] };
/** The table's own part of a desk. The rest is the chat, always. */
export const DESK_W = 980;
/** An upright phone shows between this and that: browsers take away a lot of height. */
export const PORT_H = [724, 880];

const box = ([x, y, w, h]) => ({ x, y, w, h });
/* a row of cards, as wide apart as they fit, but never more than max */
const row = (list, x0, x1, y, w, max) => {
  const step = list.length < 2 ? 0 : Math.min(max, (x1 - x0 - w) / (list.length - 1)),
    x = (x0 + x1 - w - step * (list.length - 1)) / 2;
  return list.map((e, i) => ({ ...e, x: x + i * step, y, w, h: Math.round(w * 1.4) }));
};
/** Equal ranks on one another. The hand comes sorted. */
export function stacks(hand) {
  const out = [];
  for (const c of hand) {
    const last = out[out.length - 1];
    if (last && last.c[0] === c[0]) {
      last.k++;
      last.cards.push(c);
    } else out.push({ c, k: 1, cards: [c] });
  }
  return out;
}

/** Expert keeps my turn to my own place: no yellow under cards, only under my head. */
export const quiet = (st) => st.level === 'expert' && !!st.my;
/** I only watch, and the one in front of me is on. That is their turn, not mine. */
export const theirs = (st) => st.own === 'watch' && !st.turn && !st.joker;

/* my three cards when they are not a hand: [w, h, gap, y], then the words that go with them */
const OWN = {
  port: {
    up: [88, 123, 10, 588],
    blind: [88, 123, 10, 588],
    mid: 324,
    cx: 195,
    say: [16, 188, 296, 60],
    l1: [55, 294, 272, 22],
    l2: [55, 547, 272, 22],
    tip: [156, 774, 224, 58],
  },
  land: {
    up: [72, 101, 10, 276],
    blind: [78, 109, 12, 272],
    mid: 90,
    cx: 324,
    say: [594, 90, 236, 84],
    l1: [62, 128, 134, 24],
    l2: [62, 304, 134, 44],
    tip: [664, 266, 172, 48],
  },
  desk: {
    up: [94, 132, 12, 540],
    blind: [104, 146, 14, 530],
    mid: 292,
    cx: 456,
    say: [144, 232, 624, 32],
    l1: [356, 438, 156, 28],
    l2: [46, 636, 220, 28],
    tip: [726, 540, 250, 76],
  },
};
/* eat and throw; eat and parry when a Joker comes; my head */
const PLACES = {
  port: {
    eat: [10, 774, 130, 58],
    go: [148, 774, 232, 58],
    eatJ: [199, 762, 181, 72],
    parry: [10, 762, 181, 72],
    mine: [12, 492, 0, 52],
    strip: [5, 480, 380, 66],
  },
  land: {
    eat: [664, 324, 172, 56],
    go: [664, 252, 172, 64],
    eatJ: [664, 288, 172, 88],
    parry: [664, 188, 172, 88],
    mine: [62, 180, 0, 70],
    strip: [56, 178, 260, 76],
  },
  desk: {
    eat: [726, 640, 250, 52],
    go: [726, 540, 250, 76],
    eatJ: [726, 640, 250, 52],
    parry: [726, 540, 250, 76],
    mine: [14, 536, 0, 72],
    strip: [16, 530, 212, 84],
  },
};
const DESK_SEATS = {
  1: [[367, 12]],
  2: [
    [81, 60],
    [653, 60],
  ],
  3: [
    [8, 170],
    [367, 12],
    [726, 170],
  ],
  4: [
    [8, 220],
    [168, 12],
    [566, 12],
    [726, 220],
  ],
  5: [
    [8, 322],
    [8, 96],
    [367, 12],
    [726, 96],
    [726, 322],
  ],
};

export function place(vp, st, height = STAGE.port[1]) {
  const others = st.players.length - 1,
    hand = st.hand,
    list = stacks(hand),
    [W, H0] = STAGE[vp],
    g = { vp, W, H: vp === 'port' ? height : H0, seats: [] };
  for (const [k, v] of Object.entries(PLACES[vp])) g[k] = box(v);
  /* what a shorter phone gives up: the air around the pile and a line of the log. The place for my cards is always equally high */
  const less = vp === 'port' ? (H0 - height) / (H0 - PORT_H[0]) : 0,
    [air, line, gap] = vp === 'port' ? [102 * less - 40, 18 * less, 40] : [0, 0, 0];
  g.low = air + line;
  g.at = (y) =>
    y <= 160 ? y : y < 382 ? 160 + ((y - 160) * (222 - air)) / 222 : y < 445 ? y - air : y < 740 ? y - air - line : y - air - line - gap;

  if (vp === 'port') {
    const space = 6,
      w = Math.min(118, (W - 16 - space * (others - 1)) / others),
      x0 = (W - (w * others + space * (others - 1))) / 2,
      u = Math.min(1.15, 1 - (0.2 * air) / 62);
    for (let i = 0; i < others; i++) g.seats[i + 1] = { x: x0 + i * (w + space), y: 54, w, h: 106, cx: x0 + i * (w + space) + w / 2, cy: 160 };
    g.top = { x: 0, y: 0, w: W, h: 50 };
    g.pile = { cx: 206, cy: g.at(280), w: 112 * u, h: 157 * u };
    g.deck = { x: 322, y: g.at(280) - 48, w: 52, h: 73 };
    for (const k of ['eat', 'go', 'eatJ', 'parry', 'mine', 'strip']) g[k].y = g.at(g[k].y);
    g.reserve = [0, 1, 2].map((i) => ({ x: 250 + i * 45, y: g.at(481), w: 40, h: 56 }));
    g.prompt = { x: 12, y: g.at(382), w: 366, h: 62 };
    const lines = line > 4 ? 1 : 2,
      up = quiet(st) || st.players[0].drunk ? 17 : 0;
    /* the glass on my head reaches up to here: the lines go above it, a single line beside it */
    const beside = lines === 1 && up && !quiet(st) ? 42 : 0;
    g.log = { x: 16 + beside, y: g.mine.y - 1 - 22 * lines - (beside ? 0 : up), w: 232 - beside, h: 22 * lines, lines };
    g.tray = { x: 0, y: g.at(536), w: W, h: g.H - g.at(536) };
    const rows = (a, b) => [...row(a, 8, W - 8, g.at(557), 50, 54), ...row(b, 8, W - 8, g.at(650), 50, 54)],
      /* few cards are bigger, and one row lies in the middle between my place and the buttons */
      lay = (l) =>
        l.length <= 6
          ? row(
              l,
              8,
              W - 8,
              ...[
                [g.at(571), 96, 102],
                [g.at(578), 88, 94],
                [g.at(590), 70, 75],
                [g.at(599), 58, 63],
              ][Math.max(0, l.length - 3)],
            )
          : rows(l.slice(0, Math.ceil(l.length / 2)), l.slice(Math.ceil(l.length / 2)));
    g.hand = lay(list);
    /* two rows break in the middle. Where that would sort the hand into can and can't, only assisted may do it */
    const n = g.hand.length,
      k = n >> 1;
    if (n > 6 && st.level !== 'assisted')
      g.hand = g.hand.map((e, i) => {
        const b = i >= k;
        return { ...e, x: (W - 54 * (b ? n - k : k) + 4) / 2 + (i - (b ? k : 0)) * 54, y: g.at(b ? 650 : 557) };
      });
  } else if (vp === 'land') {
    const space = 6,
      w = Math.min(130, (640 - space * (others - 1)) / others),
      x0 = 60 + (724 - (w * others + space * (others - 1))) / 2;
    for (let i = 0; i < others; i++) g.seats[i + 1] = { x: x0 + i * (w + space), y: 6, w, h: 66, cx: x0 + i * (w + space) + w / 2, cy: 72 };
    g.top = { x: 0, y: 0, w: 52, h: 144 };
    g.pile = { cx: 410, cy: 146, w: 78, h: 109 };
    g.deck = { x: 520, y: 112, w: 44, h: 62 };
    g.reserve = [0, 1, 2].map((i) => ({ x: 62 + i * 46, y: 112, w: 42, h: 59 }));
    /* a long name of mine pushes the sentence to the right */
    const push = Math.max(0, Math.min(96, textWidth(st.players[0].name, 18)) - 48);
    g.prompt = { x: 190 + push, y: 210, w: 420 - push, h: 44 };
    g.log = { x: 620, y: 118, w: 214, h: 44, lines: 2 };
    g.tray = { x: 0, y: 262, w: W, h: 128 };
    g.hand = narrow(list.length <= 6 ? row(list, 12, 636, 274, 72, 80) : row(list, 10, 640, 286, 60, 60), 10, 648, 332);
  } else {
    (DESK_SEATS[others] || []).forEach(([x, y], i) => (g.seats[i + 1] = { x, y, w: 250, h: 190, cx: x + 125, cy: y + 95 }));
    g.pile = { cx: 492, cy: 327, w: 126, h: 176 };
    g.deck = { x: 642, y: 262, w: 70, h: 98 };
    g.reserve = [0, 1, 2].map((i) => ({ x: 14 + i * 58, y: 616, w: 54, h: 76 }));
    g.prompt = { x: 292, y: 432, w: 400, h: 56 };
    g.tray = st.players[0].out ? { x: 12, y: 500, w: 960, h: 220 } : { x: 220, y: 500, w: 780, h: 220 };
    /* the words Your turn need their place, so there the hand moves over a little */
    const own = quiet(st),
      mid = own ? 477 : 456,
      l = list,
      many = l.length > 9,
      w = many ? 80 : 94,
      step = l.length > 1 ? Math.min(many ? 56 : 100, (760 - w) / (l.length - 1), ((own ? 478 : 520) - w) / (l.length - 1)) : 0;
    g.hand = narrow(
      l.map((e, i) => ({ ...e, x: mid - (w + step * (l.length - 1)) / 2 + i * step, y: many ? 540 : 528, w, h: Math.round(w * 1.4) })),
      196,
      716,
      600,
    );
    const n = g.hand.length,
      a = Math.ceil(n / 2);
    if (n > 9)
      g.hand = g.hand.map((e, i) => {
        const b = i >= a;
        return { ...e, w: 62, h: 87, x: mid - ((b ? n - a : a) * 67 - 5) / 2 + (i - (b ? a : 0)) * 67, y: b ? 624 : 531 };
      });
    if (own && !st.own && n > 1) {
      const lo = g.hand[0].x,
        hi = Math.max(...g.hand.map((e) => e.x));
      if (lo < 222) for (const e of g.hand) e.x = 222 + ((e.x - lo) * (hi - 222)) / (hi - lo);
    }
  }

  if (theirs(st) && vp !== 'port') {
    /* the pour to the one I watch falls to the left of the sentence, and their place is only as wide as their name */
    g.strip = { ...g.strip, w: Math.min(g.strip.w, g.mine.h + 40 + textWidth(st.players[0].name, vp === 'desk' ? 24 : 18)) };
    if (vp === 'desk') g.prompt = { ...g.prompt, x: 392, w: 300 };
  }
  if (st.picker && vp === 'desk') emojis(g, st);
  if (quiet(st))
    g.prompt =
      vp === 'port' ? { x: 74, y: g.at(487), w: 170, h: 60 } : vp === 'desk' ? { x: 106, y: 536, w: 110, h: 72 } : { x: 136, y: 191, w: 170, h: 48 };
  /* a vote needs its own line on a phone */
  if (st.vote && vp === 'port') {
    g.vote = { x: 6, y: g.mine.y - 72, w: 378, h: 62 };
    g.prompt = { ...g.prompt, y: g.vote.y - 52, h: 52 };
    const top = 188,
      h = Math.min(g.pile.h, g.prompt.y - 6 - top);
    if (h < g.pile.h) g.pile = { cx: g.pile.cx, cy: top + h / 2, w: h / 1.4, h };
  } else if (st.vote && vp === 'land') g.vote = { x: 622, y: 100, w: 216, h: 134 };
  if (st.own === 'watch' && vp === 'land') g.prompt = { ...g.prompt, x: 226, w: 384 }; // a long name needs its room

  if (st.own) {
    const o = OWN[vp],
      [w, h, d, y] = o[st.own === 'blind' ? 'blind' : 'up'],
      own = (b) => {
        const q = box(b);
        q.y = g.at(q.y);
        return q;
      },
      three = (y) => [0, 1, 2].map((i) => ({ x: o.cx - w / 2 + (i - 1) * (w + d), y, w, h }));
    g.cx = o.cx;
    g.mid = three(g.at(o.mid));
    g.slots = three(g.at(y));
    g.hand = [];
    for (const k of ['say', 'l1', 'l2', 'tip']) g[k] = own(o[k]);
  }
  /* some of a stack picked: those stand up, the rest stays */
  g.hand = g.hand.flatMap((e) => {
    const up = e.cards.filter((c) => st.sel.includes(c[2]));
    if (!up.length || up.length === e.k) return [{ ...e, up: !!up.length }];
    const rest = e.cards.filter((c) => !up.includes(c));
    return [
      { ...e, cards: rest, c: rest[0], k: rest.length },
      { ...e, cards: up, c: up[0], k: up.length, up: true },
    ];
  });
  return g;
}
/* many cards: narrower, never one over the picture of the other */
function narrow(hand, lo, hi, cy) {
  const n = hand.length;
  if (n < 2 || hand[1].x - hand[0].x >= hand[0].w) return hand;
  const w = Math.min(hand[0].w, (hi - lo) / n - 3),
    h = Math.round(w * 1.4);
  return hand.map((e, i) => ({ ...e, w, h, x: (lo + hi) / 2 + (i - n / 2) * (w + 3) + 1.5, y: cy - h / 2 }));
}
/* fourteen emojis in the seat's own place on a desk. On a phone they open over my cards, see drawer() */
function emojis(g, st) {
  const q = g.seats[st.picker.to],
    out = !!st.picker.out,
    w = out ? 284 : 264,
    ch = 46;
  g.pick = {
    x: q.cx > g.pile.cx + 60 ? q.x + q.w - w + 7 : q.x - 7,
    y: q.y + 56,
    w,
    h: 3 * ch + 14,
    cw: out ? 44 : 46,
    ch,
    cols: out ? 6 : 5,
    pad: 6,
  };
}

/* where card number i of a pile ends up once the next one covers it: pushed out a little, always to the same place */
const lie = (i, rnd) => {
  const a = ((i * 137.5 + 200) * Math.PI) / 180,
    d = 0.16 + 0.055 * (i % 3);
  return { x: Math.cos(a) * d * 1.15 - 0.03, y: Math.sin(a) * d * 0.62, r: +rnd(i + 2, 15).toFixed(1) };
};
/** The visible end of a pile of `count` cards. Equal cards on top lie side by side, so everybody sees how many are missing for four. */
export function heap(pile, count, rnd) {
  const L = pile.length;
  let run = 1;
  while (run < L && pile[L - 1 - run][0] === pile[L - 1][0]) run++;
  return pile.map((c, i) => {
    const k = L - 1 - i;
    return k < run
      ? { x: (run - 1) * 0.13 - k * 0.34, y: -k * 0.035, r: +(4 - k * 6 + (k ? rnd(i + 9, 2) : 0)).toFixed(1) }
      : lie(Math.max(count, L) - L + i, rnd);
  });
}
