/* What moves around the table. Like table/motion.js: the page is drawn in its final state first, and what moves only plays on top of it.
   So the next picture may cut any of this short. Calm fades and nothing else. */
import { FLO, loser, poster, slab } from '../table/paper.js';

const OUT = 'cubic-bezier(.2,.8,.3,1)';
const words = (tile) => [...tile.children].filter((c) => !c.matches('.hd,.sl'));

/** root: where the page lies */
export function motion(root) {
  let running = [],
    extra = [];
  const add = (el, frames, delay, duration, easing = 'linear', fill = 'backwards') => {
      if (!el) return;
      const a = el.animate(frames, { delay, duration, easing, fill });
      running.push(a);
      return a;
    },
    since = (el, t, d = 160) => add(el, [{ opacity: 0 }, { opacity: 1 }], t, d),
    until = (el, t) => add(el, [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], 0, t, 'linear', 'both');
  /* a thing that is only there while something moves */
  const lay = (el, z = 1) => {
    el.classList.add('tmp');
    el.style.zIndex = z;
    root.querySelector('.rm').append(el);
    extra.push(el);
    return el;
  };
  function stop() {
    running.forEach((a) => a.cancel());
    extra.forEach((e) => e.remove());
    running = [];
    extra = [];
  }
  const place = (el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
  /* the head comes up from behind the edge of the seat, or goes down there */
  const inside = (hd) => [...hd.children];
  const rise = (hd, t) =>
    hd &&
    inside(hd).forEach((g) =>
      add(g, [{ transform: 'translateY(105px)' }, { transform: 'translateY(-7px)', offset: 0.7 }, { transform: 'none' }], t, 260, 'ease-out'),
    );
  const sink = (hd, t) =>
    hd &&
    inside(hd).forEach((g) =>
      add(
        g,
        [{ transform: 'none' }, { transform: 'translateY(-6px)', offset: 0.3, easing: 'ease-in' }, { transform: 'translateY(170px)' }],
        t,
        260,
        'ease-out',
        'forwards',
      ),
    );

  /** Before the seats are drawn again: who sits where, who watches, what was said. */
  const look = () => ({
    seats: new Map([...root.querySelectorAll('.st[data-p]:not(.tmp)')].map((e) => [e.dataset.p, { at: place(e), copy: e.cloneNode(true) }])),
    strips: new Set([...root.querySelectorAll('[data-w]')].map((e) => e.dataset.w)),
    lines: [...root.querySelectorAll('.say > span')].map((e) => e.textContent),
  });
  /** After it: the ones who came, the ones who went, and the ones who moved up. */
  function seats(was, calm) {
    const now = [...root.querySelectorAll('.st[data-p]')],
      ids = new Set(now.map((e) => e.dataset.p)),
      came = now.filter((e) => !was.seats.has(e.dataset.p)),
      went = [...was.seats].filter(([id]) => !ids.has(id)),
      /* seats of another size are another table: nothing slides then */
      moved = now.filter((e) => {
        const a = was.seats.get(e.dataset.p)?.at,
          b = place(e);
        return a && a[2] === b[2] && a[3] === b[3] && (a[0] !== b[0] || a[1] !== b[1]);
      });
    const news = [...root.querySelectorAll('.say > span')].filter((e) => !was.lines.includes(e.textContent)),
      fresh = [...root.querySelectorAll('[data-w]')].filter((e) => !was.strips.has(e.dataset.w));
    /* a new line in the chat does not cut short what is moving, another change of seats does */
    if (came.length || went.length || moved.length) stop();
    if (calm) {
      came.forEach((e) => [...e.children].filter((c) => !c.matches('.sl')).forEach((c) => since(c, 0, 220)));
      [...news, ...fresh].forEach((e) => since(e, 0, 220));
      return;
    }
    /* while a seat changes hands it is a free one */
    const ground = ([x, y, w, h], n, till) => {
      const e = document.createElement('div');
      e.className = 'at';
      e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      e.innerHTML = slab(w, h, FLO, { s: +n });
      lay(e, -1);
      add(e, [{}, {}], 0, till).onfinish = () => e.remove();
    };
    /* down goes the head, the colour goes after it, then everybody behind moves up one seat */
    const wait = went.length ? 420 : 0;
    went.forEach(([, { copy, at }]) => {
      ground(at, copy.dataset.n, wait + 600);
      lay(copy, 3);
      sink(copy.querySelector('.hd'), 0);
      words(copy).forEach((c) => add(c, [{ opacity: 1 }, { opacity: 0 }], 180, 90, 'linear', 'forwards'));
      add(copy.querySelector('.sl'), [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], 230, 170, 'ease-in', 'forwards');
      add(copy, [{}, {}], 0, wait).onfinish = () => copy.remove();
    });
    moved.forEach((e, i) => {
      const [x0, y0] = was.seats.get(e.dataset.p).at,
        [x1, y1] = place(e);
      add(e, [{ transform: `translate(${x0 - x1}px,${y0 - y1}px)` }, { transform: 'none' }], wait + i * 90, 260, OUT);
      ground(place(e), e.dataset.n, wait + i * 90 + 260);
      add(e, [{ zIndex: 5 - i }, { zIndex: 5 - i }], 0, wait + i * 90 + 300);
    });
    const late = wait + (moved.length ? 260 : 0);
    came.forEach((e) => {
      ground(place(e), e.dataset.n, late + 200);
      add(e.querySelector('.sl'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], late + 20, 170, OUT);
      words(e).forEach((c) =>
        add(
          c,
          [
            { opacity: 0, transform: 'translateX(-10px)' },
            { opacity: 1, transform: 'none' },
          ],
          late + 110,
          150,
          OUT,
        ),
      );
      rise(e.querySelector('.hd'), late + 130);
    });
    /* who stands up is still here: the name goes over to the ones who watch */
    fresh.forEach((e) => {
      const from = was.seats.get(e.dataset.w)?.at;
      if (!from) return since(e, 0);
      add(e.parentElement, [{ zIndex: 6 }, { zIndex: 6 }], 0, 600);
      const wa = e.parentElement,
        dx = from[0] - wa.offsetLeft - e.offsetLeft,
        dy = from[1] - wa.offsetTop - e.offsetTop;
      add(
        e,
        [
          { transform: `translate(${dx}px,${dy}px)`, opacity: 0 },
          { transform: `translate(${dx}px,${dy}px)`, opacity: 1, offset: 0.16 },
          { transform: 'none', opacity: 1 },
        ],
        170,
        420,
        'cubic-bezier(.5,0,.2,1)',
      );
    });
    news.forEach((e) =>
      add(
        e,
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        wait,
        160,
        OUT,
      ),
    );
  }

  /** The ending: the head comes up, the shit comes down, then what it means for the evening. Returns when it lands. who: { color, bot, name } */
  function ending(who, calm) {
    stop();
    const $ = (q) => root.querySelector(q),
      page = $('.rm'),
      lo = $('.lo'),
      list = [$('.ls h2'), ...root.querySelectorAll('.ls li')],
      foot = [...root.querySelectorAll('.at[data-k^=f]')];
    if (calm) {
      since(page, 0, 280);
      [...list, ...foot].forEach((e) => since(e, 450, 280));
      return 0;
    }
    const T = 1000,
      pic = lo.firstElementChild;
    since(page, 0, 200);
    /* until it lands the face knows nothing */
    const calmFace = document.createElement('div');
    calmFace.innerHTML = poster(10, 10, 546, loser(who, who.name, ''));
    const crying = pic.querySelector('.hh'),
      before = calmFace.querySelector('.hh');
    before.classList.add('tmp');
    crying.after(before);
    extra.push(before);
    until(before, T);
    add(crying, [{ opacity: 0 }, { opacity: 0 }], 0, T);
    add(lo, [{ transform: 'translateY(130%)' }, { transform: 'translateY(-3%)', offset: 0.7 }, { transform: 'none' }], 80, 420, 'ease-out');
    const coil = pic.querySelector('.coi');
    add(coil, [{ transform: 'translateY(-760px) rotate(-7deg)' }, { transform: 'none' }], T - 330, 330, 'cubic-bezier(.6,0,1,.7)');
    add(coil, [{ opacity: 0 }, { opacity: 0 }], 0, T - 330);
    const at = { transformOrigin: '50% 100%' };
    add(
      pic,
      [
        { transform: 'none', ...at },
        { transform: 'scale(1.09,.84)', ...at, offset: 0.22 },
        { transform: 'scale(.97,1.05)', ...at, offset: 0.55 },
        { transform: 'none', ...at },
      ],
      T,
      420,
      'ease-out',
      'none',
    );
    const t = T + 420;
    since(list[0], t);
    list.slice(1).forEach((e, i) =>
      add(
        e,
        [
          { opacity: 0, transform: 'translateX(40px)' },
          { opacity: 1, transform: 'none' },
        ],
        t + i * 60,
        200,
        OUT,
      ),
    );
    add(
      $('.ls .tg'),
      [
        { opacity: 0, transform: 'scale(2.2) rotate(-12deg)' },
        { opacity: 1, transform: 'scale(.9)', offset: 0.7 },
        { opacity: 1, transform: 'none' },
      ],
      t + 360,
      200,
      OUT,
    );
    foot.forEach((e, i) => since(e, t + 520 + i * 60, 180));
    return T;
  }

  /** A window opens. */
  function open(port, calm) {
    stop();
    const dlg = root.querySelector('.dlg');
    since(root.querySelector('.scrim'), 0);
    if (calm || !dlg) return;
    if (port) add(dlg, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 0, 210, OUT);
    else
      add(
        dlg,
        [
          { transform: 'translate(-50%,-50%) scale(.94)', opacity: 0 },
          { transform: 'translate(-50%,-50%)', opacity: 1 },
        ],
        0,
        150,
        OUT,
      );
  }
  /** A window closes, then done() takes it away. */
  function close(port, calm, done) {
    stop();
    const dlg = root.querySelector('.dlg');
    add(root.querySelector('.scrim'), [{}, { opacity: 0 }], 0, 130, 'linear', 'forwards');
    if (dlg && !calm)
      add(
        dlg,
        [{}, port ? { transform: 'translateY(100%)' } : { transform: 'translate(-50%,-50%) scale(.94)', opacity: 0 }],
        0,
        130,
        'ease-in',
        'forwards',
      );
    setTimeout(done, calm || !dlg ? 0 : 130);
  }
  return { stop, look, seats, ending, open, close };
}
