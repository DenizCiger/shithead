/* Everything the table is made of, cut out of paper: letters, heads, cards, strips and the yellow.
   Pure functions that return SVG or HTML. Nothing in here knows the rules or the state of a game.
   Names are typed by players: word() and put() escape them, everything else that takes text goes through esc(). */

const HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => HTML[c]);

export const K = '#171513',
  INK = '#0f0e0c',
  Y = '#ffd20c',
  W = '#fbfaf5',
  P = '#ff2f86';
/** One colour per seat, the same for everybody at the table. */
export const SEAT = ['#da503c', '#5879ec', '#25c3be', '#fd7a0d', '#36cc6c', '#c39ef7'];

export const mix = (a, b, t) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/* the table and the dark it falls into: every other tone is mixed from these two */
export const TAB = '#2b7576',
  DEEP = '#0a2c30';
export const dk = (t) => mix(TAB, DEEP, t),
  lt = (t) => mix(TAB, W, t);
export const WALL = dk(0.3),
  FLO = dk(0.42),
  RIM = dk(0.72),
  DK = dk(0.88),
  MU = mix(Y, '#4a3410', 0.42),
  G = lt(0.88);
const IDLE = lt(0.82),
  RES = lt(0.72),
  OFF = lt(0.3); // somebody who is offline

const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '★' };
export const rankName = (r) => RN[r] || String(r);
/** The same for a screen reader. */
export const sayRank = (r) => ({ 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace', 15: 'Joker' })[r] || String(r);
/** Deterministic noise between -a and a: the same picture on every render. */
export const rnd = (n, a) => {
  const x = Math.sin(n * 127.1 + a * 311.7) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 2 * a;
};
export const svg = (w, h, body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${extra}>${body}</svg>`;

export const NS = 'vector-effect="non-scaling-stroke"',
  ol = (w, c = K) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" paint-order="stroke"`;
export const pa = (d, f, ex = '') => `<path d="${d}" fill="${f}" ${ex}/>`;

/* ---------------------------------------------------------------- the alphabet, cut by hand, 100 high */
const A = {
  A: [73, 'M24 0 50 1 73 100 46 99 42 82 30 83 27 100 0 98zM36 30 41 61 31 62z'],
  B: [65, 'M2 0 42 1 58 12 60 34 50 47 65 59 63 85 46 99 1 100zM27 22 37 24 36 37 27 38zM27 60 39 62 38 77 27 78z'],
  C: [66, 'M65 10 61 34 41 25 31 34 27 52 32 70 43 75 62 65 66 90 43 101 18 96 3 74 0 44 8 18 26 2 48 -1z'],
  D: [68, 'M2 0 38 1 60 15 68 45 62 80 42 99 1 100zM27 26 37 30 42 48 38 70 27 75z'],
  E: [59, 'M2 0 56 1 58 26 27 25 27 38 52 36 51 61 27 62 27 75 59 73 58 100 1 99z'],
  F: [58, 'M2 0 57 1 58 27 27 26 27 42 53 41 51 66 28 67 29 100 1 99z'],
  G: [68, 'M65 8 61 32 41 25 31 34 27 52 32 72 43 76 43 65 34 64 35 44 68 43 66 90 42 101 18 96 3 74 0 44 8 18 26 2 48 -1z'],
  H: [69, 'M2 1 27 0 28 37 43 36 42 2 67 0 69 99 44 100 43 61 27 63 28 98 1 100z'],
  I: [30, 'M2 2 28 0 29 100 1 98z'],
  J: [52, 'M22 1 50 0 51 76 42 95 20 101 -2 94 1 67 16 75 23 68z'],
  K: [75, 'M2 0 28 1 28 37 44 0 73 1 50 46 75 100 45 99 30 62 28 100 1 98z'],
  L: [58, 'M2 1 28 0 28 74 57 71 58 99 1 100z'],
  M: [92, 'M2 0 31 1 46 45 62 0 90 1 92 100 66 99 67 48 54 86 38 85 26 47 27 100 1 99z'],
  N: [72, 'M2 0 28 1 46 50 45 0 70 1 72 100 46 99 27 51 28 100 1 98z'],
  O: [71, 'M24 0 48 1 66 22 71 52 62 84 44 100 22 99 5 80 0 48 7 18zM34 25 43 38 44 60 37 76 28 62 27 38z'],
  P: [66, 'M2 0 44 1 62 14 66 38 56 58 40 67 28 67 29 100 1 99zM27 24 38 27 38 42 27 45z'],
  Q: [76, 'M24 0 48 1 66 22 71 52 64 78 77 97 56 108 47 99 22 99 5 80 0 48 7 18zM34 25 43 38 44 60 37 76 28 62 27 38z'],
  R: [71, 'M2 0 44 1 62 14 64 36 52 55 71 99 42 100 30 66 28 66 28 100 1 98zM27 23 37 25 37 41 27 43z'],
  S: [66, 'M63 4 60 30 36 25 28 30 30 38 56 45 66 59 64 83 49 98 24 101 1 93 4 68 27 75 38 71 36 63 11 56 0 42 3 18 19 3 42 -1z'],
  T: [66, 'M0 3 64 0 66 26 47 26 48 100 20 98 21 27 1 29z'],
  U: [69, 'M2 1 28 0 28 66 35 75 42 66 41 1 68 0 69 70 56 95 34 101 12 95 1 72z'],
  V: [73, 'M0 1 28 0 37 58 46 1 73 0 50 100 23 99z'],
  W: [98, 'M0 1 26 0 32 52 40 14 57 13 66 52 71 1 98 0 82 100 57 99 49 60 41 100 16 98z'],
  X: [77, 'M1 1 31 0 38 25 47 1 76 0 55 47 77 99 46 100 37 73 28 99 -1 100 20 48z'],
  Y: [74, 'M0 0 29 1 37 32 46 0 74 1 50 58 50 100 23 99 23 60z'],
  Z: [64, 'M3 1 62 0 63 24 34 73 64 71 62 99 0 100 1 75 29 27 2 28z'],
  0: [62, 'M22 0 42 1 57 20 62 50 55 83 39 100 20 99 5 80 0 48 6 18zM31 25 37 38 38 60 32 76 26 62 25 38z'],
  1: [42, 'M17 0 41 1 42 100 15 99 16 34 2 39 -1 15z'],
  2: [64, 'M4 14 22 1 46 0 62 16 62 41 48 59 35 74 64 72 62 100 1 99 2 76 27 48 36 36 34 25 24 25 7 40z'],
  3: [64, 'M4 2 60 0 61 22 46 38 62 52 64 78 48 98 22 101 0 92 4 66 24 75 36 71 35 60 18 58 17 40 30 25 3 26z'],
  4: [68, 'M30 0 56 1 56 56 68 55 67 80 56 80 56 100 31 99 31 80 0 81 1 58zM32 32 32 57 21 57z'],
  5: [64, 'M6 0 59 1 58 26 30 25 29 37 46 36 62 50 64 76 48 97 24 101 0 93 4 67 22 75 35 71 36 61 28 57 5 62z'],
  6: [65, 'M50 -1 51 25 36 27 29 39 46 37 62 50 65 74 52 96 30 101 10 92 0 66 4 32 22 8zM28 58 36 58 38 71 32 78 26 71z'],
  7: [63, 'M1 2 62 0 63 24 38 100 9 99 33 28 2 29z'],
  8: [65, 'M20 1 44 0 60 12 60 34 50 46 64 60 64 84 48 100 18 101 1 86 1 60 14 46 4 34 5 12zM27 20 37 20 36 34 28 34zM27 60 38 60 39 78 27 79z'],
  9: [65, 'M15 101 14 75 29 73 36 61 19 63 3 50 0 26 13 4 35 -1 55 8 65 34 61 68 43 92zM37 42 29 42 27 29 33 22 39 29z'],
  '!': [27, 'M2 0 26 1 21 64 7 64zM4 76 24 75 25 99 3 100z'],
  '+': [54, 'M17 26 37 25 37 41 54 40 53 62 37 62 37 79 17 80 17 63 0 63 1 42 17 41z'],
  '-': [40, 'M2 42 38 40 39 62 1 63z'],
  '.': [28, 'M2 74 26 73 27 99 1 100z'],
  "'": [26, 'M3 0 26 1 20 38 7 37z'],
};
/** One word as one path. jit: corners wander, lean: the slant of a shout. */
export const cut = (t, h, o = {}) => {
  const { lean = 0, jit = 0, seed = 1, gap = 6 } = o,
    k = h / 100;
  let x = 0,
    d = '';
  [...t.toUpperCase()].forEach((c, n) => {
    if (c === ' ') {
      x += 30;
      return;
    }
    const g = A[c];
    if (!g) return;
    let q = 0;
    d += g[1].replace(/(-?\d+) (-?\d+)/g, (_, a, b) => {
      q++;
      const X = +a + x + rnd(seed * 31 + n * 7 + q, jit),
        Yy = +b + rnd(seed * 17 + n * 13 + q * 3, jit);
      return ((X + (100 - Yy) * lean) * k).toFixed(1) + ' ' + (Yy * k).toFixed(1);
    });
    x += g[0] + gap;
  });
  return { w: (x - gap + 100 * lean) * k, h, d };
};
/* umlauts: the letter pressed down, two dots on top */
['ÄA', 'ÖO', 'ÜU'].forEach(([u, b]) => {
  A[u] = [
    A[b][0],
    A[b][1].replace(/(-?\d+) (-?\d+)/g, (_, x, y) => `${x} ${Math.round(y * 0.8 + 20)}`) + 'M12 0 28 1 27 13 13 12zM43 1 59 0 58 12 44 13z',
  ];
});
/* a name with any other letter is set in the text face, everywhere at once */
const can = (t) => [...t.toUpperCase()].every((c) => c === ' ' || A[c]),
  fb = (t, w, h) => Math.min(h * 1.25, (w * 2.1) / t.length);
export const word = (t, h, f, o = {}) => {
  if (!can(t)) return `<b class="fb" style="color:${f};font-size:${h * 1.25}px">${esc(t)}</b>`;
  const c = cut(t, h, o);
  return `<svg class="wd" role="img" aria-label="${esc(t)}" width="${c.w.toFixed(1)}" height="${h}" viewBox="0 0 ${c.w.toFixed(1)} ${h}">${pa(c.d, f)}</svg>`;
};
export const fit = (t, w, h, o) => (can(t) ? Math.min(h, (h * w) / cut(t, h, o).w) : fb(t, w, h) / 1.25);
export const put = (t, cx, y, w, h, f, o = {}) => {
  if (!can(t))
    return `<text class="fb" x="${cx}" y="${y + h / 2 + fb(t, w, h) * 0.36}" text-anchor="middle" fill="${f}" style="font-size:${fb(t, w, h)}px">${esc(t)}</text>`;
  const s = fit(t, w, h, o),
    c = cut(t, s, o);
  return `<g transform="translate(${(cx - c.w / 2).toFixed(1)} ${(y + (h - s) / 2).toFixed(1)})">${pa(c.d, f)}</g>`;
};

/* ---------------------------------------------------------------- the yellow: one body from a few masses, trimmed with straight cuts */
/* masses: a disc, a drop from one point to another, a box */
export const C = (x, y, r) => [x, y, r, x, y, r],
  L = (x1, y1, r1, x2, y2, r2) => [x1, y1, r1, x2, y2, r2],
  B = (x, y, w, h, r = 8) => ({ x: x + w / 2, y: y + h / 2, a: w / 2 - r, b: h / 2 - r, r });
/** The outline around all masses together, as one path. */
export function goo(parts, X, Yy, k = 16, eps = 3.6) {
  const s = 6,
    m = 48,
    nx = Math.ceil((X + 2 * m) / s) + 1,
    ny = Math.ceil((Yy + 2 * m) / s) + 1,
    F = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = i * s - m,
        y = j * s - m;
      let v = 1e3;
      for (const p of parts) {
        let d;
        if (p.a !== undefined) {
          const qx = Math.abs(x - p.x) - p.a,
            qy = Math.abs(y - p.y) - p.b;
          d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.r;
        } else {
          const bx = p[3] - p[0],
            by = p[4] - p[1],
            l = bx * bx + by * by,
            t = l ? Math.max(0, Math.min(1, ((x - p[0]) * bx + (y - p[1]) * by) / l)) : 0;
          d = Math.hypot(x - p[0] - t * bx, y - p[1] - t * by) - p[2] - (p[5] - p[2]) * t;
        }
        const h = Math.max(k - Math.abs(v - d), 0) / k;
        v = Math.min(v, d) - (h * h * k) / 4;
      }
      F[j * nx + i] = i && j && i < nx - 1 && j < ny - 1 ? v : 9;
    }
  const pt = new Map(),
    nxt = new Map(),
    key = (i, j, e) => (j * nx + i) * 2 + e,
    at = (i, j, e) => {
      const n = key(i, j, e);
      if (!pt.has(n)) {
        const a = F[j * nx + i],
          b = e ? F[(j + 1) * nx + i] : F[j * nx + i + 1],
          t = a / (a - b);
        pt.set(n, e ? [i * s - m, (j + t) * s - m] : [(i + t) * s - m, j * s - m]);
      }
      return n;
    };
  const M4 = {
    1: [[3, 0]],
    2: [[0, 1]],
    3: [[3, 1]],
    4: [[1, 2]],
    5: [
      [3, 0],
      [1, 2],
    ],
    6: [[0, 2]],
    7: [[3, 2]],
    8: [[2, 3]],
    9: [[2, 0]],
    10: [
      [0, 1],
      [2, 3],
    ],
    11: [[2, 1]],
    12: [[1, 3]],
    13: [[1, 0]],
    14: [[0, 3]],
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const q =
        (F[j * nx + i] < 0 ? 1 : 0) | (F[j * nx + i + 1] < 0 ? 2 : 0) | (F[(j + 1) * nx + i + 1] < 0 ? 4 : 0) | (F[(j + 1) * nx + i] < 0 ? 8 : 0);
      if (!M4[q]) continue;
      const E = (e) => (e === 0 ? at(i, j, 0) : e === 1 ? at(i + 1, j, 1) : e === 2 ? at(i, j + 1, 0) : at(i, j, 1));
      M4[q].forEach(([a, b]) => nxt.set(E(a), E(b)));
    }
  const rdp = (a) => {
    if (a.length < 3) return a;
    const [p, q] = [a[0], a[a.length - 1]],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    let w = 0,
      z = 0;
    a.forEach((c, i) => {
      const d = Math.abs((q[0] - p[0]) * (p[1] - c[1]) - (p[0] - c[0]) * (q[1] - p[1])) / l;
      if (d > w) {
        w = d;
        z = i;
      }
    });
    return w < eps ? [p, q] : [...rdp(a.slice(0, z + 1)).slice(0, -1), ...rdp(a.slice(z))];
  };
  let d = '';
  while (nxt.size) {
    const st = nxt.keys().next().value,
      l = [];
    let c = st;
    while (nxt.has(c)) {
      l.push(pt.get(c));
      const n = nxt.get(c);
      nxt.delete(c);
      c = n;
    }
    if (l.length < 6) continue;
    const h = l.length >> 1,
      r = [...rdp(l.slice(0, h + 1)).slice(0, -1), ...rdp([...l.slice(h), l[0]]).slice(0, -1)];
    d += 'M' + r.map((p) => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join(' ') + 'z';
  }
  return d;
}
/** Poured: fat at the lip, thin where it falls, fat where it lands. */
export const pour = ([x0, y0, r0], [cx, cy], [x1, y1, r1], rm) => {
  const l = [],
    r = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10,
      u = 1 - t,
      dx = u * (cx - x0) + t * (x1 - cx),
      dy = u * (cy - y0) + t * (y1 - cy),
      n = Math.hypot(dx, dy) || 1,
      w = rm + (t < 0.62 ? (r0 - rm) * (1 - t / 0.62) ** 2 : (r1 - rm) * ((t - 0.62) / 0.38) ** 2),
      x = u * u * x0 + 2 * u * t * cx + t * t * x1,
      y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    l.push([x + (dy / n) * w, y - (dx / n) * w]);
    r.unshift([x - (dy / n) * w, y + (dx / n) * w]);
  }
  return 'M' + [...l, ...r].map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' ') + 'z';
};

/* ---------------------------------------------------------------- two heads, 100 x 110: people and bots. Only colour, eyes and mouth change */
const BIG = [
  'M114 66 114 42 140 22 178 12 190 -18 206 -32 240 -34 252 -16 242 8 280 32 286 58 230 68z',
  'M48 106 60 72 96 56 272 51 330 66 354 94 340 121 300 130 84 134z',
  'M2 196 12 154 44 132 300 120 372 134 398 194 380 236 340 247 92 254 88 304 62 316 36 304 32 248 14 236z',
];
const rolls = (w) => `<g ${ol(w)}>${[2, 1, 0].map((i) => pa(BIG[i], Y)).join('')}</g>`;
const SKS =
  'M16.7 10 29.3 2.7 70.7 1.3 84 9.3 87.3 32 94.3 30.3 98.7 39.3 95.7 52.3 88.3 55.7 87.3 71.3 80 90 65.3 103.3 40 104.7 23.3 92.7 15.3 74 13.3 56 5.7 54 1.3 44 4.3 32.3 12.7 32.7z';
const BOX = 'M44 14 43 2 55 1 56 13 85 14 88 50 98 52 97 72 87 74 86 101 15 103 13 76 3 74 2 55 12 52 11 16z',
  VIS = pa('M21 28 79 26 80 52 22 54z', K),
  NOSE = pa('M49 59 53 59 46 74 56 73 57 78 41 79z', K);
const BR = pa('M18 44 46 40 47 46 20 51zM53 40 82 45 80 51 54 46z', K),
  WHT = 'M22 53 45 50 46 61 25 64z',
  WHT2 = 'M55 50 79 53 77 64 54 61z',
  wet = (d) => pa(d, W, ol(5)),
  wh = (d) => pa(d, W);
const RUN = wet('M20 59 31 60 31 86 25 92 19 86zM70 60 81 59 82 86 76 92 70 86z');
const WAIL = pa('M40 82 61 81 66 98 36 100z', K),
  SHUT = (c) => pa('M25 44 46 53 26 63 23 58 34 53 23 49zM76 44 55 53 75 63 78 58 67 53 78 49z', c);
/* '' | 'grin' (threw the Joker) | 'wink' (the Joker) | 'cry' (lost) | 'drunk' */
const SOT = (c) =>
    wh(WHT + WHT2) +
    pa('M19 46 47 42 47 55 21 58z', c, `stroke="${K}" stroke-width="3"`) +
    pa('M54 42 81 46 79 55 54 52z', c, `stroke="${K}" stroke-width="3"`) +
    pa('M37 56 45 55 45 61 38 62zM69 55 77 56 75 63 69 62z', K) +
    NOSE +
    pa('M26 86 37 80 47 87 58 80 72 86 69 95 58 90 47 97 37 90 29 95z', K),
  SOTB =
    pa(
      'M28 33 33 30 37 36 42 30 46 34 41 40 46 46 41 50 36 44 32 50 27 46 32 40zM55 33 60 30 64 36 69 30 73 34 68 40 73 46 68 50 63 44 59 50 54 46 59 40z',
      W,
    ) + pa('M24 74 34 66 44 75 55 66 65 75 76 66 77 80 65 89 55 80 44 89 34 80 25 88z', K);
const FACE = [
  (c, m) =>
    pa(SKS, c) +
    (m === 'drunk'
      ? SOT(c)
      : m === 'cry'
        ? SHUT(K) + NOSE + RUN + WAIL
        : wh(m === 'wink' ? WHT : WHT + WHT2) +
          (m === 'wink' ? pa('M18 44 46 40 47 46 20 51zM76 43 53 52 75 64 78 58 66 53 79 49z', K) : BR) +
          pa('M33 52 41 51 42 61 34 62z' + (m === 'wink' ? '' : 'M60 51 68 52 67 62 59 61z'), K) +
          NOSE +
          (m ? pa('M27 82 74 77 69 93 51 100 35 95z', K) + pa('M33 85 68 81 66 88 36 91z', W) : pa('M30 87 69 82 71 88 32 94z', K))),
  (c, m) =>
    pa(BOX, c) +
    VIS +
    (m === 'drunk'
      ? SOTB
      : m === 'cry'
        ? `<g transform="translate(9 -4) scale(.82)">${SHUT(W)}</g>` + at(-5, RUN) + at(-6, WAIL)
        : pa('M29 34 43 33 43 47 30 48zM57 33 71 32 71 46 58 47z', W) +
          pa('M25 66 75 64 76 90 26 92z', K) +
          pa('M35 66 40 66 41 91 36 91zM48 65 53 65 54 91 49 91zM62 65 67 65 68 90 63 90z', c)),
];
const at = (y, s) => `<g transform="translate(0 ${y})">${s}</g>`,
  inked = (h) => `<g ${ol(7)}>${h}</g>${h}`,
  head = (p, m) => FACE[p.bot ? 1 : 0](p.off ? OFF : p.color, m);
/* the coil on the head of whoever lost the last round */
const worn = `<g transform="translate(2.5 -44) scale(.236)">${rolls(30)}</g>`;
/* drunk: the empty glass sits upside down on the head until the next turn is over */
export const JAR = [
    ['M23 9 31 -44 71 -47 79 6z', '#d9e8e6'],
    ['M31 -44 71 -47 73 -34 29 -31z', W],
  ],
  jar = (x = 0, y = 0, r = -8) =>
    `<g class="jr" transform="translate(${x} ${y}) rotate(${r} 50 0)">${JAR.map(([d, f]) => pa(d, f, `stroke="${K}" stroke-width="5" stroke-linejoin="round"`)).join('')}</g>`;
/** A head for { color, bot, off, fresh (lost the last round), drunk }. sink: the visible height in head units, the rest is behind an edge. */
export const headSvg = (p, h, { mood = '', sink } = {}) => {
  const up = p.fresh ? 54 : p.drunk && sink ? 52 : 8,
    t = sink || 112 + up,
    s = inked(head(p, p.drunk ? 'drunk' : mood)) + (p.fresh ? worn : '') + (p.drunk ? (p.fresh ? jar(26, -24, 24) : jar()) : '');
  return `<svg class="hd${sink ? ' sk' : ''}" width="${((h * 108) / t).toFixed(1)}" height="${h}" viewBox="-4 ${-up} 108 ${t}">${s}</svg>`;
};
/* the logo, and the ending in its shape: only the head and the words change. 400 wide, from -44 down */
const hat = (h, words) =>
  `<g transform="translate(7 -1) scale(.965)"><g class="hh" transform="translate(66 218) scale(2.7)">${inked(h)}</g><g class="coi">${rolls(18)}${words}</g></g>`;
export const logo = () =>
  hat(FACE[0](W, ''), put('SHIT', 204, 148, 320, 90, K, { lean: 0.1, gap: 10 }) + put('HEAD', 203, 267, 190, 54, K, { gap: 9 }));
/** Whoever lost, under the coil. p: { color, bot }. mood '' is the face before it lands. */
export const loser = (p, name, mood = 'cry') =>
  hat(head(p, mood), `<text x="200" y="112" text-anchor="middle" class="pt">The shithead is</text>${put(name, 202, 149, 350, 90, K, { lean: 0.1 })}`);
/** One of the two as a picture. tall: how much of it is shown, in its own units. */
export const poster = (w, h, tall, body) => `<svg class="po" width="${w}" height="${h}" viewBox="0 -44 400 ${tall}">${body}</svg>`;
const jokerArt = () => `<g transform="translate(15.5 49) scale(.65)">${inked(FACE[0](W, 'wink'))}${worn}</g>`;

/* ---------------------------------------------------------------- cards, 96 x 134 */
export const EDGE = [
    'M5 1 90 0 95 5 96 129 91 134 4 133 0 129 1 6z',
    'M3 2 92 1 96 7 95 130 90 134 6 134 1 128 0 5z',
    'M6 0 91 2 96 6 95 128 92 133 5 134 0 130 1 4z',
    'M4 1 89 1 95 4 96 130 90 133 7 134 1 129 0 7z',
  ],
  IN = 'M8 7 87 6 90 9 90 126 86 128 8 127 6 124 6 10z';
const SUIT = {
  S: 'M50 0 88 44 92 66 78 78 60 72 68 100 32 100 40 72 22 78 8 66 12 44z',
  H: 'M50 98 6 48 4 24 18 6 36 6 50 22 66 5 84 7 96 26 92 50z',
  D: 'M50 0 88 50 52 100 12 51z',
  C: 'M50 0 70 10 72 32 92 36 98 58 82 74 60 68 68 100 32 100 40 68 18 74 2 58 8 36 28 32 30 10z',
};
const OBJ = {
  2: (y) =>
    pa('M16 70 28 61 50 59 66 65 70 73 58 81 36 83 19 78zM36 69 45 67 52 71 46 75 37 74z', y[0]) +
    pa('M15 83 34 89 58 87 71 80 72 112 56 121 32 122 16 115z', y[0]) +
    pa('M76 76 89 70 90 124 76 126z', y[0]) +
    pa('M77 95 81 95 81 98 77 98zM85 94 89 94 89 97 85 97z', y[1]),
  4: (y) => pa('M20 126 20 86 30 67 49 58 68 66 77 84 77 93 90 92 67 124 46 94 58 93 57 86 51 77 44 78 39 88 40 125z', y[0]),
  7: (y) => pa('M18 60 88 58 89 72 19 74zM42 79 65 78 66 98 84 97 55 127 25 99 42 98z', y[0]),
  8: (y) =>
    pa('M16 110 15 90 26 69 47 58 67 65 77 82 91 81 74 108 52 85 63 83 57 75 46 73 36 80 31 92 32 109z', y[0]) +
    pa('M40 100 50 95 60 100 62 114 54 125 43 124 37 113z', y[2]) +
    pa('M43 107 47 107 47 111 43 111zM53 106 57 106 57 110 53 110z', y[1]),
  10: (y) =>
    pa('M13 118 21 127 60 92 52 83z', y[2]) +
    pa('M46 98 39 80 49 68 50 54 61 62 67 44 80 60 90 82 83 100 65 108z', y[0]) +
    pa('M60 97 57 84 67 74 76 88 71 98z', y[1]),
  11: (y) =>
    pa('M30 90 30 72 41 58 60 56 74 67 76 89 62 89 61 76 54 70 48 71 45 78 45 90z', y[0]) +
    pa('M20 86 86 83 88 126 19 127z', y[0]) +
    pa('M49 95 59 94 62 103 57 108 60 119 48 120 51 109 46 104z', y[1]),
};
const rk = (r, h, f, x, y) => {
  const t = rankName(r);
  const c = t === '10' ? cut('10', h, { gap: 2 }) : cut(t, h);
  return { s: `<g transform="translate(${x} ${y})">${pa(c.d, f)}</g>`, w: c.w };
};
const pip = (s, x, y, z, f) => `<g transform="translate(${x} ${y}) scale(${z / 100})">${pa(SUIT[s], f)}</g>`;
const tag = (n, right) => {
  const q = cut('' + n, 21),
    w = q.w + 27;
  return `<g transform="translate(${(right - w).toFixed(1)} 107)">${pa(`M1 1 ${w} 0 ${w} 28 0 27z`, K, `stroke="${G}" stroke-width="1.4"`)}${pa('M5 10 8 7 12 11 16 7 19 10 15 14 19 18 16 21 12 17 8 21 5 18 9 14z', W)}<g transform="translate(22 3.5)">${pa(q.d, W)}</g></g>`;
};
/* how far equal cards look out above the front one */
export const edges = (k) => Math.min(3, k - 1);
export const POWERS = [2, 3, 4, 7, 8, 10, 11];
/** A card face. c = [rank, suit], o = { w, h, level, powers, role, dead, idle, count, strip, tag }.
    Powers are black, plain ranks white. The rule itself only in assisted, in expert there is no difference at all. */
export function face([r, s], o) {
  const { w, dead, level } = o,
    cut4 = (r * 5 + 'SHCD'.indexOf(s)) % 4,
    tiny = w < 36,
    idle = o.idle || o.role === 'reserve',
    power = level !== 'expert' && (o.powers || POWERS).includes(r),
    picture = level === 'assisted' && !tiny,
    paper = dead ? mix(FLO, W, 0.38) : o.role === 'reserve' ? RES : idle ? IDLE : W,
    ink = dead ? dk(0.8) : K,
    fld = dead ? dk(0.8) : INK,
    red = dead ? ink : '#cf2f1c',
    on = dead ? mix(FLO, W, 0.52) : idle ? IDLE : W,
    y = dead ? [mix(FLO, W, 0.36), fld, on] : idle ? ['#e3bb1c', INK, IDLE] : [Y, INK, W];
  const line = `stroke="${K}" stroke-width="${tiny ? 1 : 1.5}" ${NS}`,
    rim = `stroke="${dead ? mix(FLO, W, 0.1) : lt(0.35)}" stroke-width="1" ${NS}`,
    bg = power ? pa(EDGE[cut4], fld, rim) : pa(EDGE[cut4], paper, line);
  let b = '';
  for (let i = edges(o.count || 1); i; i--)
    b += pa(EDGE[(cut4 + i) % 4], power ? fld : paper, `transform="translate(0 ${((-480 * i) / w).toFixed(1)})" ${power ? rim : line}`);
  if (r === 15)
    b += pa(EDGE[cut4], paper) + pa(IN, P) + jokerArt() + pa(EDGE[cut4] + IN, paper, 'fill-rule="evenodd"') + pa(EDGE[cut4], 'none', line);
  else if (r === 3 && power && level === 'assisted') {
    const pane = 'M42 8 89 7 90 127 41 128z';
    b +=
      pa(EDGE[cut4] + pane, fld, `fill-rule="evenodd" ${rim}`) +
      pa(pane, W, 'opacity=".2"') +
      pa('M62 8 78 7 42 74 42 46zM88 22 88 34 48 110 42 116 42 106z', on, 'opacity=".85"') +
      rk(3, 46, on, 7, 12).s +
      pip(s, 13, 72, 17, on);
  } else if (power && picture) b += bg + OBJ[r](y) + pip(s, 70, 14, 15, on) + rk(r, 45, on, 11, 12).s;
  else {
    const f = power ? on : ink,
      q = rk(r, r === 10 ? 64 : 78, f, 10, 11);
    b +=
      bg +
      q.s +
      (r === 6 || r === 9 ? pa(`M10 ${tiny ? 97 : 96} ${10 + q.w} 95 ${11 + q.w} 104 9 105z`, f) : '') +
      (tiny ? '' : pip(s, 11, 109, 17, power ? on : s === 'H' || s === 'D' ? red : ink));
  }
  if (o.count > 4) b += tag(o.count, 96 * Math.min(1, o.strip / w) - (o.strip < w ? 1 : -1));
  return `<svg class="cf" viewBox="0 0 96 134.4" width="${w}" height="${o.h}">${b}</svg>` + (o.tag ? chip(esc(o.tag.name), o.tag.color) : '');
}
/** The back of a card. No colour: the deck. count: the number on the front one of a stack. */
export const back = (o) => {
  const c = o.color || dk(0.6),
    q = o.count != null && cut('' + o.count, o.color ? 56 : 42),
    f = q && Math.min(1, 84 / q.w),
    number = q && `<g transform="translate(${48 - (q.w * f) / 2} ${67 - (q.h * f) / 2}) scale(${f})">${pa(q.d, o.color ? K : G)}</g>`;
  return `<svg class="cf" viewBox="0 0 96 134.4" width="${o.w}" height="${o.h}">${pa(EDGE[(o.cut || 0) % 4], c, `stroke="${o.color ? K : lt(0.35)}" stroke-width="1.4" ${NS}`)}${number || ''}</svg>`;
};

/* ---------------------------------------------------------------- strips, buttons, icons */
export const slab = (w, h, f, o = {}) => {
  const a = o.s || 0,
    e = [
      [0, 2, 1, 3, 2, 0],
      [2, 0, 3, 0, 1, 2],
      [1, 3, 0, 2, 0, 3],
    ][a % 3],
    i = o.line ? 1.5 : 0;
  return `<svg class="sl" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${pa(`M${i + e[0]} ${i + e[1]} ${w * 0.46} ${i + e[2] * 0.5} ${w - i - e[3]} ${i + e[4]} ${w - i - e[5]} ${h - i - e[1]} ${w * 0.6} ${h - i - e[0] * 0.5} ${i + e[2]} ${h - i - e[3]}z`, f, o.line ? `stroke="${o.line}" stroke-width="${o.lw || 2.5}" stroke-linejoin="round"` : '')}</svg>`;
};
export const chip = (t, bg, fg = K) => `<em class="tg" style="background:${bg};color:${fg}">${t}</em>`;
/** A name in running text: the seat's colour, light enough to read on the table. */
export const tint = (color, t = 0.68) => mix(color, W, t);
export const nth = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
export const plus = (n, h, f) => `<span class="pn">${word('+' + n, h, f)}</span>`;
const GEAR =
  Array.from({ length: 8 }, (_, i) =>
    [
      [-17, 8.6],
      [-11, 12],
      [11, 12],
      [17, 8.6],
    ]
      .map(([a, d], j) => {
        const t = ((i * 45 + a + (i % 3) - 1) * Math.PI) / 180;
        return `${i + j ? 'L' : 'M'}${(12 + d * Math.sin(t)).toFixed(1)} ${(12 - d * Math.cos(t)).toFixed(1)}`;
      })
      .join(''),
  ).join('') + 'zM8 10 10.4 7.8 14 8 16.2 10.6 15.8 14 13.4 16.2 9.8 15.8 7.8 13.4z';
const PIC = {
  chat: 'M.6 3 23.4 1.4 22.6 17.4 12.6 17.8 6.4 23.4 6.8 18 1.6 17.6zM5.6 8.4 5.8 11.4 8.8 11.2 8.6 8.2zM10.6 8 10.8 11 13.8 10.8 13.6 7.8zM15.6 7.6 15.8 10.6 18.8 10.4 18.6 7.4z',
  help: 'M4.4 8.6 5.6 3.8 9.4 .8 15.4 .6 19.4 3.8 20 8.8 17 12.2 14.4 13.8 14.2 16.2 9.8 16.4 9.8 11.4 13.6 9.2 15.2 7.4 14.2 5.2 11.6 4.8 9.4 5.8 8.8 8.8zM9.8 18.6 14.2 18.4 14.4 23 9.6 23.2z',
  settings: GEAR,
  close: 'M4 1 12 8.6 20 1 23.2 4 15.4 12 23 20 20 23 12 15.2 4.2 23.2 1 20 8.6 12 1 4.2z',
};
export const ico = (k, s = 26) =>
    `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${pa(PIC[k], 'currentColor')}</svg>`,
  icb = (k, name, ex = '') => `<button class="ib" data-do="${k}" aria-label="${name}" title="${name}">${ico(k)}${ex}</button>`;
/** A plain button: words on a cut slab. id says what it does. */
export const btn = (id, w, h, text, fill, line, sub) =>
  `<button class="bx" data-do="${id}" style="width:${w}px;height:${h}px">${slab(w, h, fill, { s: 1, line, lw: 2 })}<span style="${fill === Y || fill === W ? `color:${K};font-weight:800` : ''}">${text}${sub ? `<small>${sub}</small>` : ''}</span></button>`;

/* names have up to 16 letters and all of them have to fit */
const pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
export function textWidth(text, size) {
  if (!pen) return text.length * size * 0.45;
  pen.font = `800 ${size}px "Barlow Condensed", sans-serif`;
  return pen.measureText(text).width;
}
