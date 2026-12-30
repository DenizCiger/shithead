/* The chat: one stream of messages and moves. On a desk it is the fixed column right of the table, on a phone it takes the whole screen.
   Around the table it is closed until somebody opens it. It is never drawn anew with the table, so what somebody is typing stays, and it never moves anything else.
   Names and messages are typed by players: entry() escapes them. */
import { G, slab, icb, btn } from './paper.js';
import { entry } from './draw.js';

const KEEP = 120;
const filter = [
  ['', 'Everything', 88],
  ['only', 'Messages', 82],
];

/** say(text): somebody wrote something, act(what): a button in here was pressed, changed(): the lines on the table have to be read again */
export function talk({ el, say, act, changed }) {
  let side = false,
    phone = true,
    strip = false,
    only = false,
    open = false,
    unread = 0,
    voteHtml = '';
  try {
    only = localStorage.getItem('shitheadChat') === 'only';
  } catch {}
  el.innerHTML =
    `<div class="hr"><button class="ur" data-do="close"><b>Your turn</b><span></span></button><b class="nw"></b>` +
    `<div class="sh" role="group" aria-label="Show">${filter.map(([v, t, w], i) => `<button data-show="${v}" style="width:${w}px">${slab(w, 32, 'none', { s: i, line: G, lw: 1.5 })}<span>${t}</span></button>`).join('')}</div>` +
    `<span class="hs">${icb('help', 'Help')}${icb('settings', 'Settings')}</span><span class="cl">${icb('close', 'Close chat')}</span></div>` +
    `<div class="vt"></div><ol tabindex="0" aria-label="Chat"></ol>` +
    `<div class="sy"><input placeholder="Say something" aria-label="Say something" maxlength="200" autocomplete="off" enterkeyhint="send">${btn('send', 76, 52, 'Send', 'none', G)}</div>`;
  const $ = (q) => el.querySelector(q),
    list = $('ol'),
    input = $('input'),
    vote = $('.vt');

  const line = (e) => {
    const li = document.createElement('li');
    li.className = e.move || e.sys ? 'mv' : 'ms';
    li.innerHTML = entry(e);
    return li;
  };
  const down = () => (list.scrollTop = list.scrollHeight);
  const look = () => {
    el.className = `ct ${side ? 'side' : 'full'}${strip ? ' strip' : ''}${open ? ' open' : ''}${only ? ' only' : ''}${el.dataset.my ? ' my' : ''}`;
    el.querySelectorAll('[data-show]').forEach((b) => b.setAttribute('aria-pressed', String((only ? 'only' : '') === b.dataset.show)));
  };
  /* the keyboard of a phone takes its place from below: the chat fills what is left */
  const room = () => {
    if (!phone || !open) return;
    const v = window.visualViewport;
    el.style.top = (v ? v.offsetTop : 0) + 'px';
    el.style.height = (v ? v.height : innerHeight) + 'px';
    down();
  };
  window.visualViewport?.addEventListener('resize', room);
  window.visualViewport?.addEventListener('scroll', room);

  const show = (on) => {
    if (open === on) return;
    open = on;
    unread = 0;
    look();
    if (on) (room(), down());
    else input.blur();
    changed();
  };
  const send = () => {
    const t = input.value.trim();
    input.value = '';
    if (t) say(t);
    if (side) input.blur(); // the keys belong to the table again
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing never throws a card
    if (e.key === 'Enter' && !e.isComposing) (e.preventDefault(), send());
    else if (e.key === 'Escape') side ? input.blur() : show(false);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.show !== undefined) {
      only = b.dataset.show === 'only';
      try {
        localStorage.setItem('shitheadChat', b.dataset.show);
      } catch {}
      look();
      down();
    } else if (b.dataset.do === 'close') show(false);
    else if (b.dataset.do === 'send') (send(), input.focus());
    else act(b.dataset.do);
  });
  look();

  return {
    get unread() {
      return unread;
    },
    get open() {
      return open && !side;
    },
    get typing() {
      return document.activeElement === input;
    },
    history(all) {
      list.replaceChildren(...all.slice(-KEEP).map(line));
      unread = 0;
      down();
    },
    /** New lines. mine: I wrote it, so it is not news. */
    add(all) {
      const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      for (const e of all) {
        const li = line(e);
        list.append(li);
        li.animate([{ opacity: 0 }, { opacity: 1 }], 160);
        if (!open && !side && !e.move && !e.sys && !e.mine) unread++;
      }
      while (list.children.length > KEEP) list.firstChild.remove();
      if (stick) down();
    },
    /** What the table is waiting for, on top of the chat of a phone. */
    now(my, text) {
      el.dataset.my = my ? '1' : '';
      $('.ur span').textContent = my ? text : '';
      $('.nw').textContent = my ? '' : text;
      look();
    },
    vote(html, w) {
      if (html === voteHtml) return;
      voteHtml = html;
      vote.innerHTML = html && slab(w, 128, 'var(--flo)', { s: 1 }) + html;
    },
    /** isSide: always there, as a column. style: where the column lies. Without one it takes the whole screen of a phone.
        free: there is room on its right, too, so it is a strip and not the edge of the window. */
    place(isSide, style, free = false) {
      const was = side;
      side = isSide;
      phone = !style;
      strip = free;
      if (side) open = false;
      Object.assign(el.style, { left: '', top: '', width: '', height: '', transform: '' }, style);
      look();
      room();
      if (was !== side) down();
    },
    show,
    /** T or / on the keyboard. */
    focus() {
      if (!side) show(true);
      input.focus();
    },
    reset() {
      list.replaceChildren();
      input.value = '';
      vote.innerHTML = voteHtml = '';
      open = false;
      unread = 0;
      look();
    },
  };
}
