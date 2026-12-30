/* What only concerns this player: effects, sound and what the server does for them. Kept in this browser. */
export const S = {
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound: 'lethal', // arcade, lethal or off
  volume: 0.7,
  assist: { take: false, one: false, stack: false }, // eat, throw the only card that fits, throw equal cards together
};
const told = [];
/** fn(): one of them has changed. */
export const onPrefs = (fn) => told.push(fn);
export function save(patch = {}) {
  Object.assign(S, patch);
  try {
    localStorage.setItem('shitheadPrefs', JSON.stringify(S));
  } catch {}
  engine?.setVolume(S.volume);
  engine?.setIntensity(S.calm ? 1 : 2);
  told.forEach((fn) => fn());
}
try {
  const old = JSON.parse(localStorage.getItem('shitheadSettings') || 'null'), // the names the first client used
    now = JSON.parse(localStorage.getItem('shitheadPrefs') || 'null') || (old && { calm: old.fx < 2, sound: old.sfx, volume: old.vol });
  for (const k of ['calm', 'volume']) if (typeof now?.[k] === typeof S[k]) S[k] = now[k];
  if (['arcade', 'lethal', 'off'].includes(now?.sound)) S.sound = now.sound;
  for (const k in S.assist) S.assist[k] = now?.assist?.[k] === true;
} catch {}

/* ---------------------------------------------------------------- sound: sfx.js makes it, browsers only allow it after a tap or a key */
let ctx = null,
  engine = null,
  pack = null;
const packs = {};
export function applySound(preview) {
  pack = engine && S.sound !== 'off' ? (packs[S.sound] ||= window.SlamSfx.buildPack(engine, S.sound)) : null;
  if (!pack) return;
  pack.reset();
  if (preview) (snd('hit', 2), setTimeout(() => snd('raise', 1), 250));
}
function wake() {
  if (!ctx)
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engine = window.SlamSfx.makeEngine(ctx, ctx.destination);
      engine.setVolume(S.volume);
      engine.setIntensity(S.calm ? 1 : 2);
      applySound();
    } catch (e) {
      console.error(e);
    }
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}
/* phones let sound begin only when the finger leaves, and stop it when the page was away */
for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(t, wake, { capture: true, passive: true });
export const snd = (name, ...args) => {
  try {
    pack?.[name](...args);
  } catch (e) {
    console.error(name, e);
  }
};
export const newRound = () => pack?.reset();
