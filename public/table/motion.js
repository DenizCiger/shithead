/* Motion. The table is always drawn in its final state first; what moves only plays on top of it.
   So nobody waits for a picture, and the next event may cut any of this short: cancel everything and the truth is already there.
   Four rules: 1 movement explains (cards travel, yellow follows)  2 common things are over in 0.4 s
   3 only a burn, a Joker, a big meal and a drink are loud  4 no flash, no shaking table. Calm is its own thing, see there */
import { K, Y, W, JAR, pa, put, rnd, chip, plus, face, back, headSvg, rankName } from './paper.js';
import { headAt } from './draw.js';
import { heap, quiet, DESK_W } from './place.js';

const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (t) => Math.max(0, Math.min(1, t)),
  out3 = (t) => 1 - (1 - t) ** 3,
  in2 = (t) => t * t,
  io = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
const OUT = 'cubic-bezier(.2,.8,.3,1)',
  IN = 'cubic-bezier(.6,0,.9,.5)',
  POP = 'cubic-bezier(.3,1.5,.5,1)',
  FEET = '50% 100%';
const names = (list) => list.join(', ').replace(/, ([^,]*)$/, ' and $1');
const ring = (r, [x, y]) => `circle(${r.toFixed(0)}px at ${x.toFixed(0)}px ${y.toFixed(0)}px)`;
/* what a clone needs to look the same outside of its parent */
const LOOK = [
  'font',
  'color',
  'backgroundColor',
  'border',
  'padding',
  'display',
  'alignItems',
  'alignContent',
  'justifyContent',
  'flexWrap',
  'gap',
  'textAlign',
  'whiteSpace',
  'textWrapStyle',
  'clipPath',
  'position',
  'inset',
  'opacity',
];

/** root: the stage, air: the layer above it for emojis, picture(st): { html, x } of a state, sound(name, ...args) */
export function motion({ root, air, picture, sound }) {
  let X = null,
    TL = null,
    calm = false,
    rate = 1,
    bleed = [0, 0];
  /* on the whole stage only what belongs to the picture is found, never something that is there for a moment */
  const $$ = (q, r = root) => (!r ? [] : r === root ? [...r.querySelectorAll(q)].filter((e) => !e.closest('.tmp')) : [...r.querySelectorAll(q)]),
    $ = (q, r = root) => (r === root ? ($$(q)[0] ?? null) : (r?.querySelector(q) ?? null));
  const last = (list) => list[list.length - 1];
  const who = (i) => X.st.players[i].name;
  const small = (a, b, c) => (X.port ? a : X.land ? b : c); // one value per stage

  /* ---------------------------------------------------------------- timeline: every part is an animation that can be cancelled */
  const add = (el, kf, at, d, ease = 'linear', fill = 'backwards') => {
    if (!el) return;
    const a = el.animate(kf, { duration: Math.max(1, d), delay: Math.max(0, at), easing: ease, fill });
    a.playbackRate = rate;
    TL.a.push(a);
    TL.end = Math.max(TL.end, at + d);
    return a;
  };
  const noise = (at, name, ...args) => TL.timers.push(setTimeout(() => sound(name, ...args), Math.max(0, at) / rate));
  const scale = () => root.getBoundingClientRect().width / root.offsetWidth || 1;
  const boxOf = (el) => {
    const a = el.getBoundingClientRect(),
      b = root.getBoundingClientRect(),
      k = scale();
    return { x: (a.x - b.x) / k, y: (a.y - b.y) / k, w: a.width / k, h: a.height / k };
  };
  const offs = (el) => {
    let x = 0,
      y = 0;
    for (let e = el; e && e !== root; e = e.offsetParent) ((x += e.offsetLeft), (y += e.offsetTop));
    return [x, y];
  };
  const pose = (el) => {
    if (!el) return null;
    const s = el.style,
      r = +(s.transform.match(/rotate\((-?[\d.]+)deg/)?.[1] || 0);
    /* most things say where they are. Measuring makes the browser lay out the whole table again, and there are many of them */
    if (
      s.height &&
      s.width &&
      s.left &&
      s.top &&
      el.classList.contains('o') &&
      (el.parentElement === root || el.parentElement.className === 'table')
    ) {
      const w = parseFloat(s.width),
        h = parseFloat(s.height);
      return { cx: parseFloat(s.left) + w / 2, cy: parseFloat(s.top) + h / 2, w, h, r };
    }
    const [x, y] = offs(el),
      w = el.offsetWidth,
      h = el.offsetHeight;
    return { cx: x + w / 2, cy: y + h / 2, w, h, r };
  };
  /* where a card hangs on the finger */
  const leaning = (el) => {
    const p = pose(el),
      [x = 0, y = 0] = (el.style.translate || '0px 0px').split(' ').map(parseFloat);
    return { ...p, cx: p.cx + x, cy: p.cy + (y || 0), r: p.r + (parseFloat(el.style.rotate) || 0) };
  };
  const put1 = (e, q) =>
    Object.assign(e.style, {
      left: q.cx - q.w / 2 + 'px',
      top: q.cy - q.h / 2 + 'px',
      width: q.w + 'px',
      height: q.h + 'px',
      transform: q.r ? `rotate(${q.r}deg)` : '',
    });
  /* a thing that is only there while something moves. It leaves by itself */
  const over = (html, q, z = 200, cls = '') => {
    let e = html;
    if (typeof html === 'string') (e = document.createElement('div')).innerHTML = html;
    e.classList.add('o', 'tmp');
    if (cls) e.classList.add(...cls.trim().split(/\s+/));
    if (q) put1(e, q);
    e.style.translate = e.style.rotate = '';
    e.style.zIndex = z;
    root.append(e);
    TL.tmp.push(e);
    return e;
  };
  /* the old one stays a little longer than the new one waits: a browser can be a frame late, and then nothing would be there */
  const LAP = 25,
    until = (el, t) => add(el, [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], 0, t + LAP, 'linear', 'both'),
    since = (el, t, d = 90, kf = [{ opacity: 0 }, { opacity: 1 }], e = OUT) =>
      d <= 1 ? t > 0 && add(el, [{ opacity: 0 }, { opacity: 0 }], 0, t) : add(el, kf, t, d, e),
    gone = (el, t) => add(el, [{ opacity: 0 }, { opacity: 0 }], t, 1, 'linear', 'forwards'),
    above = (el, t, d, z) => add(el, [{ zIndex: z }, { zIndex: z }], t, d, 'linear', 'forwards'),
    zed = (el, t, z = 210) => add(el, [{ zIndex: z }, { zIndex: z }], 0, t);

  /* from one place to another: an arc, a lift, a turn, and at half way it may show its other side */
  function fly(el, a, b, at, d, o = {}) {
    if (!el || !a || !b) return;
    const kf = [],
      N = 14,
      e = o.ease || out3,
      dx = b.cx - a.cx,
      dy = b.cy - a.cy,
      arc = o.arc ?? Math.min(46, Math.hypot(dx, dy) * 0.12),
      own = o.gone ? a : b;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        p = e(t),
        q = 4 * p * (1 - p),
        f = o.flip ? Math.max(0.05, Math.abs(Math.cos(Math.PI * clamp((t - 0.25) / 0.45)))) : 1,
        s = (lerp(a.w, b.w, p) / own.w) * (1 + (o.lift ?? 0.12) * q);
      kf.push({
        transform: `translate(${(a.cx + dx * p - own.cx).toFixed(1)}px,${(a.cy + dy * p - arc * q - own.cy).toFixed(1)}px) rotate(${lerp(a.r, b.r + (o.spin || 0), p).toFixed(1)}deg) scale(${(s * f).toFixed(3)},${s.toFixed(3)})`,
        opacity: 1,
      });
    }
    add(el, kf, at, d, 'linear', o.gone ? 'forwards' : 'backwards');
    if (o.gone) gone(el, at + d);
    if (o.z || !o.gone) zed(el, at + d * (o.z ? 0.9 : 1), o.z || 210);
    if (o.late && at > 0) since(el, at, 1);
    if (o.bk) until(o.bk, at + d * 0.475);
  }
  const F = (c, o) => face(c, { level: X.st.level, powers: X.st.powers, ...o });
  const open = (c, w, h) => F(c, { w, h }); // a card as it lies on the pile, without a name
  /* the back of a card, on top of its face until it turns over */
  const backOf = (el, i, q) => {
    const b = document.createElement('div'),
      p = i == null ? {} : X.st.players[i];
    b.className = 'tmp';
    b.style.cssText = 'position:absolute;inset:0;z-index:2';
    b.innerHTML = back({ w: q.w, h: q.h, color: p.color, cut: p.abs });
    el.append(b);
    TL.tmp.push(b);
    return b;
  };
  const bump = (el, at, s = 1.25, d = 160) =>
    add(el, [{ transform: 'none' }, { transform: `scale(${s})`, offset: 0.3 }, { transform: 'none' }], at, d, 'ease-out');
  /* paper hits paper: flat for a moment, and what lies below gives way a little */
  function slap(el, at, f = 1) {
    if (!el) return;
    const { r } = pose(el);
    add(
      el,
      [
        { transform: `rotate(${r}deg) scale(1)` },
        { transform: `rotate(${r + 1.5 * f}deg) scale(${1 - 0.05 * f})`, offset: 0.35 },
        { transform: `rotate(${r}deg) scale(1)` },
      ],
      at,
      110 + 30 * f,
      'ease-out',
      'none',
    );
  }
  function shove(list, at, f = 1) {
    const c = X.g.pile;
    list.forEach((el, i) => {
      const p = pose(el),
        dx = p.cx - c.cx,
        dy = p.cy - c.cy,
        l = Math.hypot(dx, dy) || 1,
        m = (4 + (i % 3) * 2) * f;
      add(
        el,
        [
          { transform: `rotate(${p.r}deg)` },
          { transform: `translate(${(dx / l) * m}px,${(dy / l) * m + 1}px) rotate(${p.r + (i % 2 ? 2 : -2) * f}deg)`, offset: 0.3 },
          { transform: `rotate(${p.r}deg)` },
        ],
        at,
        180,
        'ease-out',
        'none',
      );
    });
  }
  const wrong = (el, at, r = 4, d = 200) =>
    add(
      el,
      [
        { transform: `rotate(${r}deg)` },
        { transform: `translate(-9px,0) rotate(${r - 4}deg)` },
        { transform: `translate(8px,0) rotate(${r + 4}deg)` },
        { transform: `translate(-5px,0) rotate(${r - 2}deg)` },
        { transform: `rotate(${r}deg)` },
      ],
      at,
      d,
      'linear',
      'none',
    );
  const frozen = (el) => {
    if (!el) return null;
    const p = pose(el),
      c = el.cloneNode(true),
      A = [el, ...el.querySelectorAll('*')],
      B = [c, ...c.querySelectorAll('*')];
    A.forEach((a, i) => {
      if (a instanceof SVGElement) return;
      const s = getComputedStyle(a);
      for (const k of LOOK) B[i].style[k] = s[k];
    });
    c.className = '';
    for (const [k, v] of Object.entries({
      position: 'absolute',
      inset: 'auto',
      left: p.cx - p.w / 2 + 'px',
      top: p.cy - p.h / 2 + 'px',
      width: p.w + 'px',
      height: p.h + 'px',
      margin: '0',
    }))
      c.style.setProperty(k, v, 'important');
    c.style.transform = getComputedStyle(el).transform;
    return { el: c, p };
  };
  const put2 = (f, z) => {
    f.el.classList.add('tmp');
    f.el.style.zIndex = z;
    root.append(f.el);
    TL.tmp.push(f.el);
    return f.el;
  };
  /* a glass must not be seen outside of the table */
  const inTable = (el, z) => {
    const f = document.createElement('div');
    f.className = 'tmp';
    Object.assign(f.style, { position: 'absolute', left: 0, top: 0, width: wide() + 'px', height: '100%', overflow: 'hidden', zIndex: z });
    el.replaceWith(f);
    f.append(el);
    TL.tmp.push(f);
  };
  const wide = () => (X.desk ? DESK_W : X.g.W);

  /* ---------------------------------------------------------------- what is on the table */
  const seatEl = (i) => (i ? $$('.seat')[i - 1] : $('.me')),
    plEl = (i) => (i ? $('.pl', seatEl(i)) : $('.me')),
    headEl = (i) => $('.hd', seatEl(i)),
    tagEl = (i) => $('.tg', plEl(i));
  const handPose = (i) => {
    if (!i) {
      const w = last($$('[data-k="w"]')),
        m = pose(w || $('.me') || $('.bench'));
      return m && (w ? m : { ...m, w: 60, h: 84 });
    }
    const b = X.desk ? last($$('.opp.s' + i)) : $('.fan b', seatEl(i));
    return b ? pose(b) : { ...pose(seatEl(i)), w: 30, h: 42, r: 0 };
  };
  /* the three on the table of somebody else */
  const slotPose = (i, j) => pose(X.desk ? $(`[data-k="${i}u${j}"]`) || $(`[data-k="${i}d${j}"]`) : $$('.mini i', seatEl(i))[j]);
  const jarOf = (i) => {
    const j = $('.jr', seatEl(i));
    return j && { b: boxOf(j), r: +(j.getAttribute('transform').match(/rotate\((-?\d+)/)?.[1] || 0) };
  };
  const flowOf = (svg) => {
    const f = $('.flow', svg);
    if (!f) return null;
    const s = svg.cloneNode(false);
    s.append(f.cloneNode(true));
    s.style.cssText = 'position:absolute;left:0;top:0';
    return s;
  };
  function scan() {
    if (!X) return null;
    const { g, st, desk } = X,
      cards = new Map(),
      t = $('.table svg');
    const hand = $$('.card.hand').map((el, i) => {
      const e = { el, c: g.hand[i].c, ids: g.hand[i].cards.map((c) => c[2]), p: pose(el), lies: leaning(el), up: el.classList.contains('up') };
      e.ids.forEach((id) => cards.set('c' + id, e));
      return e;
    });
    $$('.own [data-k],.mine[data-k],.mydown[data-k]').forEach((el) =>
      cards.set(el.dataset.k, { el, p: pose(el), lies: leaning(el), up: el.classList.contains('up') }),
    );
    return {
      g,
      st,
      hand,
      cards,
      html: calm ? root.innerHTML : '',
      flow: t && flowOf(t),
      name: frozen($('.me .nm')),
      prompt: $('.prompt'),
      btn: $$('.btn,.gh,.tip,.own .lb'),
      num: $('.pile-over'),
      log: $('.log'),
      deck: last($$('.deck')),
      deckP: pose(last($$('.deck'))) || { cx: g.deck.x + g.deck.w / 2, cy: g.deck.y + g.deck.h / 2, w: g.deck.w, h: g.deck.h, r: 0 },
      pile: $$('.card.pile').map((el, i, l) => ({ el, p: pose(el), c: st.pile.slice(-l.length)[i] })),
      seats: st.players.map((p, i) => ({
        el: i ? seatEl(i) : null,
        ink: plEl(i) && getComputedStyle(plEl(i)).color,
        tag: frozen(tagEl(i)),
        says: tagEl(i)?.textContent,
        jar: jarOf(i),
        p: handPose(i),
        slots: i ? [0, 1, 2].map((j) => slotPose(i, j)) : [],
        fan: i ? (desk ? $$('.opp.s' + i) : $$('.fan', seatEl(i))) : [],
        res: i && desk ? $$('.res.s' + i) : [],
        fanP: i && !desk ? pose($('.fan', seatEl(i))) : null,
      })),
    };
  }
  /* where a card was, and whether I could see it */
  function source(old, i, c, blind) {
    const s = old.seats[i],
      mine = old.cards.get('c' + c[2]),
      was = old.st.players[i],
      now = X.st.players[i];
    if (mine) return { p: mine.lies || mine.p, flip: false };
    if (blind) {
      const j = was.down.findIndex((d, k) => d !== null && now.down[k] === null),
        own = old.cards.get('d' + j);
      return { p: (i ? s.slots[j] : own?.lies) || s.p, flip: true };
    }
    const j = was.up.findIndex((u) => u?.[2] === c[2]);
    return j >= 0 && s.slots[j] ? { p: s.slots[j], flip: false } : { p: s.p, flip: true };
  }

  /* ---------------------------------------------------------------- the yellow: it runs back into the pile with the card, then pours to whoever is next.
     A circle around a point uncovers it */
  const far = (svg, [x, y]) => {
    const b = $('.flow', svg).getBBox();
    return b.width
      ? Math.max(
          ...[
            [b.x, b.y],
            [b.x + b.width, b.y],
            [b.x, b.y + b.height],
            [b.x + b.width, b.y + b.height],
          ].map(([a, c]) => Math.hypot(a - x, c - y)),
        ) + 4
      : 0;
  };
  const mid = (g) => [g.pile.cx, g.pile.cy + 20],
    rim = (g, n) => (n ? ((52 + Math.min(30, n)) * g.pile.w) / 112 + 14 : 0);
  const layer = (svg) => {
    if (!svg) return null;
    svg.classList.add('tmp');
    $('.table').append(svg);
    TL.tmp.push(svg);
    return svg;
  };
  /** The turn goes on: old words and yellow leave until `land`, the new ones come after it. Returns when the next one may act. */
  function turn(old, land, o = {}) {
    const { g, st } = X,
      now = $('.table svg'),
      nu = layer(flowOf(now)),
      pr = layer(old.flow),
      c = o.at || mid(g),
      c0 = o.from || mid(old.g),
      real = $('.flow', now),
      grow = o.grow || (st.turn ? 170 : 210),
      t0 = o.t0 || 0,
      away = o.back || Math.min(land, 200),
      t1 = land + (o.wait ?? 25),
      t2 = t1 + grow * 0.6,
      leaves = t0 + away * 0.6,
      prim = quiet(old.st),
      quietNow = quiet(st);
    if (pr) {
      add(
        pr,
        [{ clipPath: ring(far(pr, c0), c0) }, { clipPath: ring(o.from ? 0 : rim(old.g, old.st.count), c0) }],
        t0,
        away,
        'cubic-bezier(.4,0,.7,1)',
        'both',
      );
      if (!o.from) until(pr, land);
    }
    if (nu) {
      nu.after(pr || '');
      add(nu, [{ clipPath: ring(o.at ? 0 : rim(g, st.count), c) }, { clipPath: ring(far(nu, c), c) }], t1, grow, 'cubic-bezier(.3,.3,.4,1)', 'both');
      add(nu, [{ opacity: 0 }, { opacity: 0 }], 0, land);
      add(real, [{ opacity: 0 }, { opacity: 0 }], 0, t1 + grow);
      since($('.pinks'), t1 + grow, 140);
    }
    if (prim && !quietNow) since($('.me .nm'), t0 + away - 40);
    if (!prim && quietNow && old.name) until(put2(old.name, 18), t2);
    /* the ink turns black on yellow and white off it, exactly when the yellow is there */
    old.seats.forEach(({ ink }, i) => {
      const e = plEl(i);
      if (!e || !ink) return;
      const n = getComputedStyle(e).color,
        lit = i === st.turn;
      if (n !== ink || lit)
        add(e, [{ color: ink }, { color: ink, offset: leaves / t2 }, { color: W, offset: Math.min(1, leaves / t2 + 0.001) }, { color: W }], 0, t2);
    });
    old.btn.forEach((b) => add(over(b, null, 89), [{ opacity: 1 }, { opacity: 0 }], 0, 90, 'linear', 'both'));
    /* the strips under the names */
    old.seats.forEach((s, i) => {
      const e = tagEl(i),
        says = e?.textContent,
        next = says === 'Next';
      if (e && next)
        since(
          e,
          t2 + 40,
          120,
          [
            { opacity: 0, transform: 'scale(.4)' },
            { opacity: 1, transform: 'none' },
          ],
          POP,
        );
      else if (e && says !== s.says && !TL.tags.has(i)) since(e, t2 + 40, 120);
      if (s.tag && (s.says === 'Next' || says !== s.says)) {
        const stays = next && s.says === 'Next' && !o.cut;
        until(put2(s.tag, 45), s.says !== 'Next' || stays ? t2 + 40 : Math.min(land, t2));
      }
    });
    if (old.prompt && !o.keep) {
      const e = over(old.prompt, null, 81),
        lies = old.st.prompt?.tone === 'you' && !prim; // on the yellow
      if (lies) beside(e, t0);
      if (!lies) add(e, [{ opacity: 1 }, { opacity: 0 }], Math.max(0, (o.txt ?? land) - 90), 90, 'linear', 'both');
      else {
        /* the words leave with the yellow under them */
        const q = [c0[0] - parseFloat(e.style.left), c0[1] - parseFloat(e.style.top)];
        add(
          e,
          [{ clipPath: ring(old.flow ? far(old.flow, c0) : 900, q) }, { clipPath: ring(o.from ? 0 : rim(old.g, old.st.count), q) }],
          t0,
          away,
          'cubic-bezier(.4,0,.7,1)',
          'both',
        );
        until(e, land);
      }
    }
    since($('.prompt'), Math.max(o.say || 0, t1 + grow * 0.35), 110);
    $$('.btn,.gh,.tip').forEach((e) => since(e, t2, 110));
    if (st.my && (old.st.turn || o.again)) noise(t1, 'turn');
    return t1 + grow;
  }
  /* the small cards beside the sentence do not stand on yellow: they just go */
  const beside = (e, at) => {
    const a = $('.also', e);
    if (!a) return;
    const c = e.cloneNode(true),
      b = $('.also', c),
      show = (x, v) => [x, ...x.querySelectorAll('*')].forEach((n) => (n.style.visibility = v));
    show(a, 'hidden');
    c.style.visibility = 'hidden';
    show(b, 'visible');
    e.after(c);
    TL.tmp.push(c);
    add(c, [{ opacity: 1 }, { opacity: 0 }], at, 110, 'linear', 'both');
  };
  /* the number at the pile: the old one stays until the card has landed */
  function count(old, land) {
    if (old.num?.firstChild) until(over(old.num, null, 41), land);
    const n = $('.pile-over');
    if (n) (since(n, land, 1), bump($('.num', n), land, 1.22, 170));
  }
  /* the cards below move over when the next one lands */
  function older(old, n, at, d = 130) {
    const now = $$('.card.pile'),
      was = new Map(old.pile.map((o) => [o.c[2], o]));
    now.slice(0, now.length - n).forEach((el, i) => {
      const id = X.st.pile[i][2],
        o = was.get(id);
      if (!o) return;
      was.delete(id);
      const b = pose(el);
      wasLike(el, o.el, at + d - 40);
      if (Math.hypot(o.p.cx - b.cx, o.p.cy - b.cy) < 1 && o.p.r === b.r) return;
      add(
        el,
        [{ transform: `translate(${o.p.cx - b.cx}px,${o.p.cy - b.cy}px) rotate(${o.p.r}deg)` }, { transform: `rotate(${b.r}deg)` }],
        at,
        d,
        OUT,
      );
    });
    was.forEach((o) => add(over(o.el, null, 19), [{ opacity: 1 }, { opacity: 0 }], at, d, 'linear', 'both'));
    return now;
  }
  /* it keeps its old look until t */
  const wasLike = (el, o, t) => {
    if (!o || (o.className === el.className && o.innerHTML === el.innerHTML)) return;
    const d = document.createElement('div');
    d.className = o.classList.contains('top') ? 'tmp top card' : 'tmp';
    d.style.cssText = 'position:absolute;inset:0;z-index:1';
    d.innerHTML = o.innerHTML;
    const s = $('svg', d),
      x = $('.tg', d);
    if (s)
      (s.setAttribute('width', parseFloat(el.style.width) || el.offsetWidth),
        s.setAttribute('height', parseFloat(el.style.height) || el.offsetHeight));
    el.append(d);
    TL.tmp.push(d);
    until(d, t);
    if (x) until(x, Math.max(1, t - 40));
    if (s && t > LAP) add(el.firstElementChild, [{ opacity: 0 }, { opacity: 0 }], 0, t - LAP);
  };
  /* a card slides from where it was. While it was dragged it also hung a little askew */
  const slide = (el, a, at, d = 170, ease = OUT) => {
    const b = pose(el),
      p = a.lies || a.p;
    if (Math.hypot(p.cx - b.cx, p.cy - b.cy) < 1 && p.w === b.w && !p.r) return;
    add(
      el,
      [
        { transform: `translate(${(p.cx - b.cx).toFixed(1)}px,${(p.cy - b.cy).toFixed(1)}px) rotate(${p.r}deg) scale(${p.w / b.w})` },
        { transform: 'none' },
      ],
      at,
      d,
      ease,
    );
  };
  const wasOf = (old, i) => X.g.hand[i].cards.map((c) => old.cards.get('c' + c[2])).find(Boolean);
  function hand(old, at = 60, look = 200) {
    $$('.card.hand').forEach((el, i) => {
      const a = wasOf(old, i);
      if (!a) return;
      if (a.el.classList.contains('hand')) (wasLike(el, a.el, look), slide(el, a, at));
      else fly(el, a.p, pose(el), at, 260, { arc: 10, lift: 0, z: 100 + i });
    });
  }
  /* one card of my hand as it lies there, or k of a kind */
  const ofHand = (el, j, c, k = 1) => {
    const e = X.g.hand[j],
      next = X.g.hand.slice(j + 1).find((n) => n.y === e.y && n.x > e.x),
      look = { idle: X.st.turn > 0, dead: el.classList.contains('dead') };
    return F(c, { w: e.w, h: e.h, role: 'hand', count: k, strip: Math.round(next ? next.x - e.x : e.w), ...look });
  };
  /* until t a stack in my hand looks as if these cards were not in it: they are still on their way */
  function without(el, j, cards, t) {
    const rest = X.g.hand[j].cards.filter((c) => !cards.some((x) => x[2] === c[2]));
    if (!rest.length) return since(el, t - LAP, 1);
    const d = document.createElement('div');
    d.className = 'tmp';
    d.style.cssText = 'position:absolute;inset:0;z-index:1';
    d.innerHTML = ofHand(el, j, rest[0], rest.length);
    add(el.firstElementChild, [{ opacity: 0 }, { opacity: 0 }], 0, t - LAP);
    el.append(d);
    TL.tmp.push(d);
    until(d, t);
  }
  /* it lies on its stack if it is the one that is seen, and behind it if not */
  const joining = (el, j, c, b) => over(ofHand(el, j, c), b, X.g.hand[j].c[2] === c[2] ? 50 + j : 49 + j, 'card face');
  /* my three on the table: small beside my name, large when they are all I have */
  function reserve(old, at) {
    const words = new Set(old.btn.map((e) => e.outerHTML));
    $$('.own [data-k],.mine[data-k],.mydown[data-k]').forEach((el, i) => {
      const a = old.cards.get(el.dataset.k),
        b = pose(el);
      if (a && (Math.abs(a.p.cx - b.cx) > 1 || Math.abs(a.p.cy - b.cy) > 1)) fly(el, a.p, b, at, 260, { arc: 10, lift: 0, z: 101 + i });
      else if (!a && el.dataset.k !== 'w') since(el, at, 120);
    });
    $$('.own .lb').forEach((e) => !words.has(e.outerHTML) && since(e, at + 200, 120));
  }
  /* the last lines of the chat, on phones. The new one comes when the card lies */
  function chat(old, land) {
    TL.land = land;
    const g = $('.log'),
      a = $('.lg', g),
      o = $('.lg', old.log);
    if (a && !o) since(g, land, 140);
    if (!a && o) add(over(old.log, null, 6), [{ opacity: 1 }, { opacity: 0 }], land - 60, 120, 'linear', 'both');
    if (a && o && a.innerHTML !== o.innerHTML) {
      until(over(old.log, null, 6), land);
      since(g, land, 150, [
        { opacity: 0, transform: 'translateY(9px)' },
        { opacity: 1, transform: 'none' },
      ]);
    }
  }
  const tape = (el, at) =>
    add(
      $('.tg', el),
      [
        { transform: 'scale(0,1)', transformOrigin: '0 50%' },
        { transform: 'none', transformOrigin: '0 50%' },
      ],
      at,
      110,
      OUT,
    );
  const still = (kf) => (calm ? kf.map((q) => ({ ...q, transform: 'none' })) : kf);
  /* a word next to somebody's name for a second */
  const note = (i, t, at, d = 1000) => {
    const pl = plEl(i);
    if (!pl) return;
    $$('.tg', pl).forEach((e) => add(e, [{ opacity: 0 }, { opacity: 0 }], 0, at + d));
    TL.tags.add(i);
    const e = document.createElement('div');
    e.innerHTML = chip(t, W);
    let c = e.firstChild;
    ($('.nm', pl) || last([...pl.children])).after(c);
    c.style.zIndex = 226;
    if (X.land && i) {
      c.style.left = '-6px';
      const f = frozen(c);
      c.remove();
      c = put2(f, 130);
    } else if (X.land) Object.assign(c.style, { position: 'relative', top: '-17px' });
    if (!i) {
      const [l, y] = [c.offsetLeft, c.offsetTop];
      Object.assign(c.style, { position: 'absolute', left: l + 'px', top: y + 'px', margin: 0 });
    }
    TL.tmp.push(c);
    add(
      c,
      still([
        { opacity: 0, transform: 'scale(1.7) rotate(-9deg)' },
        { opacity: 1, transform: 'scale(.94)', offset: 0.09 },
        { opacity: 1, transform: 'none', offset: 0.13 },
        { opacity: 1, transform: 'none', offset: 0.9 },
        { opacity: 0, transform: 'none' },
      ]),
      at,
      d,
      'linear',
      'both',
    );
  };
  const nod = (i, at, f = 1) =>
    add(
      headEl(i),
      [
        { transform: 'none', transformOrigin: FEET },
        { transform: `translateY(${2 * f}px) rotate(${-7 * f}deg) scale(1.04,${1 - 0.06 * f})`, transformOrigin: FEET, offset: 0.3 },
        { transform: `rotate(${4 * f}deg)`, transformOrigin: FEET, offset: 0.62 },
        { transform: 'none', transformOrigin: FEET },
      ],
      at,
      230 + 60 * f,
      'ease-out',
      'none',
    );

  /* ---------------------------------------------------------------- 4 and 8: one card is one move, the yellow ends at whoever plays, one word says what came of it.
     The 4 is flat, at the pile, there and back. The 8 is in the air, at the heads, over and on */
  /* the word: a strip of paper slapped across the pile. The next word goes on top of it */
  function stamp(t, at, d, i = 0) {
    const { g } = X,
      u = g.pile.w / 118,
      h = 46 * u,
      w = (t.length * 19 + 34) * u,
      r = [-6, 5, -4][i % 3],
      R = `rotate(${r}deg)`,
      e = over(
        `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${pa(`M0 ${3 * u} ${w * 0.4} 0 ${w} ${2 * u} ${w - 3 * u} ${h} ${w * 0.55} ${h - 2 * u} ${3 * u} ${h}z`, W, `stroke="${K}" stroke-width="${3.4 * u}" stroke-linejoin="round"`)}${put(t, w / 2, h * 0.2, w - 22 * u, h * 0.6, K, { jit: 1.2, seed: 4 + i })}</svg>`,
        { cx: g.pile.cx - 4 * u - Math.max(0, w / 2 - 68 * u), cy: g.pile.cy + 24 * u, w, h, r },
        212 + i,
      );
    if (calm) {
      e.style.zIndex = 390 + i;
      add(e, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], at, d, 'linear', 'both');
      return;
    }
    add(
      e,
      [
        { opacity: 0, transform: `${R} scale(1.7)` },
        { opacity: 1, transform: `${R} scale(1.32)`, offset: 0.3 },
        { opacity: 1, transform: `${R} scale(.95)`, offset: 0.72 },
        { opacity: 1, transform: R },
      ],
      at,
      130,
      'linear',
      'both',
    );
    add(
      e,
      [
        { opacity: 1, transform: R },
        { opacity: 0, transform: `${R} translateY(${-10 * u}px)` },
      ],
      at + d - 130,
      130,
      'ease-in',
      'forwards',
    );
  }
  const outline = (list) => 'M' + list.map((p) => p.map((c) => c.toFixed(1)).join(' ')).join(' ') + 'z';
  /* a strip of paper with an arrow head: along a line of points about 6 apart, from a to b */
  const ribbon = (line, a, b, w) => {
    const at = (q) => {
        const i = Math.max(0, Math.min(line.length - 1.001, q)),
          j = Math.floor(i),
          f = i - j,
          A = line[j],
          B = line[j + 1];
        return [lerp(A[0], B[0], f), lerp(A[1], B[1], f)];
      },
      dir = (q) => {
        const [x, y] = at(q - 0.8),
          [x2, y2] = at(q + 0.8),
          l = Math.hypot(x2 - x, y2 - y) || 1;
        return [(x2 - x) / l, (y2 - y) / l];
      },
      n = Math.max(a + 0.5, b - (w * 2.7) / 6),
      N = Math.max(2, Math.round((n - a) / 3)),
      left = [],
      right = [];
    for (let j = 0; j <= N; j++) {
      const q = lerp(a, n, j / N),
        [x, y] = at(q),
        [u, v] = dir(q),
        m = w * (0.55 + (0.45 * j) / N) + rnd(Math.round(q) + 3, 0.7);
      left.push([x + v * m, y - u * m]);
      right.unshift([x - v * m, y + u * m]);
    }
    const [x, y] = at(n),
      [u, v] = dir(n),
      h = w * 2.1,
      z = w * 2.7;
    return outline([...left, [x + v * h, y - u * h], [x + u * z, y + v * z], [x - v * h, y + u * h], ...right]);
  };
  const arrow = (d, w) => `<g>${pa(d, Y, `stroke="${K}" stroke-width="${w * 0.9}" stroke-linejoin="round" paint-order="stroke"`)}</g>`;
  const film = (list, x, y) =>
    over(`<svg width="10" height="10" style="position:absolute;left:0;top:0">${list.join('')}</svg>`, { cx: x, cy: y, w: 10, h: 10, r: 0 }, 224);
  const duck = (i, at, d = 330) =>
    add(
      headEl(i),
      [
        { transform: 'none', transformOrigin: FEET },
        { transform: 'scale(1.07,.8)', transformOrigin: FEET, offset: 0.3 },
        { transform: 'scale(1.07,.8)', transformOrigin: FEET, offset: 0.7 },
        { transform: 'none', transformOrigin: FEET },
      ],
      at,
      d,
      'ease-out',
      'none',
    );
  /* the name steps aside for the arrow */
  const aside = (i, px, at, d, a, b, ease) =>
    add(
      $('.nm', seatEl(i)),
      [{ marginLeft: '0px' }, { marginLeft: px, offset: a }, { marginLeft: px, offset: b }, { marginLeft: '0px' }],
      at,
      d,
      ease,
      'none',
    );

  /* the 4 is a boomerang: the arrow leaves the pile for the one who would be next, goes round behind their head, comes back and flies on to the other side.
     One turn round a head per card */
  function boomerang(at, usual, other, n) {
    const { g, st } = X,
      c = mid(g),
      w = small(7.2, 5.6, 8),
      stops = Array.from({ length: n + 1 }, (_, i) => (i % 2 ? other : usual)),
      line = [],
      marks = [],
      edge = wide();
    const head = (i) => {
      const h = headEl(i),
        b = h ? boxOf(h) : { x: headAt(X, i)[0] - 20, y: headAt(X, i)[1] - 20, w: 40, h: 40 },
        r = Math.max(b.w, b.h) / 2 + w * (i ? 1.5 : 1.2);
      return { x: Math.max(b.x + b.w / 2, r + w * 1.6), y: b.y + b.h / 2, r };
    };
    const dot = (x, y) => {
      const l = last(line);
      if (!l || Math.hypot(x - l[0], y - l[1]) > 0.01) line.push([Math.max(w * 1.3, Math.min(edge - w * 1.3, x)), Math.max(w * 1.3, y)]);
    };
    const curve = (A, C, B) => {
      for (let j = 0; j <= 30; j++) {
        const t = j / 30,
          u = 1 - t;
        dot(u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1]);
      }
    };
    const to = (from, e) => (from === c ? curve(c, [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2], e) : curve(from, c, e));
    let from = c;
    stops.forEach((p, i) => {
      const h = head(p),
        dx = c[0] - h.x,
        dy = c[1] - h.y,
        l = Math.hypot(dx, dy) || 1;
      if (i === n) return to(from, [h.x + (dx / l) * (h.r + 2), h.y + (dy / l) * (h.r + 2)]);
      const a = Math.acos(Math.min(0.95, h.r / l)),
        side = (p ? 1 : -1) * (i % 2 ? -1 : 1) * (st.dir * (n % 2 ? -1 : 1)),
        A = Math.atan2(dy, dx) + a * side,
        on = (q) => [h.x + Math.cos(q) * h.r, h.y + Math.sin(q) * h.r];
      to(from, on(A));
      const m0 = line.length,
        round = (2 * Math.PI - 2 * a) * side;
      for (let j = 1; j <= 24; j++) dot(...on(A + (round * j) / 24));
      marks.push([p, m0, line.length - 1]);
      from = last(line);
    });
    /* the same distance from point to point, so the speed is ours */
    const len = [0],
      pts = [];
    line.forEach((p, i) => i && len.push(len[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])));
    const all = last(len);
    for (let q = 0, i = 0; q <= all; q += 6) {
      while (i < len.length - 2 && len[i + 1] < q) i++;
      const f = (q - len[i]) / (len[i + 1] - len[i] || 1);
      pts.push([lerp(line[i][0], line[i + 1][0], f), lerp(line[i][1], line[i + 1][1], f)]);
    }
    const Z = pts.length - 1,
      D = Math.max(560, Math.min(720 + 300 * (n - 1), all / small(1.3, 0.95, 1.6))),
      N = Math.round(D / 34),
      tail = Math.max(24, (len[marks[0][2]] / 6) * 1.12),
      ease = (t) => lerp(t, io(t), 0.35),
      last0 = Math.round(len[last(marks)[2]] / 6),
      far1 = (p) => Math.hypot(p[0] - c[0], p[1] - c[1]),
      home = pts.reduce((m, p, i) => (i > last0 && far1(p) < far1(pts[m]) ? i : m), last0),
      cuts = [];
    for (let j = 1; j <= N; j++) {
      const b = Z * ease(j / N);
      cuts.push([
        Math.max(0, b - tail, j === N || b > home ? Math.min(home, b - tail + (home - (Z - tail)) * clamp((b - home) / (Z - home))) : 0),
        b,
      ]);
    }
    const end = last(cuts)[0],
      hold = 210,
      f = D / N;
    for (const q of [0.35, 0.65, 0.88]) cuts.push([lerp(end, Z - 4, q), Z]);
    $$(
      'svg>g',
      film(
        cuts.map(([a, b]) => arrow(ribbon(pts, a, b, w), w)),
        5,
        5,
      ),
    ).forEach((x, j) => {
      const t0 = j < N ? at + j * f : at + D + hold + (j - N) * 34,
        t1 = j < N - 1 ? t0 + f : j === N - 1 ? at + D + hold : t0 + 34;
      add(x, [{ opacity: 0 }, { opacity: 0 }], 0, t0, 'linear', 'both');
      add(x, [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], t0, t1 - t0, 'linear', 'forwards');
    });
    const when = (i) => {
      const q = len[i] / all;
      let a = 0,
        b = 1;
      for (let j = 0; j < 20; j++) {
        const m = (a + b) / 2;
        if (ease(m) < q) a = m;
        else b = m;
      }
      return at + D * a;
    };
    const ends = marks.map(([p, a, b]) => {
      const t = when(a);
      if (!p || !X.port) aside(p, small('30px', '14px', '22px'), t - 120, when(b) - t + 420, 0.2, 0.75, 'ease-in-out');
      duck(p, t - 60, when(b) - t + 170);
      return when((a + b) >> 1);
    });
    nod(stops[n], at + D - 20, 1.1);
    return { t: at + D, ends };
  }
  /* the arrow of the 8, cut anew for this head: over it from the one who threw to the one who is next */
  const bow = (rx, ry, s, a0, a1, w) => {
    const at = (t) => {
        const a = ((206 - 232 * t) * Math.PI) / 180;
        return [s * rx * Math.cos(a), -ry * Math.sin(a)];
      },
      dir = (t) => {
        const [x, y] = at(t - 0.01),
          [x2, y2] = at(t + 0.01),
          l = Math.hypot(x2 - x, y2 - y);
        return [(x2 - x) / l, (y2 - y) / l];
      },
      n = Math.max(a0 + 0.02, a1 - 0.14),
      left = [],
      right = [];
    for (let j = 0; j <= 7; j++) {
      const t = lerp(a0, n, j / 7),
        [x, y] = at(t),
        [u, v] = dir(t),
        m = w * (0.62 + 0.38 * t) + rnd(j + 3, 0.8);
      left.push([x + v * m, y - u * m]);
      right.unshift([x - v * m, y + u * m]);
    }
    const [x, y] = at(n),
      [u, v] = dir(n),
      h = w * 2.1,
      z = w * 2.7;
    return outline([...left, [x + v * h, y - u * h], [x + u * z, y + v * z], [x - v * h, y + u * h], ...right]);
  };
  function hop(i, at, hold = 420, long = 0) {
    const h = headEl(i);
    if (!h) return;
    /* everybody sits in a circle: over the others it runs left to right, over me at the bottom right to left. Turned play turns both */
    const b0 = boxOf(h),
      s = (i ? 1 : -1) * X.st.dir,
      w = small(6.5, 5, 6.6),
      rx = b0.w / 2 + w * small(2, 1.7, 1.7),
      b = { ...b0, x: Math.max(b0.x, rx + w * 2.3 + 2 - b0.w / 2) },
      ry = b.h / 2 + w * 1.9,
      f = 42,
      cuts = [
        [0, 0.2],
        [0, 0.42],
        [0, 0.66],
        [0, 0.88],
        [0, 1],
        [0.3, 1],
        [0.55, 1],
        [0.8, 1],
      ],
      e = film(
        cuts.map(([a, c]) => arrow(bow(rx, ry, s, a, c, w), w)),
        b.x + b.w / 2 + 5,
        b.y + b.h / 2 + 5 + w,
      );
    $$('svg>g', e).forEach((g, j) => {
      const t0 = j < 5 ? at + j * f : at + 5 * f + hold + (j - 5) * f,
        t1 = j < 4 ? t0 + f : j === 4 ? at + 5 * f + hold : t0 + f;
      if (calm && j !== 4) return g.remove();
      if (!calm) add(g, [{ opacity: 0 }, { opacity: 0 }], 0, t0, 'linear', 'both');
      add(g, [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], calm ? 0 : t0, calm ? hold : t1 - t0, 'linear', 'forwards');
    });
    if (calm) return void (e.style.zIndex = 390);
    if (!X.port || !i) aside(i, small('26px', '12px', '20px'), at, 9 * f + hold, 0.1, 0.9, 'ease-in-out');
    add(
      h,
      [
        { transform: 'none', transformOrigin: FEET },
        { transform: 'scale(1.07,.8)', transformOrigin: FEET, offset: 0.3 },
        { transform: 'scale(1.07,.8)', transformOrigin: FEET, offset: long ? 0.85 : 0.62 },
        { transform: 'none', transformOrigin: FEET },
      ],
      at + 20,
      330 + long,
      'ease-out',
      'none',
    );
  }

  /* ---------------------------------------------------------------- heads that come up from behind their edge, or go down behind it */
  const inside = (h) => {
    const w = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    w.append(...h.childNodes);
    h.append(w);
    const v = h.viewBox.baseVal;
    return [w, v.height, v.y + v.height - w.getBBox().y + 9];
  };
  const cutEdge = (h, d) => add(h, [{ clipPath: 'inset(-30% -30% 0 -30%)' }, { clipPath: 'inset(-30% -30% 0 -30%)' }], 0, d);
  const rise = (h, t) => {
    cutEdge(h, t + 270);
    const [w, v, u] = inside(h);
    add(
      w,
      [{ transform: `translateY(${u}px)` }, { transform: `translateY(${-v * 0.07}px)`, offset: 0.7 }, { transform: 'none' }],
      t,
      260,
      'ease-out',
    );
  };
  const sink = (h, t) => {
    cutEdge(h, t + 1500);
    const [w, v, u] = inside(h);
    add(
      w,
      [{ transform: 'none' }, { transform: `translateY(${-v * 0.06}px)`, offset: 0.3, easing: 'ease-in' }, { transform: `translateY(${u}px)` }],
      t,
      260,
      'ease-out',
      'forwards',
    );
  };

  /* ---------------------------------------------------------------- the clips. The new state is already drawn; each moves the picture there from `old` and says when the next one may act */
  /* what I drew comes from the deck, and my cards change places */
  function mine(old, e, land, look) {
    const G = X.g.hand,
      els = $$('.card.hand'),
      heaps = new Map(),
      slot = (c) => G.findIndex((q) => q.cards.some((x) => x[2] === c[2])),
      come = (e.draw || []).map((c, i) => ({ c, j: slot(c), t: land + 20 + i * 70 })).filter((q) => els[q.j]);
    /* one that joins others of its kind comes on its own, and the stack grows when it is there */
    for (const q of come) if (G[q.j].k > 1) heaps.set(q.j, [...(heaps.get(q.j) || []), q]);
    heaps.forEach((l, j) => {
      const cards = l.map((q) => q.c);
      without(els[j], j, cards, last(l).t + 240);
    });
    hand(old, 40, look);
    reserve(old, land + 60);
    drew(old, land + 20);
    come.forEach(({ c, j, t }) => {
      const heap = heaps.get(j),
        b = pose(els[j]),
        el = heap ? joining(els[j], j, c, b) : els[j];
      noise(t, 'draw', 0);
      fly(el, old.deckP, b, t, 240, { flip: 1, bk: backOf(el, null, b), arc: 20, late: 1, ...(heap && { z: 210 }) });
      if (heap) gone(el, last(heap).t + 240);
    });
  }
  const drew = (old, at) => {
    const d = last($$('.deck'));
    if (old.st.stock === X.st.stock) return;
    if (d && old.deck) (wasLike(d, old.deck, at), bump(d, at, 0.94, 140));
    else if (old.deck) until(over(old.deck, null, 4), at);
  };
  /* whoever was drunk is not any more: the glass does not make it through the throw */
  function sober(old, at = 90) {
    old.seats.forEach((s, i) => {
      if (!s.jar || !old.st.players[i].drunk || X.st.players[i].drunk) return;
      fallen(s.jar, at);
      nod(i, at - 30, 0.8);
      TL.sober = true;
    });
  }
  /* a card lands on the pile: everything that is the same for every throw. Returns the landing and the pile */
  function lands(old, e, { d = 200, gap = 60, ease = (t) => out3(t) * 0.7 + t * 0.3, lift = 0.2, arc } = {}) {
    const n = e.c.length,
      land = d + gap * (n - 1),
      now = older(old, n, land - 50);
    noise(0, 'whoosh', e.who);
    e.c.forEach((c, i) => {
      const el = now[now.length - n + i];
      if (!el) return;
      const b = pose(el),
        s = source(old, e.who, c, e.blind);
      fly(el, s.p, b, i * gap, d, { ease, flip: s.flip, bk: s.flip ? backOf(el, e.who, b) : null, lift: s.flip ? lift : lift / 2, arc });
      if (i < n - 1) slap(el, d + i * gap, 0.6);
    });
    tape(last(now), land + 40);
    return { land, now, n };
  }
  const E = {
    /* I picked a card, or let go of one */
    pick(old) {
      $$('.card.hand').forEach((el, i) => {
        const a = wasOf(old, i);
        if (a) slide(el, a, 0, 100, a.lies.r ? OUT : POP);
      });
      $$('.own [data-k]').forEach((el) => {
        const a = old.cards.get(el.dataset.k);
        if (a) slide(el, a, 0, 100, a.lies.r ? OUT : POP);
      });
      const had = new Set(old.btn.map((b) => b.outerHTML));
      $$('.btn').forEach((b) => !had.has(b.outerHTML) && since(b, 20, 90));
      return 0;
    },
    throw(old, e) {
      if (e.blind && !e.who) return flip(old, e);
      const gap = e.n4 || e.sk ? 90 : 60,
        { land, now, n } = lands(old, e, { gap }),
        top = last(now),
        r = last(e.c)[0];
      slap(top, land, 1);
      noise(land, 'hit', n, e.who);
      noise(land, 'sting', r, e.who);
      count(old, land);
      chat(old, land);
      sober(old);
      if (e.n4) {
        const word = [0, 1, 2, 3].map((i) => (i % 2 ? 'Never mind' : e.two ? 'Again!' : 'Reverse!')),
          go = boomerang(land + 10, e.usual, e.other, n);
        noise(land + 20, 'four', e.who);
        go.ends.forEach((t, i) => {
          add(top, [{ rotate: '0deg' }, { rotate: `${i % 2 ? 11 : -11}deg`, offset: 0.4 }, { rotate: '0deg' }], t, 260, 'ease-out', 'none');
          stamp(word[i], t + 30, (go.ends[i + 1] ?? go.t + 680) - t + (i < n - 1 ? 130 : 0), i);
        });
        mine(old, e, land, go.t);
        const t = turn(old, land, { wait: go.t - land - 30, say: go.t + 60, cut: 1, again: 1 });
        if (e.last != null) leave(old, e.last, land + 60);
        return t;
      }
      if (e.sk) {
        const st = e.sk > 1 ? 240 : 150,
          end = land + 60 + e.sk * st,
          at = (i) => land + 40 + i * st,
          self = e.overs.includes(e.who);
        noise(land + 40, 'eight', e.who);
        e.overs.forEach((o, i) => {
          const j = e.overs.indexOf(o, i + 1),
            till = j < 0 ? at(e.sk - 1) + 630 : at(j) - 90;
          hop(o, at(i), Math.max(10, till - at(i) - 210), Math.min(500, (e.sk - 1 - i) * 120));
        });
        e.said.forEach((o) => note(o, 'Skipped', land + 190 + e.overs.lastIndexOf(o) * st, 1000));
        if (self || e.again) stamp(self && !e.again ? 'Own goal!' : 'Again!', end + 60, 860);
        mine(old, e, land, land + 180 + e.sk * 150);
        const t = turn(old, land, { wait: end - land + 90, cut: 1, again: 1 });
        if (e.last != null) leave(old, e.last, land + 60);
        return t;
      }
      mine(old, e, land, 200);
      const t = turn(old, land);
      if (e.last == null) return t;
      leave(old, e.last, land + 60);
      return t + 200;
    },
    /* the pile goes to somebody. One card is a nudge, twenty are a disaster */
    eat(old, e) {
      const t = swallow(old, e.who, e.n, 0, { fresh: e.fresh });
      if (e.who) hand(old, 0, t);
      reserve(old, t * 0.6);
      chat(old, t * 0.6);
      sober(old);
      turn(old, t, { from: headAt(X, e.who), t0: 60, back: Math.max(200, t - 60), txt: t * 0.5, at: headAt(X, X.st.turn), wait: 30, grow: 180 });
      return t + 200;
    },
    burn(old, e) {
      const { g } = old,
        n = e.c.length,
        gap = 60,
        d = 210,
        land = d + gap * (n - 1),
        lay = heap([...old.st.pile, ...e.c], old.st.count + n, rnd).slice(-n),
        under = old.pile.map((p) => p.el);
      noise(0, 'whoosh', e.who);
      const all = e.c.map((c, i) => {
        const q = lay[i],
          b = { cx: g.pile.cx + q.x * g.pile.w, cy: g.pile.cy + q.y * g.pile.h, w: g.pile.w, h: g.pile.h, r: q.r },
          s = source(old, e.who, c, e.blind),
          el = over(open(c, b.w, b.h), b, 30 + i, 'card face');
        fly(el, s.p, b, i * gap, d, { flip: s.flip, bk: s.flip ? backOf(el, e.who, b) : null, lift: 0.25, late: 1 });
        slap(el, d + i * gap, i < n - 1 ? 0.6 : 1);
        return el;
      });
      noise(land, 'hit', n, e.who);
      noise(land + 60, 'burn');
      under.forEach((el, i) => over(el, null, 15 + i));
      shove(under, land);
      const num = old.num?.firstChild ? over(old.num, null, 41) : null,
        t = fire(old, last(all), [...under, ...all.slice(0, -1)], num, land + 70, e.n);
      mine(old, e, land, 200);
      chat(old, land + 200);
      nod(e.who, land + 160, 0.6);
      sober(old);
      old.pile.forEach((p) => until($('.tg', p.el), land));
      if (e.last != null) leave(old, e.last, land + 160);
      return turn(old, t, { from: mid(g), t0: 0, back: land + 20, txt: 60, at: headAt(X, Math.max(0, X.st.turn)), wait: 0, grow: 200, again: 1 });
    },
    /* a Joker lands: the pile gives way. Then somebody picks who eats it */
    joker(old, e) {
      const { land, now } = lands(old, e, {
        d: 330,
        ease: (t) => (t < 0.55 ? out3(t / 0.55) * 0.55 : 0.55 + in2((t - 0.55) / 0.45) * 0.45),
        lift: 0.55,
        arc: -16,
      });
      noise(land - 40, 'joker');
      slap(last(now), land, 2.4);
      shove(now.slice(0, -1), land, 3);
      if (old.num?.firstChild) until(over(old.num, null, 41), land);
      mine(old, e, land, land);
      chat(old, land);
      sober(old);
      nod(e.who, land, 1);
      if (e.last != null) leave(old, e.last, land + 60);
      return turn(old, land, { wait: 120, again: 1 });
    },
    /* on an empty table it does nothing, so it falls off */
    fizzle(old, e) {
      const { g } = old,
        c = e.c[0],
        b = { cx: g.pile.cx, cy: g.pile.cy, w: g.pile.w, h: g.pile.h, r: 4 },
        el = over(open(c, b.w, b.h), b, 30, 'card face'),
        s = source(old, e.who, c, e.blind);
      noise(0, 'whoosh', e.who);
      fly(el, s.p, b, 0, 240, { flip: s.flip, bk: s.flip ? backOf(el, e.who, b) : null, lift: 0.3 });
      slap(el, 240, 1);
      noise(240, 'hit', 1, e.who);
      add(
        el,
        [
          { transform: 'rotate(4deg)', opacity: 1 },
          { transform: `translateY(${b.h * 0.6}px) rotate(24deg) scale(.8)`, opacity: 0 },
        ],
        620,
        260,
        'ease-in',
        'forwards',
      );
      mine(old, e, 240, 200);
      chat(old, 240);
      sober(old);
      if (e.last != null) leave(old, e.last, 300);
      return turn(old, 620, { back: 200 });
    },
    /* it is aimed: pink runs from whoever threw it over the pile to whoever gets it */
    send(old, e) {
      const { g } = X,
        c = headAt(X, e.who),
        now = $('.table svg'),
        nu = layer(flowOf(now)),
        pr = layer(old.flow),
        R = far(nu, c),
        m = Math.hypot(g.pile.cx - c[0], g.pile.cy - c[1]);
      noise(0, 'whoosh', e.to);
      nu.after(pr || '');
      if (pr) until(pr, 160);
      add(
        nu,
        [{ clipPath: ring(20, c) }, { clipPath: ring(m, c), offset: 0.5 }, { clipPath: ring(m + 10, c), offset: 0.58 }, { clipPath: ring(R, c) }],
        20,
        560,
        'linear',
        'both',
      );
      add($('.flow', now), [{ opacity: 0 }, { opacity: 0 }], 0, 580);
      if (old.prompt) add(over(old.prompt, null, 81), [{ opacity: 1 }, { opacity: 0 }], 70, 90, 'linear', 'both');
      old.btn.forEach((b) => add(over(b, null, 89), [{ opacity: 1 }, { opacity: 0 }], 0, 90, 'linear', 'both'));
      sent(old, e, 460);
      chat(old, 200);
      return 700;
    },
    /* the pile goes where the Joker points */
    give(old, e) {
      const c = headAt(X, e.to),
        { g } = old,
        aimed = !!old.st.joker,
        pre = aimed ? 60 : 420,
        pk = aimed ? old.flow : pink(old, e),
        t = swallow(old, e.to, e.n, pre, { power: 2, fresh: e.fresh });
      if (e.to) hand(old, 0, t);
      reserve(old, t);
      chat(old, pre);
      if (!aimed) {
        const pr = layer(old.flow);
        if (pr) until(pr, 140);
      }
      if (pk) {
        layer(pk);
        const f = headAt(X, e.who),
          R = far(pk, f),
          m = Math.hypot(g.pile.cx - f[0], g.pile.cy - f[1]),
          R2 = far(pk, c);
        if (!aimed) add(pk, [{ clipPath: ring(20, f) }, { clipPath: ring(m, f), offset: 0.55 }, { clipPath: ring(R, f) }], 0, pre, 'linear', 'both');
        add(pk, [{ clipPath: ring(R2, c) }, { clipPath: ring(0, c) }], pre, t - pre, 'linear', 'forwards');
      }
      old.flow = null;
      if (old.prompt && aimed && !old.st.joker.to) {
        const e2 = over(old.prompt, null, 81);
        add(
          e2,
          [
            { clipPath: ring(far(pk, c), [c[0] - parseFloat(e2.style.left), c[1] - parseFloat(e2.style.top)]) },
            { clipPath: ring(0, [c[0] - parseFloat(e2.style.left), c[1] - parseFloat(e2.style.top)]) },
          ],
          pre,
          t - pre,
          'linear',
          'both',
        );
        old.prompt = null;
      }
      if (e.revived) revive(old, e.to, t);
      nod(e.who, 0, 0.6);
      return turn(old, t, { at: headAt(X, Math.max(0, X.st.turn)), txt: 160, wait: 0, grow: 180, again: 1 });
    },
    /* back to sender */
    parry(old, e) {
      const { g } = old,
        b = { cx: g.pile.cx, cy: g.pile.cy, w: g.pile.w, h: g.pile.h, r: 7 },
        j = [15, 'S', -1],
        s = old.hand.find((h) => h.c[0] === 15 && h.ids.some((id) => !X.g.hand.some((q) => q.cards.some((c) => c[2] === id)))),
        a = e.who ? old.seats[e.who].p : s?.lies || old.seats[0].p,
        land = 220,
        el = over(open(j, b.w, b.h), b, 205, 'card face'),
        c = headAt(X, e.to),
        pr = layer(old.flow),
        m = Math.hypot(g.pile.cx - c[0], g.pile.cy - c[1]) + 60;
      noise(0, 'whoosh', e.who);
      noise(land - 30, 'joker');
      fly(el, a, b, 0, land, { lift: 0.5, ease: (t) => out3(t) * 0.5 + t * 0.5, flip: !!e.who, bk: e.who ? backOf(el, e.who, b) : null });
      slap(el, land, 2.4);
      old.pile.push({ el, p: b, c: j });
      if (!e.given) {
        /* they have one too: now it points the other way */
        const now = $('.table svg'),
          nu = layer(flowOf(now)),
          f = headAt(X, e.who);
        until(el, 900);
        if (pr) until(pr, land + 60);
        nu.after(pr || '');
        add(nu, [{ clipPath: ring(20, f) }, { clipPath: ring(far(nu, f), f) }], land + 60, 420, 'linear', 'both');
        add($('.flow', now), [{ opacity: 0 }, { opacity: 0 }], 0, land + 480);
        if (old.prompt) until(over(old.prompt, null, 81), land);
        old.btn.forEach((b2) => add(over(b2, null, 89), [{ opacity: 1 }, { opacity: 0 }], 0, 90, 'linear', 'both'));
        mine(old, e, land, land);
        sent(old, e, land + 380);
        chat(old, land);
        if (e.last != null) leave(old, e.last, land + 60);
        return land + 620;
      }
      const pre = land + 130,
        t = swallow(old, e.to, e.n, pre, { power: 2, fresh: e.fresh });
      if (e.to) mine(old, e, land, 200);
      else reserve(old, t);
      chat(old, pre);
      if (pr) {
        const R = far(pr, c),
          go = (x, q) =>
            add(
              x,
              [
                { clipPath: ring(R, q) },
                { clipPath: ring(m, q), offset: land / t },
                { clipPath: ring(m, q), offset: pre / t },
                { clipPath: ring(0, q) },
              ],
              0,
              t,
              'linear',
              'both',
            );
        go(pr, c);
        if (old.prompt) {
          const e2 = over(old.prompt, null, 81);
          go(e2, [c[0] - parseFloat(e2.style.left), c[1] - parseFloat(e2.style.top)]);
        }
      }
      old.flow = old.prompt = null;
      if (e.revived) revive(old, e.to, t);
      if (e.last != null) leave(old, e.last, land + 60);
      return turn(old, t, { at: headAt(X, Math.max(0, X.st.turn)), wait: 0, grow: 180, again: 1 });
    },
    /* a card that does not fit bumps against the pile and comes back. Only I see it */
    no(old, e) {
      const g = X.g.pile;
      noise(100, 'block');
      const els = $$('.card.hand'),
        went = new Set();
      e.ids.forEach((id) => {
        const i = X.g.hand.findIndex((q) => q.cards.some((c) => c[2] === id)),
          own = i >= 0 ? els[i] : $(`[data-k="c${id}"]`),
          a = (old.cards.get('c' + id) || {}).lies;
        if (!own || !a || went.has(i)) return;
        if (i >= 0) went.add(i);
        /* only some of a stack: those go alone */
        const some = i >= 0 ? X.g.hand[i].cards.filter((c) => e.ids.includes(c[2])) : [],
          part = some.length > 0 && some.length < X.g.hand[i].k,
          el = part ? over(ofHand(own, i, some[0], some.length), pose(own), 95, 'card face') : own;
        if (part) (without(own, i, some, 420), until(el, 420));
        const b = pose(own),
          x = (g.cx - b.cx) * 0.3,
          y = (g.cy - b.cy) * 0.3,
          hung = Math.hypot(a.cx - b.cx, a.cy - b.cy) > 60;
        add(
          el,
          [
            { transform: `translate(${a.cx - b.cx}px,${a.cy - b.cy}px) rotate(${a.r}deg)`, easing: 'ease-in' },
            {
              transform: hung
                ? `translate(${lerp(a.cx - b.cx, g.cx - b.cx, 0.3)}px,${lerp(a.cy - b.cy, g.cy - b.cy, 0.3)}px) rotate(5deg) scale(1.06)`
                : `translate(${x}px,${y}px) rotate(5deg) scale(1.06)`,
              offset: 0.3,
              easing: 'ease-out',
            },
            { transform: `translate(${x * 0.1}px,${y * 0.1}px) rotate(-5deg)`, offset: 0.58 },
            { transform: 'translate(-5px,0) rotate(2.5deg)', offset: 0.72 },
            { transform: 'translate(4px,0) rotate(-1.5deg)', offset: 0.86 },
            { transform: 'none' },
          ],
          0,
          420,
        );
        if (!part) zed(el, 420, 95);
      });
      bump($('.prompt strong') || $('.prompt'), 125, 1.14, 260);
      $$('.btn,.gh').forEach((x) => since(x, 330, 90));
      old.btn.forEach((b) => add(over(b, null, 89), [{ opacity: 1 }, { opacity: 0 }], 240, 90, 'linear', 'both'));
      return 0;
    },
    /* a closed card that does not fit: a short silence, then everything goes to them */
    flipfail: (old, e) => flip(old, e),
    /* expert: the wrong card costs the pile, and with the fake shot a drink. Afterwards that player is drunk until their next turn is over */
    wrong(old, e) {
      const w = e.who,
        { g } = old,
        n = e.c.length,
        gap = 60,
        land = 200 + gap * (n - 1);
      noise(0, 'whoosh', w);
      e.c.forEach((c, i) => {
        const b = { cx: g.pile.cx + (i - (n - 1) / 2) * g.pile.w * 0.2, cy: g.pile.cy, w: g.pile.w, h: g.pile.h, r: 4 + i * 3 },
          s = source(old, w, c),
          el = over(open(c, b.w, b.h), b, 180 + i, 'card face');
        fly(el, s.p, b, i * gap, 200, { flip: s.flip, bk: s.flip ? backOf(el, w, b) : null, lift: s.flip ? 0.2 : 0.12, late: 1 });
        slap(el, 200 + i * gap, 1);
        wrong(el, land + 120, b.r);
        old.pile.push({ el, p: b, c });
        old.cards.delete('c' + c[2]);
      });
      old.hand = old.hand.filter((h) => !h.up);
      noise(land, 'hit', 1, w);
      noise(land + 120, 'block');
      const pre = land + 360,
        t = swallow(old, w, e.n, pre, { fresh: e.fresh, extra: w ? [] : e.c });
      if (w) hand(old, 0, t);
      reserve(old, t);
      chat(old, t);
      if (!e.shot) return turn(old, t, { t0: pre, from: headAt(X, w), back: t - pre, txt: pre + 80, at: headAt(X, X.st.turn), wait: 30, grow: 180 });
      TL.tags.add(w);
      const done = w ? shower(old, t - 60, w) : bar(t - 120);
      drunkNow(w, done);
      turn(old, t, {
        t0: pre,
        from: headAt(X, w),
        back: t - pre,
        txt: pre + 80,
        at: headAt(X, X.st.turn),
        wait: Math.max(30, done - t + 60),
        grow: 180,
      });
      TL.sick = done + 60;
      return done + 320;
    },
    /* all cards from the deck, round the table */
    deal() {
      const { st, desk } = X,
        dk = last($$('.deck')),
        N = st.players.length,
        all = [],
        from = pose(dk) || { cx: X.g.pile.cx, cy: X.g.pile.cy, w: 60, h: 84, r: 0 },
        by = (i) =>
          i ? (desk ? [...$$('.res.s' + i), ...$$('.opp.s' + i)] : [...$$('.mini i', seatEl(i)), $('.fan', seatEl(i))]) : $$('.own > .card');
      for (let i = 0; i < N; i++) by(i).forEach((el, j) => all.push([el, i, j]));
      all.sort((a, b) => a[2] - b[2] || a[1] - b[1]);
      const gap = Math.min(26, 760 / all.length),
        d0 = 260,
        end = d0 + all.length * gap + 200;
      all.forEach(([el, i], j) => {
        const b = pose(el),
          turns = el.tagName === 'BUTTON' || el.tagName === 'I' || el.classList.contains('reserve');
        fly(el, from, b, d0 + j * gap, 230, { arc: 14, lift: 0.05, flip: turns, bk: turns ? backOf(el, null, b) : null, late: 1, z: 100 + j });
      });
      for (let j = 0; j < 10; j++) noise(d0 + (j * (end - d0 - 200)) / 10, 'deal', j);
      if (dk) {
        const M = all.length,
          out = 9 * N,
          step = Math.max(1, Math.round(M / 16));
        for (let j = 0; j < M; j += step) {
          const c = document.createElement('div');
          c.className = 'tmp';
          c.style.cssText = 'position:absolute;inset:0';
          c.innerHTML = back({ w: dk.offsetWidth, h: dk.offsetHeight, count: st.stock + out - Math.round((out * j) / M) });
          dk.append(c);
          TL.tmp.push(c);
          add(c, [{ opacity: j ? 0 : 1 }, { opacity: j ? 0 : 1 }], 0, d0 + j * gap);
          until(c, d0 + (j + step) * gap);
        }
        for (let t = d0; t < end - 200; t += 130)
          add(dk, [{ transform: 'none' }, { transform: 'translate(-2px,1px) rotate(-2deg)' }, { transform: 'none' }], t, 120, 'linear', 'none');
      }
      $$('.own .lb,.btn,.prompt').forEach((x) => since(x, end, 160));
      return end;
    },
    /* everybody is ready: my cards go to their places, and the first one plays */
    begin(old) {
      hand(old, 60, 60);
      reserve(old, 60);
      chat(old, 200);
      noise(60, 'fight');
      return turn(old, 320, { back: 60, again: 1 });
    },
    swap(old, e) {
      noise(0, 'swap');
      if (!e.who) reserve(old, 0);
      else
        X.st.players[e.who].up.forEach((c, j) => {
          if (c?.[2] === old.st.players[e.who].up[j]?.[2]) return;
          const el = X.desk ? $(`[data-k="${e.who}u${j}"]`) : $$('.mini i', seatEl(e.who))[j],
            b = pose(el);
          if (el) fly(el, old.seats[e.who].p, b, 0, 220, { flip: 1, bk: backOf(el, e.who, b), arc: 10 });
        });
      return 0;
    },
    ready(old, e) {
      noise(0, 'ready');
      add(
        tagEl(e.who),
        [
          { opacity: 0, transform: 'scale(2) rotate(-12deg)' },
          { opacity: 1, transform: 'scale(.92)', offset: 0.7 },
          { opacity: 1, transform: 'none' },
        ],
        0,
        200,
        OUT,
      );
      nod(e.who, 60, 0.5);
      if (!e.who) {
        old.btn.forEach((b) => b.classList.contains('btn') && add(over(b, null, 89), [{ opacity: 1 }, { opacity: 0 }], 0, 90, 'linear', 'both'));
        $$('.tip,.lb.big').forEach((x) => since(x, 90, 120));
      }
      return 0;
    },
    /* somebody leaves in the middle of a round: their head goes down, a bot comes up in the same colour. Name, cards and hat stay */
    leave(old, e) {
      const h = headEl(e.who),
        was = $('.hd', old.seats[e.who].el);
      if (!h || !was) return 0;
      const b = boxOf(h),
        o = over(was.outerHTML, { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, r: 0 }, 216).firstElementChild;
      o.style.cssText = 'position:static;display:block';
      sink(o, 260);
      gone(o, 540);
      rise(h, 760);
      note(e.who, 'Left', 420, 1000);
      chat(old, 420);
      return 1150;
    },
    /* nothing but the turn has changed */
    next: (old) => (chat(old, 0), turn(old, 60)),
  };
  /* the words for a Joker that is on its way */
  function sent(old, e, at) {
    const { st } = X;
    since(
      $('.prompt'),
      at,
      170,
      st.hit
        ? [
            { opacity: 0, transform: 'scale(1.35)' },
            { opacity: 1, transform: 'scale(.97)', offset: 0.7 },
            { opacity: 1, transform: 'none' },
          ]
        : undefined,
    );
    $$('.btn').forEach((x, i) => since(x, at + 120 + i * 50, 120));
    old.seats.forEach(
      ({ ink }, i) =>
        ink && plEl(i) && getComputedStyle(plEl(i)).color !== ink && add(plEl(i), [{ color: ink }, { color: ink }], 0, i === e.to ? at : 40),
    );
    old.seats.forEach((s) => s.tag && until(put2(s.tag, 45), 60));
    nod(e.to, at + 60, 1.2);
    if (!st.hit) return;
    /* and I have one, too */
    const i = X.g.hand.findLastIndex((q) => q.c[0] === 15);
    add(
      $$('.card.hand')[i],
      [{ transform: 'none' }, { transform: 'translateY(-14px)', offset: 0.4 }, { transform: 'none' }],
      at + 240,
      260,
      'ease-out',
      'none',
    );
  }
  /* the way of a Joker that hits at once: the same pink, only drawn for this moment */
  function pink(old, e) {
    const div = document.createElement('div');
    div.innerHTML = picture({ ...old.st, victim: null, aim: null, turn: e.to, joker: { from: e.who, to: e.to, n: e.n } }).html;
    const s = flowOf($('.table svg', div));
    return s;
  }
  /* someone who was out is back */
  function revive(old, i, at) {
    if (i) {
      until(over(old.seats[i].el, null, 12), at);
      since(seatEl(i), at, 1);
      if (X.desk) $$(`.opp.s${i},.res.s${i}`).forEach((e) => since(e, at, 1));
    } else if (old.bench) until(over(old.bench, null, 60), at);
    note(i, 'Back in', at, 1100);
  }

  /* blind: up to the middle, a breath, over. Whether it fits is only clear at the end */
  function flip(old, e) {
    const { g } = old,
      ok = e.e !== 'flipfail',
      c = e.c[0],
      i = e.who,
      now = ok ? older(old, 1, 810) : [],
      b = ok ? pose(last(now)) : { cx: g.pile.cx, cy: g.pile.cy, w: g.pile.w, h: g.pile.h, r: 4 },
      a = source(old, i, c, true).p,
      k = i ? 1.9 : 1.35,
      up = { cx: lerp(a.cx, b.cx, i ? 0.45 : 0.25), cy: i ? lerp(a.cy, b.cy, 0.45) : a.cy - small(70, 34, 70), w: a.w * k, h: a.h * k, r: 0 },
      el = over(open(c, b.w, b.h), b, 210, 'card face'),
      bk = backOf(el, i, b),
      land = 860,
      T = (q) => `translate(${q.cx - b.cx}px,${q.cy - b.cy}px) rotate(${q.r}deg) scale(${q.w / b.w})`;
    noise(0, 'raise', 0);
    noise(land * 0.6, 'whoosh', i);
    add(
      el,
      [
        { transform: T(a), easing: OUT },
        { transform: T(up), offset: 0.24 },
        { transform: T({ ...up, r: -3 }), offset: 0.36 },
        { transform: T({ ...up, r: 3 }), offset: 0.46 },
        { transform: T({ ...up, r: 0 }), offset: 0.54, easing: 'ease-in' },
        { transform: T(up) + ' scale(.04,1.06)', offset: 0.62, easing: 'ease-out' },
        { transform: T(up), offset: 0.7 },
        { transform: T(up), offset: 0.78, easing: IN },
        { transform: `rotate(${b.r}deg)` },
      ],
      0,
      land,
    );
    until(bk, land * 0.62);
    slap(el, land, 1.6);
    sober(old, land);
    if (ok) {
      noise(land, 'hit', 1, i);
      noise(land, 'sting', c[0], i);
      since(last(now), land + 160, 1);
      until(el, land + 170);
      count(old, land);
      chat(old, land);
      reserve(old, land);
      const t = turn(old, land, { t0: land - 200 });
      if (e.last == null) return t;
      leave(old, e.last, land + 60);
      return t + 200;
    }
    noise(land + 100, 'block');
    wrong(el, land + 140, b.r, 240);
    old.pile.push({ el, p: b, c });
    const pre = land + 420,
      t = swallow(old, i, e.n, pre, { fresh: e.fresh });
    chat(old, pre);
    if (i) hand(old, 0, t);
    reserve(old, pre);
    return turn(old, t, { t0: pre, from: headAt(X, i), back: t - pre, txt: pre + (t - pre) * 0.5, at: headAt(X, X.st.turn), wait: 20, grow: 180 });
  }

  /* ---------------------------------------------------------------- what somebody ate: the visible cards, one after the other, along the yellow */
  function swallow(old, i, n, at, { power = 1, fresh = [], extra = [] } = {}) {
    const src = old.pile.slice().reverse(),
      N = Math.max(1, src.length),
      gap = Math.min(30, 330 / N),
      d = 250 + Math.min(110, n * 5),
      mineNow = !i && X.st.own !== 'watch';
    let end = at + (N - 1) * gap + d;
    noise(at, 'take', i);
    old.pile.forEach((p) => until($('.tg', p.el), at + 30));
    if (old.num?.firstChild) until(over(old.num, null, mineNow ? 110 : 179), at + 30);
    if (mineNow) {
      const els = $$('.card.hand'),
        G = X.g.hand,
        left = new Set(),
        was = [];
      els.forEach((el, k) => {
        const a = wasOf(old, k);
        if (!a) return left.add(el);
        was.push([el, a.el]);
        slide(el, a, at + 40, 260);
      });
      /* from the top of the pile down: the card that leaves first is the one on top, and it stays above those that follow.
         What lay too deep to be seen comes last */
      const isNew = new Map([...fresh, ...extra].map((c) => [c[2], c])),
        list = src.map((s) => s.c).filter((c) => isNew.delete(c[2]));
      list.push(...isNew.values());
      const M = Math.max(list.length, 1),
        gp = Math.min(34, 340 / M),
        heaps = new Map(),
        slot = (c) => G.findIndex((q) => q.cards.some((x) => x[2] === c[2]));
      end = Math.max(end, at + (M - 1) * gp + d);
      src.forEach((s, k) => {
        if (s.el.isConnected) above(s.el, at, d, 80 + N - k);
        else over(s.el, s.p, 80 + N - k);
        until(s.el, at + Math.min(k, M - 1) * gp);
      });
      /* several of a kind lie on one another in the hand: each comes on its own, and the stack is there when the last one is */
      list.forEach((c, k) => {
        const j = slot(c),
          el = els[j];
        if (!el) return;
        const from = src[Math.min(k, N - 1)]?.p || { cx: X.g.pile.cx, cy: X.g.pile.cy, w: 60, h: 84, r: 0 },
          b = pose(el),
          t0 = at + k * gp,
          o = { arc: 20, lift: 0.1, late: 1, z: 209 - Math.min(k, 60) };
        if (G[j].k < 2 && left.delete(el)) return fly(el, from, b, t0, d, o);
        const x = joining(el, j, c, b);
        fly(x, from, b, t0, d, o);
        heaps.set(el, [...(heaps.get(el) || []), [x, t0 + d]]);
      });
      heaps.forEach((l, el) => {
        const t = last(l)[1];
        l.forEach(([x]) => gone(x, t));
        if (left.delete(el)) since(el, t, 1);
      });
      was.forEach(([el, o]) => o.classList.contains('hand') && wasLike(el, o, heaps.has(el) ? last(heaps.get(el))[1] : at + 40));
      left.forEach((el) => since(el, end - 60, 60));
      nod(0, end - 160, Math.min(2, 0.5 + n / 10));
    } else {
      const to = handPose(i),
        s = old.seats[i],
        { desk } = X,
        fan = i ? (desk ? $$('.opp.s' + i) : $$('.fan', seatEl(i))) : $$('[data-k="w"]');
      if (s.fanP && s.fan[0]) {
        const w = document.createElement('div');
        w.innerHTML = s.fan[0].outerHTML;
        until(over(w, s.fanP, 12), end - 40);
        since(fan[0], end - 40, 1);
      }
      src.forEach((q, k) => {
        if (q.el.isConnected) above(q.el, at, end - at, 160 + N - k);
        else over(q.el, q.p, 160 + N - k);
        fly(q.el, q.p, { ...to, r: rnd(k + 5, 24) }, at + k * gap, d, {
          ease: (t) => in2(t) * 0.75 + t * 0.25,
          arc: 18 + (k % 3) * 14,
          lift: 0.06,
          gone: 1,
        });
      });
      if (desk && i) s.fan.forEach((x, k) => until(over(x, null, 12 + k), end - 40));
      fan.forEach((x) => {
        const { r } = pose(x);
        if (desk || !i) since(x, end - 40, 1);
        add(
          x,
          [
            { transform: `rotate(${r}deg) scale(1)` },
            { transform: `rotate(${r}deg) scale(${1.08 + Math.min(0.22, n / 70)})`, offset: 0.35 },
            { transform: `rotate(${r}deg) scale(1)` },
          ],
          end - 40,
          200,
          'ease-out',
          'none',
        );
      });
      for (let k = 0, m = Math.min(4, Math.ceil(n / 4)); k < m; k++)
        nod(i, lerp(at + d, end, m < 2 ? 1 : k / (m - 1)) - 30, Math.min(1.8, 0.35 + n / 12) * power * 0.8);
    }
    plusOne(i, n, end - 40);
    return end;
  }
  function plusOne(i, n, at) {
    const pl = plEl(i);
    if (!pl) return;
    const x = document.createElement('div');
    x.innerHTML = plus(n, i ? small(X.g.seats[1].w < 90 ? 27 : 38, 30, 34) : small(38, 28, 38), X.st.players[i].color);
    const e = x.firstChild;
    pl.append(e);
    e.style.zIndex = 226;
    if (!i) Object.assign(e.style, X.land ? { position: 'relative', top: '-15px' } : { position: 'relative', top: 0 });
    TL.tmp.push(e);
    add(
      e,
      still([
        { opacity: 0, transform: 'scale(1.7)' },
        { opacity: 1, transform: 'scale(.95)', offset: 0.08 },
        { opacity: 1, transform: 'none', offset: 0.12 },
        { opacity: 1, transform: 'none', offset: 0.88 },
        { opacity: 0, transform: 'none' },
      ]),
      at,
      1300,
      'linear',
      'both',
    );
  }
  /* somebody has no cards left */
  function leave(old, i, at) {
    TL.tags.add(i);
    noise(at, 'out', !i && X.st.own !== 'watch', i);
    if (i) {
      until(over(old.seats[i].el, null, 12), at);
      if (X.desk) [...old.seats[i].fan, ...old.seats[i].res].forEach((x, j) => until(over(x, null, 13 + j), at));
      since(seatEl(i), at, 1);
      add(
        headEl(i),
        [
          { transform: 'none', transformOrigin: FEET },
          { transform: 'scale(1.1,.8)', transformOrigin: FEET, offset: 0.15 },
          { transform: 'translateY(-26px) scale(.94,1.1) rotate(8deg)', transformOrigin: FEET, offset: 0.45 },
          { transform: 'scale(1.08,.88)', transformOrigin: FEET, offset: 0.8 },
          { transform: 'none', transformOrigin: FEET },
        ],
        at,
        520,
        'ease-out',
        'none',
      );
      add(
        tagEl(i),
        [
          { opacity: 0, transform: 'scale(2) rotate(-12deg)' },
          { opacity: 1, transform: 'scale(.92)', offset: 0.7 },
          { opacity: 1, transform: 'none' },
        ],
        at + 330,
        200,
        OUT,
      );
    } else add($('.bench'), [{ transform: 'translateY(110%)' }, { transform: 'none' }], at + 160, 320, OUT);
  }

  /* ---------------------------------------------------------------- the fire. The match on the ten sets the paper on fire, and the edge eats its way out */
  const FLAMES = [
    'M0 0C-16-10-15-28-8-40C-7-30-2-27 0-24C-2-42 6-56 12-68C13-50 24-42 22-24C26-28 27-34 27-38C34-24 30-6 20 0z',
    'M0 0C-17-14-10-30-13-44C-5-36-1-32 1-28C2-46-2-54 5-72C12-54 21-50 20-30C24-32 28-38 29-46C35-26 31-8 20 0z',
    'M0 0C-14-8-18-24-11-36C-8-26-4-26-1-26C-4-40 10-50 9-66C18-52 22-44 21-26C27-32 25-40 30-42C35-22 28-6 20 0z',
  ];
  const flame = (x, y, s, z) => {
    const w = 60 * s,
      h = 80 * s;
    return over(
      `<svg width="${w}" height="${h}" viewBox="-20 -76 60 80">${FLAMES.map((f) => `<g>${pa(f, Y, `stroke="${K}" stroke-width="${(2.6 / s).toFixed(1)}" stroke-linejoin="round"`)}${pa(f, W, 'transform="translate(5 -2) scale(.46)"')}</g>`).join('')}</svg>`,
      { cx: x + w * 0.067, cy: y - h / 2 + 4 * s, w, h, r: 0 },
      z,
    );
  };
  /* cut paper moves like cut paper: three drawings, twelve times a second */
  const boil = (e, at, d, seed = 0) =>
    $$('svg>g', e).forEach((g, i) => {
      const N = Math.max(3, Math.round(d / 80));
      add(
        g,
        Array.from({ length: N + 1 }, (_, j) => ({ opacity: (j + seed) % 3 === i ? 1 : 0, easing: 'steps(1)' })),
        at,
        d,
        'linear',
        'both',
      );
    });
  const flakes = (x, y, at, n, sp, cols = [K, K, Y]) => {
    for (let i = 0; i < n; i++) {
      const s = 7 + Math.abs(rnd(i + 9, 8)),
        up = 70 + Math.abs(rnd(i + 23, 90)),
        sx = rnd(i + 31, 46),
        t0 = at + Math.abs(rnd(i + 41, 1)) * 260,
        e = over(
          `<svg width="${s}" height="${s}" viewBox="0 0 10 10">${pa(['M1 2 9 0 7 9 0 7z', 'M0 4 6 0 10 6 3 10z', 'M2 0 10 3 5 10z'][i % 3], cols[i % cols.length])}</svg>`,
          { cx: x + rnd(i + 3, 1) * sp, cy: y + rnd(i + 17, sp * 0.7), w: s, h: s, r: 0 },
          45,
        );
      add(
        e,
        [
          { opacity: 0, transform: 'none' },
          { opacity: 1, transform: 'none', offset: 0.02 },
          { opacity: 1, transform: `translate(${sx}px,${-up * 0.6}px) rotate(${sx * 5}deg)`, offset: 0.6 },
          { opacity: 0, transform: `translate(${sx * 0.4}px,${-up}px) rotate(${sx * 9}deg) scale(.4)` },
        ],
        t0,
        620,
        'ease-out',
        'both',
      );
    }
  };
  function fire(old, el, under, num, at, n) {
    const g = old.g.pile,
      u = g.w / 112,
      d = 520 + Math.min(20, n) * 14,
      all = [...under, el],
      bx = { cx: g.cx - 0.1 * g.w, cy: g.cy, w: g.w * 3, h: g.h * 1.9, r: 0 },
      O = [bx.cx - bx.w / 2, bx.cy - bx.h / 2],
      c = [g.cx + 12 * u - O[0], g.cy + 14 * u - O[1]],
      N = 30,
      lie = all.map(pose),
      corners = lie.flatMap((p) =>
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => {
          const t = (p.r * Math.PI) / 180,
            x = (a * p.w) / 2,
            y = (b * p.h) / 2;
          return Math.hypot(p.cx + x * Math.cos(t) - y * Math.sin(t) - O[0] - c[0], p.cy + x * Math.sin(t) + y * Math.cos(t) - O[1] - c[1]);
        }),
      ),
      edge0 = Math.max(...corners),
      R = edge0 / 0.74 + 22 * u; /* the edge wanders by a quarter, and the glow runs 13 behind it: only then is the last corner really gone */
    const poly = (r, j) => {
      const q = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 2 * Math.PI,
          m = Math.max(0, r * (1 + rnd(i + 2, 0.16) + rnd(i * 7 + j, 0.09)) + (i % 2 ? 3 : -3) * u * Math.min(1, r / 12));
        q.push(`${(c[0] + Math.cos(a) * m).toFixed(1)}px ${(c[1] + Math.sin(a) * m).toFixed(1)}px`);
      }
      return `polygon(evenodd,0px 0px,${bx.w}px 0px,${bx.w}px ${bx.h}px,0px ${bx.h}px,0px 0px,${q.join(',')},${q[0]},0px 0px)`;
    };
    const steps = Math.round(d / 45),
      rad = (t) => R * t ** 1.35;
    const make = (cls, less, z) => {
      const box = over('<div></div>', bx, z, 'fire ' + cls);
      all.forEach((x) => {
        const y = x.cloneNode(true);
        y.classList.remove('tmp');
        $('.tg', y)?.remove();
        y.style.left = parseFloat(x.style.left) - O[0] + 'px';
        y.style.top = parseFloat(x.style.top) - O[1] + 'px';
        box.append(y);
      });
      add(box, [{ opacity: 0 }, { opacity: 0 }], 0, at);
      add(
        box,
        Array.from({ length: steps + 1 }, (_, j) => ({ clipPath: poly(Math.max(0, rad(j / steps) - less * u), j) })),
        at,
        d,
        'linear',
        'both',
      );
    };
    make('sil blk', 13, 42);
    make('sil yel', 7, 43);
    make('', 0, 44);
    all.forEach((x) => until(x, at));
    if (num) until(num, at + d * 0.3);
    const covers = (x, y) =>
        lie.some((p) => {
          const t = (-p.r * Math.PI) / 180,
            X1 = x + O[0] + c[0] - p.cx,
            Y1 = y + O[1] + c[1] - p.cy;
          return Math.abs(X1 * Math.cos(t) - Y1 * Math.sin(t)) < p.w / 2 && Math.abs(X1 * Math.sin(t) + Y1 * Math.cos(t)) < p.h / 2;
        }),
      edge = (a) => {
        let r = edge0;
        while (r > 20 && !covers(Math.cos(a) * r, Math.sin(a) * r)) r -= 3;
        return r;
      };
    [-2.75, -2.3, -1.85, -1.4, -0.95, -0.4, 3.3, 2.75, 2.1, 1.3, 0.5].forEach((a, i) => {
      const s = (0.6 + Math.abs(rnd(i + 4, 0.34))) * u * (i > 6 ? 0.8 : 1),
        lim = Math.min(1, (edge(a) / R) ** (1 / 1.35)),
        e = flame(O[0] + c[0], O[1] + c[1], s, i > 6 ? 47 : 46),
        kf = [];
      for (let q = 0; q <= 10; q++) {
        const r = rad((q / 10) * lim),
          z = Math.min(1, q / 2.5) * (q > 8 ? (10 - q) / 2 : 1);
        kf.push({
          transform: `translate(${(Math.cos(a) * r).toFixed(1)}px,${(Math.sin(a) * r + 5 * u).toFixed(1)}px) scale(${(z * (1 + rnd(i + q, 0.12))).toFixed(2)},${(z * (1 + rnd(i * 3 + q, 0.2))).toFixed(2)})`,
          transformOrigin: '43% 95%',
        });
      }
      add(e, kf, at, d * lim, 'linear', 'both');
      boil(e, at, d * lim, i);
    });
    flakes(g.cx, g.cy, at + d * 0.3, 6 + Math.min(10, n), g.w * 0.7);
    return at + d;
  }

  /* ---------------------------------------------------------------- a drink. The glass can be anywhere: h high, the middle at x, y */
  const glass = (x, y, h) => {
    const w = h * 0.82,
      q = { cx: x, cy: y, w, h, r: 0 },
      e = over(
        `<svg width="${w}" height="${h}" viewBox="0 0 82 100">${pa('M4 2 78 0 67 98 16 100z', '#d9e8e6', `stroke="${K}" stroke-width="${(200 / h + 1.6).toFixed(1)}" stroke-linejoin="round"`)}<g class="dr">${pa('M9 17 73 15 64 82 18 84z', '#f0a020')}${pa('M9 17 73 15 71 28 11 30z', Y)}</g>${pa('M17 84 65 82 64 96 18 97z', W)}</svg>`,
        q,
        230,
      );
    e.dr = $('.dr', e);
    e.q = q;
    return e;
  };
  const headBox = (h) => {
    const b = boxOf(h);
    return [b, { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, r: 0 }];
  };
  /* the drunk head is there from the moment the glass is empty */
  const drunkNow = (i, t) => {
    const h = headEl(i),
      c = tagEl(i);
    if (!h) return;
    add(h, [{ opacity: 0 }, { opacity: 0 }], 0, t);
    if (c)
      since(
        c,
        t,
        120,
        [
          { opacity: 0, transform: 'scale(.4)' },
          { opacity: 1, transform: 'none' },
        ],
        POP,
      );
    add(
      h,
      [
        { transform: 'none', transformOrigin: FEET },
        { transform: 'scale(1.12,.8)', transformOrigin: FEET, offset: 0.25 },
        { transform: 'scale(.95,1.06)', transformOrigin: FEET, offset: 0.6 },
        { transform: 'none', transformOrigin: FEET },
      ],
      t,
      300,
      'ease-out',
      'none',
    );
  };
  const empty = (gl, at, d, steps = 1) => {
    const kf = [{ transform: 'none', transformOrigin: '50% 84%' }];
    for (let i = 1; i <= steps; i++)
      kf.push(
        { transform: `scaleY(${(1 - (i - 0.35) / steps).toFixed(2)})`, transformOrigin: '50% 84%', offset: (i - 0.45) / steps },
        { transform: `scaleY(${(1 - i / steps).toFixed(2)})`, transformOrigin: '50% 84%', offset: i / steps },
      );
    add(gl.dr, kf, at, d, 'ease-in-out', 'both');
  };
  const drops = (x, y, at) => flakes(x, y, at, 7, 16, ['#f0a020', Y, '#f0a020']);
  /* somebody slides a glass along the bar, my own head drinks it and wears it */
  function bar(at) {
    const me = X.st.players[0],
      [b, q] = headBox($('.me .hd')),
      hd = over(headSvg({ ...me, drunk: false }, X.g.mine.h), q, 216),
      h = small(60, 58, 74),
      y = b.y + b.h - h / 2 + 2,
      x = b.x + b.w + h * 0.5,
      gl = glass(x, y, h),
      slides = 480,
      t1 = at + slides + 70,
      up = { x: b.x + b.w * 0.86 - x, y: b.y + b.h * 0.52 - y };
    inTable(gl, 230);
    add(
      gl,
      [
        { transform: `translate(${wide() - x + h}px,0) rotate(0deg)`, easing: 'cubic-bezier(.15,.6,.3,1)' },
        { transform: 'translate(0,0) rotate(-13deg)', offset: 0.8, easing: 'ease-out' },
        { transform: 'translate(0,0) rotate(5deg)', offset: 0.92 },
        { transform: 'none' },
      ],
      at,
      slides,
      'linear',
      'both',
    );
    add(
      gl,
      [
        { transform: 'none', easing: 'ease-in-out' },
        { transform: `translate(${up.x}px,${up.y}px) rotate(-62deg)`, offset: 0.3 },
        { transform: `translate(${up.x - 3}px,${up.y - 7}px) rotate(-116deg)`, offset: 0.62 },
        { transform: `translate(${up.x - 3}px,${up.y - 7}px) rotate(-120deg)` },
      ],
      t1,
      520,
      'linear',
      'forwards',
    );
    add(
      hd,
      [
        { transform: 'none', transformOrigin: FEET },
        { transform: 'rotate(-6deg)', transformOrigin: FEET, offset: 0.3 },
        { transform: 'rotate(-19deg)', transformOrigin: FEET, offset: 0.62 },
        { transform: 'rotate(-19deg)', transformOrigin: FEET },
      ],
      t1,
      520,
      'ease-in-out',
      'forwards',
    );
    empty(gl, t1 + 170, 330, 2);
    /* over the head, upside down, down on it */
    const t2 = t1 + 540,
      u = b.h / 120,
      to = { x: b.x + b.w / 2 - gl.q.cx, y: b.y - 11 * u - gl.q.cy, s: (56 * u) / h },
      from = { x: up.x - 3, y: up.y - 7 },
      m = { x: lerp(from.x, to.x, 0.6), y: Math.min(from.y, to.y) - b.h * 0.5 },
      done = t2 + 260;
    add(
      gl,
      [
        { transform: `translate(${from.x}px,${from.y}px) rotate(-120deg) scale(1)`, easing: 'ease-out' },
        {
          transform: `translate(${m.x}px,${m.y}px) rotate(${lerp(-120, -188, 0.7)}deg) scale(${lerp(1, to.s, 0.6)})`,
          offset: 0.55,
          easing: 'ease-in',
        },
        { transform: `translate(${to.x}px,${to.y}px) rotate(-188deg) scale(${to.s})` },
      ],
      t2,
      260,
      'linear',
      'forwards',
    );
    add(
      hd,
      [
        { transform: 'rotate(-19deg)', transformOrigin: FEET },
        { transform: 'none', transformOrigin: FEET },
      ],
      t2,
      200,
      'ease-in',
      'forwards',
    );
    gone(gl, done);
    gone(hd, done);
    drops(b.x + b.w / 2, b.y, done);
    return done;
  }
  /* the others are far away: it slides along the table in front of them, hops up and is on the head */
  function shower(old, at, i) {
    const h = headEl(i),
      [b, q] = headBox(h),
      o = over($('.hd', old.seats[i].el).outerHTML, q, 216),
      j = boxOf($('.jr', h)),
      hh = small(50, 42, 58),
      x = j.x + j.w / 2,
      y = j.y + j.h / 2,
      gl = glass(x, y, hh),
      done = at + 640,
      s = j.w / (hh * 0.95),
      low =
        Math.max(
          ...[seatEl(i), ...(X.desk ? $$(`.opp.s${i},.res.s${i}`) : $$('.mini', seatEl(i)))].map((e) => {
            const z = boxOf(e);
            return z.y + z.h;
          }),
        ) +
        hh * small(1, 0.62, 0.62),
      px = Math.min(wide() - hh * 0.6, b.x + b.w * 0.5 + hh * small(2.2, -0.2, 1.2)) - x,
      py = low - y;
    Object.assign(o.firstElementChild.style, { position: 'absolute', left: 0, bottom: 0, display: 'block' });
    gone(o, done);
    inTable(gl, 230);
    add(
      gl,
      [
        { transform: `translate(${wide() - x + hh}px,${py}px)`, easing: 'cubic-bezier(.2,.6,.4,1)' },
        { transform: `translate(${px}px,${py}px) rotate(-12deg)`, offset: 0.5, easing: 'ease-out' },
        { transform: `translate(${px}px,${py}px) rotate(4deg)`, offset: 0.6, easing: 'ease-out' },
        {
          transform: `translate(${px * 0.62}px,${Math.max(-y + hh * 0.55, -hh * 0.7)}px) rotate(-80deg) scale(${lerp(1, s, 0.6).toFixed(2)})`,
          offset: 0.82,
          easing: 'ease-in',
        },
        { transform: `translate(0,0) rotate(-172deg) scale(${s.toFixed(2)})` },
      ],
      at,
      640,
      'linear',
      'both',
    );
    empty(gl, at + 480, 150);
    gone(gl, done);
    drops(x, y, done);
    return done;
  }
  function fallen(j, at) {
    const h = j.b.h,
      m = (j.r * Math.PI) / 180,
      u = h / (58 * Math.cos(m) + 56 * Math.abs(Math.sin(m))),
      x = h * 1.9,
      q = over(
        `<svg width="${56 * u}" height="${58 * u}" viewBox="21 -49 60 60">${JAR.map(([d, f]) => pa(d, f, `stroke="${K}" stroke-width="5" stroke-linejoin="round"`)).join('')}</svg>`,
        { cx: j.b.x + j.b.w / 2, cy: j.b.y + h / 2, w: 56 * u, h: 58 * u, r: 0 },
        217,
      );
    add(
      q,
      [
        { transform: `rotate(${j.r}deg)`, easing: 'ease-out' },
        { transform: `translate(${x * 0.55}px,${-h * 0.7}px) rotate(70deg)`, offset: 0.4, easing: 'ease-in' },
        { transform: `translate(${x}px,${h * 2}px) rotate(176deg)` },
      ],
      at,
      460,
      'linear',
      'both',
    );
    add(q, [{ opacity: 1 }, { opacity: 0 }], at + 640, 180, 'linear', 'forwards');
  }

  /* ---------------------------------------------------------------- drunk. The table is seen through a picture that bends it: one filter, so cards, names and buttons bend together and stay sharp.
     Slow waves run through it. On my own turn it is much weaker, and everything stays where the finger expects it. Is somebody else drunk, only their place bends */
  const sick = (() => {
    const N = 128,
      maps = {},
      TAU = 2 * Math.PI,
      sm = (t) => {
        t = clamp(t);
        return t * t * (3 - 2 * t);
      },
      FN = {};
    /* red moves a point left and right, green up and down, grey leaves it alone */
    const map = (name) =>
      (maps[name] ??= (() => {
        const c = document.createElement('canvas'),
          f = FN[name];
        c.width = c.height = N;
        const x = c.getContext('2d'),
          d = x.createImageData(N, N);
        for (let j = 0; j < N; j++)
          for (let i = 0; i < N; i++) {
            const [a, b, al = 1] = f((i + 0.5) / N, (j + 0.5) / N),
              o = (j * N + i) * 4;
            d.data[o] = 127.5 + 127.5 * a;
            d.data[o + 1] = 127.5 + 127.5 * b;
            d.data[o + 2] = 128;
            d.data[o + 3] = al * 255;
          }
        x.putImageData(d, 0, 0);
        return c.toDataURL();
      })());
    const rimOf = (x, y) => Math.min(x, 1 - x, y, 1 - y);
    FN.wave = (x, y) => [Math.sin(y * 2 * TAU) * 0.72 + Math.sin(y * 3 * TAU + 1) * 0.28, Math.sin(x * TAU) * 0.5 + Math.sin(x * 2 * TAU + 2) * 0.22];
    FN.rand = (x, y) => [0, 0, 1 - sm((rimOf(x, y) - 0.012) / 0.09)];
    FN.waveS = (x, y) => FN.wave(x, y).map((v) => v * sm(rimOf(x, y) / 0.3));
    let box = null,
      st = null,
      raf = 0,
      shape = '';
    const place = (i) => {
      if (!i) return { x: 0, y: 0, w: wide(), h: root.offsetHeight };
      const l = [seatEl(i), ...$$(`.opp.s${i},.res.s${i}`), ...$$('.mini,.fan,.hd', seatEl(i))].filter(Boolean).map(boxOf),
        x = Math.min(...l.map((b) => b.x)) - 14,
        y = Math.min(...l.map((b) => b.y)) - 14;
      return { x, y, w: Math.max(...l.map((b) => b.x + b.w)) + 14 - x, h: Math.max(...l.map((b) => b.y + b.h)) + 14 - y };
    };
    /* what lies where at this moment: [picture, x, y, width, height], and how strongly it bends */
    const scene = (ph) => {
      const s = ph / 1000,
        p = st.p[0];
      if (st.who[0]) return [st.p.map((q) => ['waveS', q.x, q.y, q.w, q.h]), 34 * Math.sin(s * 2.1 + 0.9) * small(1, 1, 1.3)];
      const x = p.x - ((((s * 0.13) % 1) + 1) % 1) * p.w,
        y = p.y - ((((s * 0.19) % 1) + 1) % 1) * p.h;
      return [
        [
          ...[
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ].map(([a, b]) => ['wave', x + a * p.w, y + b * p.h, p.w + 0.5, p.h + 0.5]),
          ['rand', p.x, p.y, p.w, p.h],
        ],
        (34 + 8 * Math.sin(s * 0.9)) * small(1, 0.8, 1.5),
      ];
    };
    const amp = (t) =>
      t < st.at
        ? st.from
        : lerp(st.from, st.to, io(clamp((t - st.at) / Math.max(1, st.d)))) +
          (calm ? 0 : st.kick * Math.sin(Math.PI * Math.min(1, (t - st.at) / (st.d * 1.8))));
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    function paint(t) {
      if (!st) return;
      st.t = t;
      const A = amp(t);
      if (Math.abs(A) < 0.004 && st.to === 0) {
        root.style.filter = '';
        if (t > st.at + st.d) (stop(), (st = null));
        return;
      }
      const [tiles, k] = scene(calm ? 900 : st.ph + t),
        w = wide(),
        h = root.offsetHeight,
        [bx, by] = bleed,
        key = [w, h, tiles.length, bx, by].join();
      if (!box) {
        box = document.createElement('div');
        box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
        root.parentNode.append(box);
      }
      if (shape !== key) {
        shape = key;
        box.innerHTML = `<svg width="0" height="0"><filter id="sick" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="${-bx}" y="${-by}" width="${w + 2 * bx}" height="${h + 2 * by}" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(128,128,128)" result="n"/>${tiles.map((l, i) => `<feImage preserveAspectRatio="none" href="${map(l[0])}" result="i${i}"/>`).join('')}<feMerge result="m"><feMergeNode in="n"/>${tiles.map((_, i) => `<feMergeNode in="i${i}"/>`).join('')}</feMerge><feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G"/>${devicePixelRatio < 1.5 ? '<feGaussianBlur stdDeviation=".7"/>' : ''}<feComposite in2="SourceGraphic" operator="over"/></filter></svg>`;
      }
      box
        .querySelectorAll('feImage')
        .forEach((e, i) => ['x', 'y', 'width', 'height'].forEach((n, j) => e.setAttribute(n, (+tiles[i][j + 1]).toFixed(2))));
      $('feDisplacementMap', box).setAttribute('scale', (k * A).toFixed(2));
      $('feGaussianBlur', box)?.setAttribute('stdDeviation', (0.7 * Math.min(1, A * 2.5)).toFixed(2));
      /* the pictures are loaded before the first sip, but nothing is bent or soft until then */
      const want = Math.abs(A) < 0.004 ? '' : 'url("#sick")';
      if (root.style.filter !== want) root.style.filter = want;
    }
    const loop = () => {
      raf = requestAnimationFrame(loop);
      paint((performance.now() - st.t0) * rate);
      if (calm && st && st.t > st.at + st.d) stop();
    };
    return {
      /* a new move: from as it is now to what it should be, starting at `at` */
      move(at, d = 420, kick = 0) {
        const list = X.st.players.filter((p) => p.drunk && !p.out).map((p) => p.seat),
          who = list[0] === 0 ? [0] : list,
          same = st && String(who) === String(st.who),
          now = st && (same || !who.length) ? amp(st.t) : 0;
        if (!who.length && !st) return;
        const w = who.length ? who : st.who,
          to = !who.length ? 0 : w[0] ? 1 : (X.st.turn ? 1 : 0.34) * (calm ? 0.5 : 1);
        st = {
          who: w,
          p: who.length ? w.map(place) : st.p,
          from: now,
          to,
          at,
          d: calm ? 1 : d,
          kick,
          ph: st ? st.ph + st.t : 0,
          t: 0,
          t0: performance.now(),
        };
        paint(0);
        if (!raf && st) loop();
      },
      off() {
        stop();
        st = null;
        root.style.filter = '';
      },
    };
  })();

  /* ---------------------------------------------------------------- Calm. Nothing moves and nothing shines through: only finished pictures of the table, one after the other.
     Cards and the log change at once, words leave before new ones come, light and colour fade. */
  const SOLID = '.card,.fan,.mini,.pile-over,.log',
    WORDS = '.prompt,.btn,.gh,.tip,.tg,.own .lb',
    STEP = 230;
  const says = (text) => ({ prompt: { tone: 'wait', pre: text, also: [] }, take: 0, sel: [], my: false });
  const idleOnly = (f) => $$('.btn,.gh', f).forEach((x) => x.remove()); // a picture in between has nothing to press
  const paint = (o) => picture({ ...X.st, victim: null, aim: null, joker: null, hit: false, ...o }).html;
  const pic = (html, z, cls = '') => {
    const e = document.createElement('div');
    e.className = `tmp pic ${cls}`;
    e.innerHTML = html;
    $('.dr', e)?.remove(); // the emojis lie above all of it, once
    e.style.zIndex = z;
    root.append(e);
    TL.tmp.push(e);
    return e;
  };
  /* list: [picture or null for the final one, when, how long the light takes (negative: everything fades), edit]. The first picture is the old one */
  function frames(old, list) {
    const final = root.innerHTML,
      all = [{ el: pic(old.html, 300 + list.length * 2) }];
    list.forEach(([html, , , edit], i) => {
      const el = html && pic(html, 300 + (list.length - i - 1) * 2);
      if (el && edit) edit(el);
      all.push({ el, html: el ? el.innerHTML : final });
    });
    list.forEach(([, at, dur = 150], i) => {
      const up = all[i].el,
        nx = all[i + 1],
        box = document.createElement('div'),
        wait = 80,
        d = Math.abs(dur);
      box.innerHTML = nx.html;
      const pile = $('.card.pile', box);
      if (dur > 0) {
        $$(SOLID, up).forEach((e) => {
          if ((!pile && e.matches('.pile,.pile-over')) || e.parentNode.closest(SOLID)) return;
          if (at > 0) until(e, at);
          else add(e, [{ opacity: 0 }, { opacity: 0 }], 0, 1, 'linear', 'both');
        });
        const top = pic(nx.html, 301 + (list.length - i) * 2, 'cards');
        add(top, [{ opacity: 0 }, { opacity: 0 }], 0, at);
        add(top, [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], at, wait + d, 'linear', 'forwards');
      }
      const same = new Set($$(WORDS, box).map((e) => e.outerHTML));
      $$(WORDS, up).forEach((e) => !same.has(e.outerHTML) && add(e, [{ opacity: 1 }, { opacity: 0 }], at, wait, 'linear', 'forwards'));
      add(up, [{ opacity: 1 }, { opacity: 0 }], at + wait, d, 'linear', 'forwards');
    });
    return last(list)[1] + STEP;
  }
  const CALM = {
    throw(old, e) {
      noise(0, 'hit', e.c.length, e.who);
      noise(0, 'sting', last(e.c)[0], e.who);
      if (e.blind) return CALM.flip(old, e);
      if (!e.sk) {
        const t = frames(old, [[null, 0]]);
        if (e.n4) stamp(e.n4 % 2 ? (e.two ? 'Again!' : 'Reverse!') : 'Never mind', 60, 1500);
        return t;
      }
      const words = e.said.length ? `${names(e.said.map(who))} ${e.said.length > 1 ? 'are' : 'is'} skipped` : `${who(X.st.turn)} goes again`,
        h = paint({ turn: e.overs[0], ...says(words) });
      new Set(e.overs).forEach((o) => hop(o, 0, 1500));
      e.said.forEach((o) => note(o, 'Skipped', 0, 1500));
      if (e.again || e.overs.includes(e.who)) stamp(e.again ? 'Again!' : 'Own goal!', 60, 1450);
      return frames(old, [
        [h, 0, 150, (f) => $$('.tg', f).forEach((x) => x.textContent === 'Next' && x.remove())],
        [null, 750],
      ]);
    },
    eat(old, e) {
      noise(0, 'take', e.who);
      plusOne(e.who, e.n, 0);
      return frames(old, [[null, 0, 260]]);
    },
    burn(old, e) {
      noise(0, 'hit', e.c.length, e.who);
      noise(700, 'burn');
      return frames(old, [
        [paint({ turn: e.who, pile: [...old.st.pile, ...e.c], count: e.n, thrower: e.who, ...says(`${who(e.who)} burns ${e.n} cards`) }), 0],
        [null, 850, 320],
      ]);
    },
    joker: (old) => (noise(0, 'joker'), frames(old, [[null, 0]])),
    send: (old) => (noise(0, 'whoosh', 0), frames(old, [[null, 0, 260]])),
    give(old, e) {
      noise(old.st.joker ? 0 : 900, 'take', e.to);
      plusOne(e.to, e.n, old.st.joker ? 0 : 900);
      if (old.st.joker) return frames(old, [[null, 0, 260]]);
      return frames(old, [
        [
          picture({
            ...old.st,
            victim: null,
            aim: null,
            turn: e.to,
            joker: { from: e.who, to: e.to, n: e.n },
            ...says(`${who(e.to)} gets ${e.n > 1 ? `all ${e.n}` : 'the card'}`),
          }).html,
          0,
          150,
          idleOnly,
        ],
        [null, 900, 260],
      ]);
    },
    parry(old, e) {
      noise(0, 'joker');
      if (!e.given) return frames(old, [[null, 0, 260]]);
      noise(900, 'take', e.to);
      plusOne(e.to, e.n, 900);
      return frames(old, [
        [
          picture({
            ...old.st,
            turn: e.to,
            joker: { from: e.who, to: e.to, n: e.n },
            ...says(`${who(e.to)} gets ${e.n > 1 ? `all ${e.n}` : 'the card'} back`),
          }).html,
          0,
          150,
          idleOnly,
        ],
        [null, 900, 260],
      ]);
    },
    no(old, e) {
      noise(0, 'block');
      const f = $('.prompt strong') || $('.prompt');
      if (f) add(f, [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], 0, 360, 'linear', 'none');
      return 0;
    },
    /* a closed card opens where it lies */
    flip(old, e) {
      const ok = e.e !== 'flipfail',
        i = e.who,
        j = old.st.players[i].down.findIndex((d, k) => d !== null && X.st.players[i].down[k] === null),
        shown = [
          old.html,
          0,
          150,
          (f) => {
            const el = i ? (X.desk ? $(`[data-k="${i}d${j}"]`, f) : $$('.mini i', $$('.seat', f)[i - 1])[j]) : $(`[data-k="d${j}"]`, f);
            if (el) el.innerHTML = open(e.c[0], parseFloat(el.style.width), parseFloat(el.style.height));
          },
        ];
      if (ok) return frames(old, [shown, [null, 800]]);
      noise(800, 'block');
      noise(1700, 'take', i);
      plusOne(i, e.n, 1700);
      return frames(old, [
        shown,
        [picture({ ...old.st, pile: [...old.st.pile, e.c[0]], count: e.n, thrower: i, ...says(`${rankName(e.c[0][0])} doesn't fit`) }).html, 800],
        [null, 1700, 260],
      ]);
    },
    wrong(old, e) {
      const w = e.who,
        dr = e.shot && tagEl(w);
      noise(0, 'block');
      noise(1000, 'take', w);
      plusOne(w, e.n, 1000);
      if (dr) since(dr, 1000, 1);
      TL.sick = 1000;
      return frames(old, [
        [
          picture({
            ...old.st,
            hand: old.st.hand.filter((c) => !e.c.some((x) => x[2] === c[2])),
            pile: [...old.st.pile, ...e.c],
            count: old.st.count,
            thrower: w,
            ...says(old.st.prompt?.pre || ''),
          }).html,
          0,
          150,
          idleOnly,
        ],
        [null, 1000, 260],
      ]);
    },
    deal: (old) => (noise(0, 'deal', 0), old ? frames(old, [[null, 0, -320]]) : 200),
    leave(old, e) {
      note(e.who, 'Left', 0, 1600);
      return frames(old, [[null, 0, 260]]);
    },
    ready: (old, e) => (noise(0, 'ready'), frames(old, [[null, 0]])),
    swap: (old, e) => (noise(0, 'swap'), frames(old, [[null, 0]])),
    begin: (old) => (noise(0, 'fight'), frames(old, [[null, 0, 260]])),
    pick: (old) => 0,
  };
  CALM.flipfail = CALM.flip;

  /* ---------------------------------------------------------------- what the table can ask for */
  const clean = () => {
    if (!TL) return;
    TL.timers.forEach(clearTimeout);
    for (const a of TL.a)
      try {
        a.cancel();
      } catch {}
    TL.tmp.forEach((e) => e.remove());
    TL = null;
  };
  /* the keyboard keeps its place when the picture is new */
  const KEYS = ['data-k', 'data-hand', 'data-seat', 'data-do', 'data-emoji'];
  function draw(st) {
    clean();
    const a = document.activeElement,
      key = root.contains(a) && KEYS.find((k) => a.hasAttribute(k)),
      val = key && a.getAttribute(key),
      p = picture(st);
    root.innerHTML = p.html;
    X = p.x;
    if (key) root.querySelector(`[${key}="${CSS.escape(val)}"]`)?.focus({ preventScroll: true });
  }
  return {
    get x() {
      return X;
    },
    get busy() {
      return !!TL;
    },
    set(o) {
      if ('calm' in o) calm = o.calm;
      if ('rate' in o) rate = o.rate;
      if (o.bleed) bleed = o.bleed;
    },
    /** Just show it. */
    draw(st) {
      draw(st);
      sick.move(0, 1);
    },
    /** Play one event and end at st. Returns { free: the next one may act, end: nothing moves any more, land: when it is said in the chat }, in ms of the real clock. */
    beat(ev, st) {
      clean();
      const old = scan();
      if (old) old.bench = $('.bench');
      draw(st);
      TL = { a: [], tmp: [], timers: [], tags: new Set(), end: 0, land: 0 };
      try {
        if (calm) TL.free = (CALM[ev.e] || ((o) => frames(o, [[null, 0]])))(old, ev);
        else {
          /* people are in front of cards: a card goes behind a head, never across a face */
          $$('.hd').forEach((h) => add(h, [{ zIndex: 215 }, { zIndex: 215 }], 0, 1, 'linear', 'both'));
          TL.free = E[ev.e](old, ev);
        }
      } catch (e) {
        /* a picture is never worth a broken game: show the table as it is */
        console.error(e);
        clean();
        sick.move(0, 1);
        return { free: 0, end: 0, land: 0 };
      }
      if (ev.e !== 'pick')
        sick.move(...(calm ? [TL.sick ?? 0] : TL.sick ? [TL.sick, 900, 0.5] : TL.sober ? [160, 520] : [Math.max(0, TL.free - 200)]));
      return { free: TL.free / rate, end: TL.end / rate, land: TL.land / rate };
    },
    clean,
    /** Only the lines of the chat and its counter. */
    patch(st) {
      const d = document.createElement('div');
      d.innerHTML = picture(st).html;
      for (const q of ['.o.log', '.o.top:not(.card)']) {
        const a = $$(q).find((e) => !e.classList.contains('tmp')),
          b = $(q, d);
        if (a && b && a.innerHTML !== b.innerHTML) a.replaceWith(b);
      }
      X.st.log = st.log;
      X.st.unread = st.unread;
    },
    /** The emojis of a phone come and go over the table: whatever moves there goes on. */
    drawer(st) {
      const old = $('.dr:not(.bye)'),
        d = document.createElement('div');
      d.innerHTML = picture(st).html;
      const now = $('.dr', d),
        slide = (el, back) => {
          const dw = $('.dw', el),
            k = calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'translateY(104%)' }, { transform: 'none' }];
          return dw.animate(back ? k.reverse() : k, { duration: calm ? 130 : 190, easing: back ? 'ease-in' : OUT, fill: back ? 'forwards' : 'none' });
        };
      X.st.picker = st.picker;
      if (now) {
        root.append(now);
        old ? old.remove() : slide(now);
      } else if (old) {
        old.classList.add('bye');
        slide(old, true).onfinish = () => old.remove();
      }
    },
    /** An emoji flies from one head to another. It has its own layer, so nothing waits for it and nothing stops it. */
    lob(from, to, emoji) {
      if (!X || !X.st.players[from]) return;
      const [a, b] = headAt(X, X.st.players[to] ? to : from),
        [c, d] = headAt(X, from),
        s = small(66, 46, 74),
        el = document.createElement('div'),
        N = 14,
        h = X.land ? 40 : 110,
        kf = [],
        run = (k, o) => {
          const an = el.animate(k, { fill: 'none', ...o });
          an.playbackRate = rate;
          return an;
        };
      el.className = 'o';
      el.style.cssText = `left:${a - s / 2}px;top:${b - s / 2}px;width:${s}px;height:${s}px;font-size:${s * 0.86}px`;
      el.append(document.createElement('span'));
      el.firstChild.textContent = emoji;
      air.append(el);
      const over1 = () => el.remove();
      if (calm) return void (run([{ opacity: 1 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], { duration: 1500 }).onfinish = over1);
      for (let i = 0; i <= N; i++) {
        const t = i / N,
          q = 4 * t * (1 - t);
        kf.push({
          transform: `translate(${(c - a) * (1 - t)}px,${(d - b) * (1 - t) + (X.desk ? -1 : 1) * h * q}px) rotate(${-400 * (1 - t)}deg) scale(${0.45 + 0.55 * t + 0.5 * q})`,
        });
      }
      run(kf, { duration: 430 });
      run(
        [{ transform: 'none' }, { transform: 'scale(1.35,.72)', offset: 0.25 }, { transform: 'scale(.92,1.1)', offset: 0.6 }, { transform: 'none' }],
        { delay: 430, duration: 220, easing: 'ease-out' },
      );
      run(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translateY(${s * 0.8}px) rotate(14deg)`, opacity: 0 },
        ],
        { delay: 1350, duration: 260, easing: 'ease-in' },
      ).onfinish = over1;
      const shake = (i, at, f) =>
        headEl(i)?.animate(
          [
            { transform: 'none', transformOrigin: FEET },
            { transform: `translateY(${2 * f}px) rotate(${-7 * f}deg)`, transformOrigin: FEET, offset: 0.3 },
            { transform: `rotate(${4 * f}deg)`, transformOrigin: FEET, offset: 0.62 },
            { transform: 'none', transformOrigin: FEET },
          ],
          { delay: at / rate, duration: (230 + 60 * f) / rate, easing: 'ease-out' },
        );
      shake(from, 0, 0.5);
      if (to !== from) shake(to, 430, 1.5);
    },
    /** Somebody pressed what they can't press now: the reason nods. */
    hint(el = $('.prompt strong') || $('.prompt') || $('.tip')) {
      el?.animate(
        calm
          ? [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }]
          : [{ transform: 'none' }, { transform: 'scale(1.12)', offset: 0.3 }, { transform: 'none' }],
        { duration: 240, easing: 'ease-out' },
      );
    },
    stop() {
      clean();
      sick.off();
      air.replaceChildren();
      root.innerHTML = '';
      X = null;
    },
  };
}
