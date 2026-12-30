/* Turns the picture that is there into the next one and touches only what is different. So a field keeps what somebody is typing, the page where it is scrolled to,
   and what is moving moves on: motion.js marks its own things as .tmp, they stay until it takes them away. */

const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.dataset?.k ?? '') === (b.dataset?.k ?? '');

function attributes(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
}
function node(a, b) {
  if (a.nodeType !== 1) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  /* pictures are cheaper as a whole */
  if (a.nodeName === 'svg') {
    if (!a.querySelector('.tmp') && a.outerHTML !== b.outerHTML) a.replaceWith(b.cloneNode(true));
    return;
  }
  attributes(a, b);
  children(a, b);
}
function children(a, b) {
  const old = [...a.childNodes].filter((n) => !n.classList?.contains('tmp')),
    pairs = [...b.childNodes].map((n) => {
      const i = old.findIndex((o) => same(o, n));
      return [i < 0 ? null : old.splice(i, 1)[0], n];
    });
  old.forEach((o) => o.remove());
  let here = a.firstChild;
  for (const [o, n] of pairs) {
    if (!o) a.insertBefore(n.cloneNode(true), here);
    else {
      if (o === here) here = here.nextSibling;
      else a.insertBefore(o, here);
      node(o, n);
    }
  }
}
/** Give el the content html. */
export function morph(el, html) {
  const next = document.createElement('template');
  next.innerHTML = html;
  children(el, next.content);
}
