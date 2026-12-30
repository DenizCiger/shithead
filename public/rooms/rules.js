/* What the rules are called and what they do, in one place: for the rules page and for the line in the lobby. src/engine.ts plays them. */

/** Always on. cards: what is shown next to it. */
export const ALWAYS = [
  { cards: [2], name: '2 resets', text: 'Always works. Then anything goes.' },
  { cards: [7], name: '7 goes low', text: 'The next player needs 7 or lower.' },
  { cards: [11], name: 'J wants a J', text: 'The next player needs a J.' },
];
/** The host can switch these. k: the name in the settings, needs: only works together with that one. */
export const HOUSE = [
  { k: 'r10', cards: [10], name: '10 burns', text: 'Always works. The pile is gone and you go again.' },
  { k: 'four', cards: [9, 9, 9, 9], name: 'Four burn', text: 'Four of the same in a row burn the pile.' },
  { k: 'r3', cards: [3], name: '3 is glass', text: 'Always works. The card below still counts.' },
  { k: 'r4', cards: [4], name: '4 turns around', text: 'Play goes the other way.' },
  { k: 'r8', cards: [8], name: '8 skips', text: 'The next player sits out.' },
  { k: 'combo', cards: [6, 7], name: '67', text: '6 and 7 go together. Three pairs burn the pile.' },
  { k: 'jokers', cards: [15], name: 'Joker', text: 'Give the whole pile to anyone, even someone who is out.' },
  { k: 'parry', cards: [15], name: 'Parry', needs: 'jokers', text: 'Got a Joker too? Send the pile back.' },
  { k: 'randomJoker', cards: [15], name: 'Random Joker', needs: 'jokers', text: 'The Joker picks who gets it.' },
];
export const LEVELS = {
  assisted: ['Assisted', 'Shows what you can throw.'],
  normal: ['Normal', 'No help. Wrong cards are blocked.'],
  expert: ['Expert', 'A wrong card costs you the pile.'],
};
const PRESETS = {
  ahif: ['AHIF', ['r10', 'four', 'r3', 'r4', 'r8', 'combo', 'jokers', 'parry']],
  classic: ['Classic', ['r10', 'four', 'jokers']],
};
export const PRESET_NAMES = Object.entries(PRESETS).map(([k, [name]]) => [k, name]);
/** Which preset these rules are, or '' for an own mix. */
export const presetOf = (rules) => Object.keys(PRESETS).find((p) => HOUSE.every(({ k }) => !!rules[k] === PRESETS[p][1].includes(k))) || '';
/** What changes when one rule is switched: rules that need each other go together. */
export function switched(rules, k) {
  const on = !rules[k],
    patch = { [k]: on },
    { needs } = HOUSE.find((r) => r.k === k);
  if (on && needs) patch[needs] = true;
  if (!on) for (const r of HOUSE) if (r.needs === k) patch[r.k] = false;
  return patch;
}
