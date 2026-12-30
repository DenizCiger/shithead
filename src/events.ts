// Derives presentation events (what just happened) from an engine state transition.
// The client only ever receives state snapshots; these events let it animate the transition.
// Everything here is public information (played cards, counts), never hidden hands.
import * as E from './engine.ts';

export type Ev = { t: string; [k: string]: unknown };

const pub = (c: E.Card) => ({ id: c.id, rank: c.rank, suit: c.suit });

function tail(s: E.State, n: E.State, ev: Ev[]) {
  for (const x of n.finished) if (!s.finished.includes(x)) ev.push({ t: 'out', seat: x, place: n.finished.indexOf(x) + 1 });
  if (n.phase === 'finished' && s.phase !== 'finished') ev.push({ t: 'end', shithead: n.shithead });
  else if (n.current !== s.current || ev.length) ev.push({ t: 'turn', seat: n.current });
}

/** Who an 8 passes over, in order. With few players that can hit somebody twice, or whoever threw it. */
function passed(n: E.State, seat: number, count: number): number[] {
  const out: number[] = [];
  for (let i = seat; out.length < count;) {
    i = (i + n.direction + n.players.length) % n.players.length;
    if (E.isActive(n, i)) out.push(i);
  }
  return out;
}

function burnCause(cards: { rank: number }[], rules: E.Rules): 'ten' | 'combo' | 'four' {
  if (cards[0]!.rank === 10) { return 'ten'; }
  const sixSeven = cards.some((c) => c.rank === 6) && cards.some((c) => c.rank === 7);
  return rules.combo && sixSeven && cards.length / 2 >= E.COMBO_BURN_PAIRS ? 'combo' : 'four';
}

function diffPlay(s: E.State, n: E.State, seat: number, ids: number[]): Ev[] {
  const ev: Ev[] = [];
  const p = s.players[seat]!;
  const zone = E.zoneOf(p)!;
  const picked = ids.map((id) => p[zone].find((c) => c.id === id)!).map(pub);
  const cards = picked;
  const penalty = zone !== 'down' && s.pile.length > 0 && n.pile.length === 0 && n.burnedCount === s.burnedCount
    && picked.every((c) => n.players[seat]![zone].some((x) => x.id === c.id));
  if (penalty) { // expert difficulty: the misplay just takes the pile
    const pickup: Ev = { t: 'pickup', seat, count: s.pile.length, penalty: true, cards }; // everybody sees what went wrong
    if (n.rules.shot) { pickup.shot = true; }
    ev.push(pickup);
    tail(s, n, ev);
    return ev;
  }
  const failed = zone === 'down' && n.pile.length === 0 && n.players[seat]!.hand.length > p.hand.length;
  if (failed) {
    ev.push({ t: 'flipfail', seat, card: cards[0], count: s.pile.length + 1 });
  } else {
    ev.push({ t: 'play', seat, cards, zone, blind: zone === 'down', pileBefore: s.pile.length });
    if (cards.some((c) => c.rank === E.JOKER)) ev.push({ t: 'joker', seat, pending: !!n.pendingJoker });
    else if (n.burnedCount > s.burnedCount) ev.push({ t: 'burn', seat, count: n.burnedCount - s.burnedCount, by: burnCause(cards, n.rules) });
    if (n.direction !== s.direction) ev.push({ t: 'reverse', direction: n.direction });
    const eights = cards.filter((c) => c.rank === 8).length;
    if (eights && n.rules.r8 && n.burnedCount === s.burnedCount) ev.push({ t: 'skip', n: eights, seats: passed(n, seat, eights) });
  }
  const drew = s.deck.length - n.deck.length;
  if (drew) ev.push({ t: 'draw', seat, n: drew });
  tail(s, n, ev);
  return ev;
}

/** Events for one accepted action. `s` is the state before, `n` the state after. */
export function deriveEvents(s: E.State, n: E.State, seat: number, msg: { type: string; [k: string]: unknown }): Ev[] {
  const ev: Ev[] = [];
  const pj = s.pendingJoker;
  switch (msg.type) {
    case 'swap': return [{ t: 'swap', seat }];
    case 'ready':
      ev.push({ t: 'ready', seat });
      if (n.phase === 'playing' && s.phase === 'swap') ev.push({ t: 'begin', seat: n.current }, { t: 'turn', seat: n.current });
      return ev;
    case 'play': return diffPlay(s, n, seat, (msg.ids as number[]).map(Number));
    case 'pickup':
      ev.push({ t: 'pickup', seat, count: s.pile.length });
      tail(s, n, ev);
      return ev;
    case 'joker': {
      const target = Number(msg.target);
      if (n.pendingJoker?.parry) return [{ t: 'throw', by: seat, target }];
      ev.push({ t: 'give', by: seat, target, count: s.pile.length, revived: !E.isActive(s, target) });
      tail(s, n, ev);
      return ev;
    }
    case 'parry': {
      const back = pj!.parry!.from;
      ev.push({ t: 'parry', seat, to: back, burned: n.burnedCount - s.burnedCount });
      if (n.pendingJoker?.parry) ev.push({ t: 'throw', by: seat, target: back });
      else ev.push({ t: 'give', by: seat, target: back, count: s.pile.length, revived: !E.isActive(s, back) });
      const d = s.deck.length - n.deck.length;
      if (d) ev.push({ t: 'draw', seat, n: d });
      tail(s, n, ev);
      return ev;
    }
    case 'accept':
      ev.push({ t: 'give', by: pj!.parry!.from, target: seat, count: s.pile.length, revived: !E.isActive(s, seat) });
      tail(s, n, ev);
      return ev;
  }
  return ev;
}

const PLACE = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** The same events as short sentences for the chat, one per thing that happened. `seat` says whose move it was. */
export function tell(n: E.State, ev: Ev[]): { seat: number; text: string }[] {
  const out: { seat: number; text: string }[] = [];
  const name = (i: unknown) => n.players[Number(i)]!.name;
  const label = (cards: unknown) => (cards as { rank: number }[]).map((c) => (c.rank === E.JOKER ? 'a Joker' : E.rankName(c.rank))).join(' ');
  const say = (seat: unknown, text: string) => out.push({ seat: Number(seat), text: `${name(seat)} ${text}` });
  const find = (t: string) => ev.find((e) => e.t === t);
  const gone = find('out');
  const end = (seat: unknown) => (gone && gone.seat === seat ? ` and is out, ${PLACE[Number(gone.place)]}` : '');
  for (const e of ev) {
    if (e.t === 'play') {
      const burn = find('burn'), skip = find('skip'), joker = find('joker');
      const cards = e.cards as { rank: number }[];
      const fours = n.rules.r4 ? cards.filter((c) => c.rank === 4).length : 0;
      let text = `${e.blind ? 'flipped' : 'threw'} ${label(cards)}`;
      if (joker && !joker.pending) text += ' on an empty pile';
      if (burn) text = burn.by === 'ten' && !e.blind ? `burned ${burn.count}` : `${text} and burned ${burn.count}`;
      else if (skip) {
        const over = [...new Set(skip.seats as number[])].filter((i) => i !== n.current);
        if (over.length) text += `, ${list(over.map(name))} ${over.length > 1 ? 'are' : 'is'} skipped`;
      } else if (fours && n.phase === 'playing') text += n.current === e.seat ? ' and goes again' : find('reverse') && E.activeCount(n) > 2 ? ', play turns around' : ', nothing changes';
      say(e.seat, text + end(e.seat));
    } else if (e.t === 'pickup') {
      if (e.penalty) say(e.seat, `threw ${label(e.cards)}, wrong. Ate ${e.count}${e.shot ? ' and drinks' : ''}`);
      else say(e.seat, `ate ${e.count}`);
    } else if (e.t === 'flipfail') say(e.seat, `flipped ${label([e.card])} and ate ${e.count}`);
    else if (e.t === 'throw' && !find('parry')) say(e.by, `threw a Joker at ${name(e.target)}`);
    else if (e.t === 'parry') say(e.seat, `threw the Joker back${end(e.seat)}`);
    else if (e.t === 'give') say(e.target, `ate ${e.count}${e.revived ? ' and is back in the game' : ''}`);
    else if (e.t === 'begin') say(e.seat, 'starts with the lowest card');
    else if (e.t === 'end' && e.shithead !== null) say(e.shithead, 'is the shithead');
  }
  return out;
}
