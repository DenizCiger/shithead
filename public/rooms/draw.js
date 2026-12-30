/* Draws everything around the table: start, invite and lobby, the ending, the rules, the settings and the question before leaving.
   One picture from one state, no memory, like table/draw.js. rooms.js says what is in the state and what the buttons do.
   One place, one job: invite and lobby are one page, sitting down only changes my seat and the bottom row.
   Quiet button left, main button right, as on the table. Yellow is what I should do now, white is what is chosen, an outline can be pressed.
   Names and messages are typed by players: esc() and put() escape them. data-k says which element is the same one in the next picture. */
import {
  K,
  Y,
  W,
  P,
  G,
  TAB,
  FLO,
  RIM,
  INK,
  SEAT,
  mix,
  esc,
  word,
  cut,
  slab,
  chip,
  tint,
  ico,
  icb,
  headSvg,
  face,
  logo,
  loser,
  poster,
  textWidth,
} from '../table/paper.js';
import { STAGE, DESK_W } from '../table/place.js';
import { ALWAYS, HOUSE, LEVELS, PRESET_NAMES, presetOf } from './rules.js';

const at = (k, x, y, w, h, s, c = '', tag = 'div', attrs = '') =>
  `<${tag} class="at ${c}" data-k="${k}" ${attrs} style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${s}</${tag}>`;

/* one button. how: main | quiet | dark (on a coloured seat) | hurt (the one that hurts, on a coloured seat) | on (chosen) | pick (not chosen) | dis (not now) */
const LOOK = { main: [Y], dark: [K], on: [W], quiet: ['none', G], pick: ['none', G], hurt: ['none', K], dis: ['none', RIM] };
const bt = (act, w, h, text, how = 'quiet', { set, label, cls = '', seed = 1 } = {}) => {
  const [fill, line] = LOOK[how];
  return `<button class="b ${how} ${cls}" data-k="${act}" data-a="${act}"${how === 'dis' ? ' disabled' : ''}${set == null ? '' : ` aria-pressed="${!!set}"`}${label ? ` aria-label="${esc(label)}"` : ''} style="width:${w}px;height:${h}px">${slab(w, h, fill, { s: seed, line, lw: how === 'pick' ? 1.5 : 2 })}<span>${text}</span></button>`;
};
/* a small button in the corner of a seat: outlined, so it differs from the filled strips You and Host. The area to tap is larger than the outline */
const corner = (act, text, w, h, label = text) =>
  `<button class="cor" data-k="${act}" data-a="${act}" aria-label="${esc(label)}"><span style="width:${w}px;height:${h}px">${slab(w, h, 'none', { s: text.length, line: 'currentColor', lw: 1.5 })}<i>${text}</i></span></button>`;
/* one of a few: the chosen one is a white slab. off: answers that are not possible now */
const pick = (act, list, now, widths, h, off = () => false) =>
  `<div class="pk1">${list.map(([v, t], i) => bt(`${act}:${v}`, widths[i] ?? widths.at(-1), h, t, `${v}` === `${now}` ? 'on' : off(v) ? 'dis' : 'pick', { set: `${v}` === `${now}`, seed: i })).join('')}</div>`;
const onoff = (act, on, w = 64, h = 44) => bt(act, w, h, on ? 'On' : 'Off', on ? 'on' : 'pick', { set: on });
const field = (id, w, h, text, value, attrs = '') =>
  `<div class="fi" data-k="${id}" style="width:${w}px;height:${h}px">${slab(w, h, W, { s: 2 })}<input id="${id}" placeholder="${text}" aria-label="${text}" value="${esc(value || '')}" autocomplete="off" spellcheck="false" ${attrs}></div>`;
/* code and link are one ticket, one button. It looks the same and lies in the same place for the invited, the guest and the host */
const ticket = (code, w, h, copied) => {
  const l = Math.round(w * 0.56),
    z = Math.min(h * 0.52, (h * 0.52 * (l - 26)) / cut(code, h * 0.52).w);
  return `<button class="b tk" data-a="copy" aria-label="Copy the link to table ${code}" style="width:${w}px;height:${h}px">${slab(w, h, K, { s: 1 })}${slab(l, h, W, { s: 1 })}<span><i style="width:${l}px">${word(code, z, K)}</i><i class="cl">${copied ? 'Copied' : 'Copy link'}</i></span></button>`;
};
/* a name as large as its place allows */
const nm = (t, w, size, attrs = '') =>
  `<b class="nm" ${attrs} style="max-width:${Math.floor(w)}px;font-size:${Math.max(13, Math.min(size, (size * w) / textWidth(t, size))).toFixed(1)}px">${esc(t)}</b>`;
const six = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Offline somebody has no colour, the same as on the table. */
const colored = (p) => (p.off ? mix(TAB, W, 0.3) : SEAT[p.color]);
const head = (p, h, o = {}) => headSvg({ color: SEAT[p.color] ?? W, bot: p.bot, off: p.off }, h, { sink: 100, ...o });

/* ---------------------------------------------------------------- places, the same for the invited, the guest and the host */
/* tight: a phone whose browser takes a lot of the height */
function lay(x) {
  const { W: w, H: h } = x;
  if (x.port) {
    const tight = h < 800,
      m = 12,
      [hh, ac, ch, ms, ru, wa, g, fh] = tight ? [104, 56, 46, 22, 46, 24, 7, 60] : [148, 60, 48, 44, 50, 24, 10, 68],
      lw = Math.round(hh / 1.41),
      ay = h - m - ac,
      cy = ay - g - 3 - ch,
      my = cy - 2 - ms,
      ry = my - g - ru,
      wy = ry - g - wa,
      top = m + hh + g + 2;
    return {
      tight,
      logo: [m, m, lw, hh],
      side: [m + lw + 14, m, w - 2 * m - lw - 14, hh],
      ticket: tight ? 60 : 68,
      X: m,
      cw: w - 2 * m,
      top,
      sh: wy - g - top,
      cols: 2,
      gap: tight ? 8 : 10,
      ac: [ay, ac],
      ch: [cy, ch],
      ms: [my, ms],
      ru: [m, ry, w - 2 * m, ru],
      wa: [wy, wa],
      set: 50,
      fh,
    };
  }
  if (x.land)
    return {
      logo: [46, 8, 176, 250],
      side: [12, 268, 238, 52],
      X: 264,
      cw: 570,
      top: 10,
      sh: 234,
      cols: 3,
      gap: 8,
      ac: [326, 54],
      ch: [276, 44],
      ms: [276, 44],
      ru: [12, 330, 238, 48],
      wa: [249, 22],
      set: 48,
      fh: 54,
    };
  return {
    logo: [80, 40, 352, 494],
    side: [44, 548, 424, 72],
    X: 540,
    cw: 696,
    top: 40,
    sh: 408,
    cols: 3,
    gap: 12,
    ac: [616, 64],
    ch: [552, 52],
    ms: [498, 50],
    ru: [44, 632, 424, 48],
    wa: [460, 28],
    set: 52,
    fh: 64,
  };
}
/* n seats always fill the same ground: four of them look like a table for four */
const ROWS = {
  2: { 2: [1, 1], 3: [2, 1], 4: [2, 2], 5: [2, 2, 1], 6: [2, 2, 2] },
  3: { 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] },
};
/* an opened seat needs some height: its row takes it from the others, so nobody disappears */
function cells(n, L, open = -1, need = 0) {
  const rows = ROWS[L.cols][n],
    all = L.sh - L.gap * (rows.length - 1),
    even = all / rows.length,
    grow = open >= 0 && need > even;
  let k = 0,
    y = L.top;
  const openRow = rows.findIndex((c) => (k += c) > open);
  return rows.flatMap((c, j) => {
    const w = (L.cw - L.gap * (c - 1)) / c,
      h = !grow ? even : j === openRow ? need : (all - need) / (rows.length - 1),
      y0 = y;
    y += h + L.gap;
    return Array.from({ length: c }, (_, i) => ({ x: Math.round(L.X + i * (w + L.gap)), y: Math.round(y0), w: Math.floor(w), h: Math.floor(h) }));
  });
}

/* ---------------------------------------------------------------- invite and lobby */
/* s: { code, copied, joined, host (I am), spec (I watch), open, seated, watching, menu, who, running, name, rules, settings, chat }
   a person: { id, name, color, bot, me, host, off } */
function room(x) {
  const { s, desk, land, port } = x,
    L = lay(x),
    { tight } = L,
    host = s.joined && s.host,
    free = s.open - s.seated.length,
    can = free > 0 && !s.running,
    alone = s.joined && s.seated.length + s.watching.length < 2,
    boss = [...s.seated, ...s.watching].find((p) => p.host);
  /* the words for somebody who watches need a line of 46 px, the seats give it */
  const lineY = L.wa[0] + L.wa[1] + (land ? 1 : 5) - 46,
    who = host && s.watching.find((p) => p.id === s.who && !p.me);
  if (who) L.sh = lineY - 6 - L.top;
  const list = [
    ...s.seated,
    ...Array.from({ length: Math.max(0, free) }, (_, i) => ({ free: true, mine: !s.joined && can && !i, first: !i, last: i === free - 1 })),
    ...Array.from({ length: host ? 6 - s.open : 0 }, () => ({ shut: true })),
  ];
  const size = desk ? 30 : 24,
    pad = desk ? 16 : 12,
    bh = desk ? 52 : 46,
    menu = host && s.menu != null ? list.findIndex((p) => p.id === s.menu && !p.me && !p.bot) : -1,
    calm = menu >= 0, // one seat is open: the others keep quiet
    C = cells(list.length, L, menu, 44 + 2 * bh + 6 + pad);
  const cw = (t) => Math.round(t.length * (desk ? 8.4 : 7.2) + (desk ? 22 : 19)),
    co = (act, t, label) => corner(act, t, cw(t), desk ? 34 : land || tight ? 28 : 30, label);
  const seat = (p, i) => {
    const c = C[i],
      { w, h } = c,
      iw = w - 2 * pad,
      key = p.id != null ? 'p' + p.id : (p.shut ? 'shut' : 'free') + i,
      box = (html, cls) => at(key, c.x, c.y, w, h, html, 'st ' + cls, 'div', `data-n="${i}"${p.id == null ? '' : ` data-p="${p.id}"`}`),
      label = (t) => `<b class="nm" style="font-size:${size}px">${t}</b>`,
      row = (html) => `<div class="two" style="left:${pad}px;bottom:${pad}px;width:${iw}px">${html}</div>`;
    if (p.shut) return box(slab(w, h, 'none', { s: i, line: RIM, lw: 1.5 }) + label('Closed') + (calm ? '' : co('open', 'Open seat')), 'shut');
    if (p.mine) {
      const me = s.name.trim();
      return box(slab(w, h, FLO, { s: i, line: Y, lw: 4 }) + nm(me || 'You', iw, size), 'mine');
    }
    /* no gaps: whoever comes gets the first free seat, closing takes the last one. Each word stands once */
    if (p.free) {
      let html = '';
      if (host && !calm) {
        const half = Math.floor((iw - 6) / 2);
        if (p.last && s.open > 2) html += co('close', 'Close', 'Close seat');
        if (p.first) html += row(s.spec ? bt('sit', half, bh, 'Sit here') + bt('bot', iw - half - 6, bh, 'Add bot') : bt('bot', iw, bh, 'Add bot'));
      }
      return box(slab(w, h, FLO, { s: i }) + label('Free') + html, 'free');
    }
    /* the host opened this seat: the words lie in it, the one that hurts is only an outline */
    if (i === menu) {
      const a = Math.ceil(iw * 0.54) - 3;
      return box(
        slab(w, h, colored(p), { s: i }) +
          nm(p.name, iw - cw('Close') - 8, size) +
          co('menu', 'Close') +
          row(
            bt('bench', iw, bh, 'Move to watching', 'dark') + bt('boss', a, bh, 'Make host', 'dark') + bt('kick', iw - a - 6, bh, 'Remove', 'hurt'),
          ),
        'taken',
      );
    }
    const hh = Math.round(Math.min(h * 0.66, desk ? 150 : 128)),
      hw = hh * 1.08,
      tags = (p.me ? chip('You', W) : '') + (p.host ? chip('Host', K, W) : '') + (p.off ? chip('Offline', K, W) : ''),
      act = !host || calm ? '' : p.me ? 'Stand up' : p.bot ? 'Remove' : 'More';
    return box(
      slab(w, h, colored(p), { s: i }) +
        nm(p.name, iw - (act ? cw(act) + 8 : 0), size) +
        (tags ? `<div class="tags" style="max-width:${Math.floor(w - hw - pad - 10)}px">${tags}</div>` : '') +
        head(p, hh) +
        (!act ? '' : p.me ? co('stand', act) : p.bot ? co('kick:' + p.id, act, 'Remove ' + p.name) : co('menu:' + p.id, act, 'More for ' + p.name)),
      'taken',
    );
  };
  const [sx, sy, sw, shh] = L.side,
    th = port ? L.ticket : shh;
  return (
    at('logo', ...L.logo, poster(L.logo[2], L.logo[3], 564, logo())) +
    at('tk', sx, port ? sy + (shh - th) / 2 : sy, sw, th, ticket(s.code, sw, th, s.copied)) +
    list.map(seat).join('') +
    watchers(x, L, who, lineY, can, bh) +
    (s.joined ? lobbyFoot(x, L, { host, can, alone, boss }) : inviteFoot(x, L, can))
  );
}
/* who watches: every name on its own strip, as many as fit. The host can press them */
function watchers(x, L, who, lineY, can, bh) {
  const { s, desk } = x,
    host = s.joined && s.host;
  if (who) {
    const acts = [can && ['seat', 'Sit down', desk ? 110 : 80], ['heir1', 'Make host', desk ? 124 : 92], ['out', 'Remove', desk ? 104 : 76]].filter(
      Boolean,
    );
    return at('wa', L.X, lineY, L.cw, 46, `<b class="nm">${esc(who.name)}</b>${acts.map(([a, t, w]) => bt(a, w, 46, t)).join('')}`, 'wa opn');
  }
  const [y, h] = L.wa,
    me = s.spec ? s.watching.find((p) => p.me) : null,
    others = s.watching.filter((p) => !p.me),
    wide = (p) => Math.ceil(textWidth(p.name, desk ? 18 : 16)) + 20;
  if (!me && !others.length) return '';
  let room4 = L.cw - 72 - (me ? 44 : 0),
    fit = 0;
  while (fit < others.length && room4 - wide(others[fit]) - 6 > (fit < others.length - 1 ? 34 : 0)) room4 -= wide(others[fit++]) + 6;
  const strip = (p) =>
    host
      ? `<button class="wc${p.off ? ' away' : ''}" data-k="w${p.id}" data-w="${p.id}" data-a="who:${p.id}" aria-label="More for ${esc(p.name)}">${slab(wide(p), 30, 'none', { s: p.name.length, line: G, lw: 1.5 })}<span style="width:${wide(p)}px">${esc(p.name)}</span></button>`
      : `<em class="tg${p.off ? ' away' : ''}" data-k="w${p.id}" data-w="${p.id}" style="background:${FLO};color:${W}">${esc(p.name)}</em>`;
  return at(
    'wa',
    L.X,
    y,
    L.cw,
    h,
    `<span>Watching</span>${me ? chip('You', W) : ''}${others.slice(0, fit).map(strip).join('')}${fit < others.length ? `<span>+${others.length - fit}</span>` : ''}`,
    'wa',
  );
}
function inviteFoot(x, L, can) {
  const { s, desk, port } = x,
    [ay, ah] = L.ac,
    qw = desk ? 138 : 124,
    mw = desk ? 176 : 150,
    why = s.notice ? esc(s.notice) : can ? '' : s.running ? "They're mid-round. You can sit down after it." : `All ${six[s.open]} seats are taken.`,
    fw = port ? L.cw : L.cw - mw - 10 - (can ? qw + 10 : 0),
    fy = port ? ay - 10 - L.fh : ay + ah - L.fh,
    main = (w) => bt(can ? 'sit' : 'watch', w, ah, can ? 'Sit down' : 'Watch', 'main', { cls: 'go' }),
    quiet = can ? bt('watch', qw, ah, 'Watch instead') : '',
    name = field('name', fw, L.fh, 'Your name', s.name, 'maxlength="16"');
  return (
    (why ? at('why', L.X, fy - (desk ? 38 : 28), L.cw, desk ? 28 : 22, why, 'why') : '') +
    (port
      ? at('nf', L.X, fy, L.cw, L.fh, name) + at('ro', L.X, ay, L.cw, ah, quiet + main(can ? L.cw - qw - 10 : L.cw), 'ro')
      : at('nf', L.X, fy, L.cw, L.fh, name + quiet + main(mw), 'ro'))
  );
}
function lobbyFoot(x, L, { host, can, alone, boss }) {
  const { s, desk, land } = x,
    [ay, ah] = L.ac,
    [cy, ch] = L.ch,
    [my, mh] = L.ms,
    [rx, ry, rw, rh] = L.ru,
    lines = s.chat.slice(L.tight || land ? -1 : -2),
    half = land ? 250 : L.cw,
    tw = land && lines.length ? half : L.cw,
    preset = presetOf(s.rules),
    rules = `<b>${preset ? PRESET_NAMES.find(([k]) => k === preset)[1] : 'Own mix'}, ${LEVELS[s.rules.difficulty][0]}</b><i>${host ? 'Change rules' : 'Rules'}</i>`;
  let html = at(
    'sd',
    rx,
    ry,
    rw,
    rh,
    bt('rules', rw - L.set - 8, rh, rules, 'quiet', { cls: 'ru', seed: 0 }) +
      bt('settings', L.set, rh, ico('settings'), 'quiet', { label: 'Settings' }),
    'sd',
  );
  if (!alone || lines.length) {
    const say = lines
      .map((c) =>
        c.sys
          ? `<span class="sys">${esc(c.text)}</span>`
          : `<span><b style="color:${c.color ? tint(c.color) : G}">${c.mine ? 'You' : esc(c.name)}</b> ${esc(c.text)}</span>`,
      )
      .join('');
    if (say) html += at('say', L.X, my, land ? L.cw - half - 10 : L.cw, mh, say, 'say', 'button', 'data-a="chat" aria-label="Open chat"');
    html += at(
      'talk',
      L.X + L.cw - tw,
      cy,
      tw,
      ch,
      `${slab(tw, ch, FLO, { s: 2 })}<input id="line" class="talk" placeholder="Say something" aria-label="Say something" maxlength="200" autocomplete="off" enterkeyhint="send">`,
    );
  }
  const lw = desk ? 110 : 76,
    bw = L.cw - lw - 10,
    leave = bt('leave', lw, ah, 'Leave'),
    full = `<p>All ${six[s.open]} seats are taken.</p>`;
  return (
    html +
    at(
      'ro',
      L.X,
      ay,
      L.cw,
      ah,
      host
        ? leave + (s.seated.length < 2 ? bt('', bw, ah, 'Start<small>You need two</small>', 'dis') : bt('start', bw, ah, 'Start', 'main'))
        : s.spec
          ? leave + (can ? bt('sit', bw, ah, 'Sit down', 'main') : full)
          : `<p>${esc(boss?.name ?? 'The host')} starts the round.</p>${bt('stand', desk ? 130 : 88, ah, 'Stand up')}${leave}`,
      'ro',
    )
  );
}

/* ---------------------------------------------------------------- opened without an invite */
function start(x) {
  const { s, W: w, H: h, port, desk } = x,
    m = 12,
    [fh, bh, ch, g] = port ? [68, 68, 56, 10] : desk ? [76, 76, 64, 14] : [58, 58, 50, 8],
    X = port ? m : desk ? 660 : 300,
    cw = port ? w - 2 * m : desk ? 500 : 520,
    gap = port ? 28 : desk ? 40 : 22,
    all = fh + g + bh + gap + ch,
    y = port ? h - m - all : (h - all) / 2,
    jw = desk ? 150 : 110,
    top = y - 40,
    lh = Math.round(port ? Math.min(top - m - 6, (w - 2 * m) * 1.41) : desk ? 640 : 360),
    lw = Math.round(lh / 1.41);
  return (
    at(
      'logo',
      Math.round(port ? (w - lw) / 2 : desk ? 90 : 22),
      Math.round(port ? m + Math.max(0, (top - m - lh) / 2) : (h - lh) / 2),
      lw,
      lh,
      poster(lw, lh, 564, logo()),
    ) +
    (s.notice ? at('why', X, y - (desk ? 42 : 32), cw, 26, esc(s.notice), 'why') : '') +
    at('nf', X, y, cw, fh, field('name', cw, fh, 'Your name', s.name, 'maxlength="16"')) +
    at('host', X, y + fh + g, cw, bh, bt('create', cw, bh, 'Open a table', 'main')) +
    at(
      'ro',
      X,
      y + all - ch,
      cw,
      ch,
      field('code', cw - jw - 10, ch, 'Table code', s.typed, 'maxlength="4" class="co" autocapitalize="characters"') + bt('join', jw, ch, 'Join'),
      'ro',
    )
  );
}

/* ---------------------------------------------------------------- the ending: who lost, and what the evening looks like for everybody */
/* s: { list: [{ name, color, losses, loser }], deal (I may), dealer (a name, '' = anybody), host, sit ('' | 'can' | 'next'), unread }
   On a desk the chat keeps its column, on phones the three icons stay where they are during the round. */
function ending(x) {
  const { s, port, desk, land } = x,
    lost = s.list.find((p) => p.loser),
    w = port ? 342 : desk ? 410 : 340,
    rh = desk ? 46 : land && s.list.length > 4 ? 29 : 34,
    bh = desk ? 76 : 60,
    foot = [
      s.deal && [desk ? 26 : 14, bh, bt('start', w, bh, word('DEAL', desk ? 44 : 36, K), 'main', { label: 'Deal' })],
      !s.deal && [
        desk ? 26 : 14,
        desk ? 34 : 28,
        `<p class="nx">${s.sit === 'next' ? "You're in the next round." : s.dealer ? nm(s.dealer + ' deals next.', w, desk ? 34 : 24) : 'Waiting for the next round.'}</p>`,
      ],
      s.sit === 'can' && !s.deal && [desk ? 18 : 12, bh, bt('sit', w, bh, 'Sit down', 'main')],
      s.sit === 'next' && [10, 48, bt('stand', w, 48, 'Watch instead')],
      s.host && [10, 48, bt('lobby', w, 48, 'Back to the lobby')],
    ].filter(Boolean),
    size = desk ? 28 : 22;
  const rows = s.list
    .map(
      (p) =>
        `<li class="${p.loser ? 'up' : ''}" style="width:${w}px;height:${rh}px">${p.loser ? slab(w, rh, W, { s: 1 }) : ''}<b${p.loser ? '' : ` style="color:${tint(SEAT[p.color], 0.62)}"`}>${esc(p.name)}</b>${p.loser ? chip('+1', P) : ''}${word('' + p.losses, desk ? 30 : 21, p.loser ? K : W)}</li>`,
    )
    .join('');
  const h2 = desk ? 28 : 21,
    all = h2 + s.list.length * rh + foot.reduce((sum, [gap, h]) => sum + gap + h, 0),
    ph = Math.round(port ? Math.min(460, x.H - all - 30 - 40) : x.H - (desk ? 100 : 36)),
    pw = Math.round((ph * 400) / 546),
    wide = desk ? DESK_W : x.W,
    side = desk ? 38 : 70,
    X = port ? 24 : desk ? wide - w - 46 : 430,
    y = Math.round(port ? x.H - 30 - all : (x.H - all) / 2);
  let html = '',
    yy = y + h2 + s.list.length * rh;
  foot.forEach(([gap, h, b], i) => {
    yy += gap;
    html += at('f' + i, X, yy, w, h, b);
    yy += h;
  });
  return (
    at(
      'lo',
      port ? Math.round((x.W - pw) / 2) : side,
      port ? Math.round((y - ph) / 2) : desk ? 50 : 18,
      pw,
      ph,
      poster(pw, ph, 546, loser({ color: lost ? SEAT[lost.color] : W, bot: lost?.bot }, lost?.name ?? 'Nobody')),
      'lo',
    ) +
    at('ls', X, y, w, h2 + s.list.length * rh, `<h2>Losses so far</h2><ol style="--fs:${size}px">${rows}</ol>`, 'ls') +
    html +
    (desk
      ? ''
      : at(
          'top',
          ...(port ? [0, 0, x.W, 50] : [0, 0, 52, 144]),
          `<div class="tp">${icb('help', 'Help')}${icb('settings', 'Settings')}${icb('chat', s.unread ? `Chat, ${s.unread} new` : 'Chat', s.unread ? `<em>${Math.min(99, s.unread)}</em>` : '')}</div>`,
        ))
  );
}

/* ---------------------------------------------------------------- the rules: for the host with switches, for everybody else to read */
/* s: { edit, rules, decks, auto, least, speed } */
function rules(x) {
  const { s, desk, port, land } = x,
    r = s.rules,
    ed = s.edit,
    cw = desk ? 68 : 46;
  const art = (q, off) => {
    const step = q.cards.length > 2 ? 9 : cw * 0.56,
      w = cw + step * (q.cards.length - 1);
    return `<i class="ca" style="width:${w}px;height:${cw * 1.4}px">${q.cards.map((c, j) => `<i style="left:${j * step}px">${face([c, 'SHCD'[j]], { w: cw, h: cw * 1.4, role: 'chip', level: off ? 'expert' : 'assisted' })}</i>`).join('')}</i>`;
  };
  const one = (q, sw) => {
    const off = sw && !r[q.k],
      tag = sw ? 'button' : 'div';
    return `<${tag} class="rr${sw ? ' sw' : ''}${off ? ' nay' : ''}"${sw ? ` data-k="rule:${q.k}" data-a="rule:${q.k}" aria-pressed="${!off}"` : ''}>${art(q, off)}<span><b>${q.name}</b>${off ? '<em>Off</em>' : ''}<small>${q.text}</small></span></${tag}>`;
  };
  /* the host's choices, one line each: what, then the possible answers */
  const inn = port ? x.W - 24 : desk ? 352 : 500,
    lab = 54,
    b3 = Math.min(104, Math.floor((inn - lab - 20) / 3)),
    b4 = Math.min(56, Math.floor((inn - lab - 86 - 32) / 4)),
    line = (t, c) => `<div class="ln op"><b style="width:${lab}px">${t}</b>${c}</div>`,
    level = LEVELS[r.difficulty],
    decks = [[0, `Auto (${s.auto})`], ...[1, 2, 3, 4].map((n) => [n, n])];
  const opts = ed
    ? line(
        'Level',
        pick(
          'level',
          Object.entries(LEVELS).map(([v, [t]]) => [v, t]),
          r.difficulty,
          [b3],
          46,
        ),
      ) +
      `<p class="un" style="margin-left:${lab + 8}px">${level[1]}</p>` +
      (r.difficulty === 'expert'
        ? `<div class="ln"><span><b>Fake shot</b><small>A wrong card also costs a shot. The table wobbles.</small></span>${onoff('shot', r.shot)}</div>`
        : '') +
      line(
        'Decks',
        pick('decks', decks, s.decks && Math.max(s.decks, s.least), [86, b4], 46, (n) => n && n < s.least),
      ) +
      line(
        'Bots',
        pick(
          'speed',
          [
            [1, 'Normal'],
            [2, 'Fast'],
          ],
          s.speed,
          [b3],
          46,
        ),
      )
    : `<h2>Level</h2><p><b>${level[0]}.</b> ${level[1]}${r.shot ? ' And a fake shot.' : ''}</p>`;
  const list = ed ? HOUSE : HOUSE.filter((q) => r[q.k]),
    not = HOUSE.filter((q) => !r[q.k]).map((q) => q.name),
    preset = presetOf(r);
  const house =
    `<div class="hr"><h2>House rules</h2>${ed ? pick('preset', PRESET_NAMES, preset, [desk ? 92 : 84], 46) : ''}</div>` +
    (ed ? `<p class="mix">${preset ? 'Tap a rule to switch it.' : '<b>Your own mix.</b> Tap a rule to switch it.'}</p>` : '') +
    `<div class="rg">${list.map((q) => one(q, ed)).join('')}</div>` +
    (!ed && not.length ? `<p class="not">Off tonight: ${not.join(', ')}.</p>` : '');
  const lead = `<div class="ld"><h1>Get rid of all your cards.</h1><p>Whoever still holds some at the end is the shithead. Hand first, then your open cards, then the face-down ones, blind.</p></div>`,
    fixed = `<h2>Basic rules</h2><div class="rg">${ALWAYS.map((q) => one(q)).join('')}</div>`,
    go = (w) => bt('back', w, desk ? 64 : land ? 54 : 60, ed ? 'Done' : 'Close', 'main');
  if (desk)
    return `<div class="ru2"><div class="le">${lead}${opts}<div class="dn">${go(352)}</div></div><div class="ri">${fixed}${house}</div></div>`;
  /* the host came to switch something, everybody else to learn the game */
  const body = ed ? opts + house + fixed : opts + fixed + house;
  return land
    ? `<div class="le">${lead}<div class="dn">${go(250)}</div></div><div class="sc" tabindex="0">${body}</div>`
    : `<div class="sc" tabindex="0">${lead}${body}</div><div class="bar">${go(x.W - 24)}</div>`;
}

/* ---------------------------------------------------------------- windows: the screen behind stays visible. On phones they lie at the thumb. Tapping beside them means no */
const windowed = (title, body, foot, low, w) =>
  `<button class="scrim" data-a="back" aria-label="Close" tabindex="-1"></button><div class="dlg" role="dialog" aria-modal="true" aria-label="${title}" style="--dw:${w}px"><h1>${title}</h1>${body}<div class="ro">${foot}</div>${low ? `<div class="low">${low}</div>` : ''}</div>`;
const wide = (x, w) => (x.port ? x.W - 24 : w);

/* s: { sound, volume, calm, assist: { take, one, stack }, expert } */
const ASSIST = [
  ['take', 'Eat the pile when nothing fits'],
  ['one', 'Throw the only card that fits'],
  ['stack', 'Throw equal cards together'],
];
function settings(x) {
  const { s, land } = x,
    w = wide(x, land ? 770 : 500),
    half = land ? 365 : w,
    c3 = Math.floor((half - 78 - 12) / 3),
    bh = land ? 50 : 60,
    line = (t, c) => `<div class="ln"><b>${t}</b>${c}</div>`;
  return windowed(
    'Settings',
    `<div class="hv"><div>${line(
      'Sound',
      pick(
        'sound',
        [
          ['arcade', 'Arcade'],
          ['lethal', 'Lethal'],
          ['off', 'Off'],
        ],
        s.sound,
        [c3],
        46,
      ),
    )}` +
      line(
        'Volume',
        `<input type="range" id="volume" min="0" max="100" value="${s.volume}" aria-label="Volume" style="width:${3 * c3 + 12}px;--v:${s.volume}%"${s.sound === 'off' ? ' disabled' : ''}>`,
      ) +
      line(
        'Effects',
        pick(
          'calm',
          [
            [0, 'Full'],
            [1, 'Calm'],
          ],
          +s.calm,
          [Math.floor((3 * c3 + 6) / 2)],
          46,
        ),
      ) +
      `</div><div><div class="hr"><h2>Play for me</h2><i>Not in Expert</i></div>` +
      (s.expert ? '' : ASSIST.map(([k, t]) => `<div class="ln"><span>${t}</span>${onoff('assist:' + k, s.assist[k])}</div>`).join('')) +
      `</div></div>`,
    bt('leave', 124, bh, 'Leave table') + bt('back', w - 134, bh, 'Done', 'main'),
    '',
    w,
  );
}
/* s: { host, text, heirs: [person], pick } */
function leave(x) {
  const { s, desk, land, port } = x,
    n = s.heirs.length,
    bh = land ? 52 : 60,
    w = wide(x, n > 1 ? Math.min(desk ? 1100 : 760, (desk ? 230 : 160) * Math.max(n, desk ? 2 : 3)) : 400),
    stay = Math.floor(w * 0.34),
    foot = bt('back', stay, bh, 'Stay') + bt('go', w - stay - 10, bh, 'Leave', 'main');
  if (!n) return windowed('Leave now?', `<p>${s.text}</p>`, foot, '', w);
  const c = port ? 2 : Math.max(2, n),
    tw = Math.floor((w - 10 * (c - 1)) / c),
    th = desk ? 156 : land ? 120 : 118,
    hh = Math.round(Math.min(th * (port ? 0.57 : 0.66), tw * 0.5)),
    pad = desk ? 16 : 12;
  return windowed(
    'Who takes over?',
    `<div class="hg">${s.heirs
      .map((p, i) => {
        const on = p.id === s.pick;
        return `<button class="st ${on ? 'taken' : 'free'}" data-k="heir:${p.id}" data-a="heir:${p.id}" aria-pressed="${on}" style="width:${tw}px;height:${th}px;padding:${desk ? 14 : 10}px ${pad}px">${slab(tw, th, on ? (p.watches ? G : SEAT[p.color]) : FLO, on ? { s: i } : { s: i, line: G, lw: 1.5 })}${nm(p.name, tw - 2 * pad, desk ? 30 : 24)}${on ? `<div class="tags">${chip('New host', K, W)}</div>` : p.watches ? '<small>watching</small>' : ''}${p.watches ? `<span class="gy">${head(p, hh)}</span>` : head(p, hh)}</button>`;
      })
      .join('')}</div>`,
    foot,
    bt('all', w, 48, 'Close the table for everyone'),
    w,
  );
}

/* the band over everything while there is no connection, the same as on the table */
const offline = (x) => {
  const h = x.port ? 58 : x.land ? 50 : 64,
    y = x.port ? Math.round(x.H * 0.455) : x.land ? 204 : 426;
  return `<div class="cut" data-k="cut"><div class="off"></div><div class="ov of" style="left:-4px;top:${y}px;width:${x.W + 8}px;height:${h}px">${slab(x.W + 8, h, INK, { s: 1 })}<b>Connection lost. Trying again...</b></div></div>`;
};
const PAGES = { start, room, ending, rules, settings, leave, wait: () => '' };
/** name: one of PAGES, s: its state. The windows have no ground of their own. */
export function page(name, s, { vp, height }) {
  const x = { s, vp, [vp]: true, W: STAGE[vp][0], H: vp === 'port' ? height : STAGE[vp][1] };
  return PAGES[name](x) + (s.offline ? offline(x) : '');
}
export const isWindow = (name) => name === 'settings' || name === 'leave';
