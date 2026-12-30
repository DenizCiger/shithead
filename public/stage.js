/* The stage: the largest of the three pictures (upright phone, phone on its side, desk) that fits into the window.
   Everything is drawn in stage pixels and scaled as a whole, the table as well as the pages around it. */
import { STAGE, PORT_H } from './table/place.js';

const app = document.querySelector('#app'),
  layers = app.querySelectorAll('.stage'),
  told = [];
/** vp: which picture, height: an upright phone varies, k: the scale, x and y: where it begins in the window */
export const size = { vp: 'port', height: STAGE.port[1], k: 1, x: 0, y: 0 };
export const onFit = (fn) => told.push(fn);

let was = [0, 0];
const typing = () => document.activeElement?.matches?.('input:not([type=range])');
export function fit() {
  const w = app.clientWidth || innerWidth,
    h = app.clientHeight || innerHeight;
  if (typing() && w === was[0] && h < was[1]) return; // only the keyboard of a phone: it lies over the picture
  was = [w, h];
  const vp = w >= 900 && h >= 560 ? 'desk' : w > h ? 'land' : 'port',
    [W, H0] = STAGE[vp];
  let k = Math.min(w / W, h / H0),
    H = H0;
  if (vp === 'port') {
    H = Math.max(PORT_H[0], Math.min(PORT_H[1], Math.floor(h / (w / W))));
    k = Math.min(w / W, h / H);
  }
  Object.assign(size, { vp, height: H, k, x: (w - W * k) / 2, y: (h - H * k) / 2 });
  for (const el of layers)
    Object.assign(el.style, { width: W + 'px', height: H + 'px', transform: `translate(${size.x}px,${size.y}px) scale(${k})` });
  app.classList.remove('port', 'land', 'desk');
  app.classList.add(vp);
  told.forEach((fn) => fn());
}
addEventListener('resize', fit);
addEventListener('focusout', () => setTimeout(() => typing() || app.clientHeight === was[1] || fit(), 60));
