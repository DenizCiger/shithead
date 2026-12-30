import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.ts';
import { deriveEvents, tell } from '../src/events.ts';
import type { Card, State } from '../src/engine.ts';

let nid = 5000;
const C = (rank: number, suit: Card['suit'] = 'H'): Card => ({ id: nid++, rank, suit });
const J = () => C(E.JOKER, 'X');

function mk(hands: Card[][], pile: Card[]): State {
  const s = E.newGame(hands.map((_, i) => 'P' + i), E.mulberry32(1));
  s.phase = 'playing';
  s.deck = [];
  s.players.forEach((p, i) => { p.hand = hands[i]!; p.up = [C(14)]; p.down = [C(13)]; p.ready = true; });
  s.pile = pile;
  s.current = 0;
  return s;
}
const ok = (r: E.Result): State => { assert.ok(r.ok, r.ok ? '' : r.error); return (r as { state: State }).state; };
const types = (evs: { t: string }[]) => evs.map((e) => e.t);

test('events: joker thrown at a joker holder, parried, then taken', () => {
  const s0 = mk([[J(), C(5)], [J(), J(), C(6)], [C(7)]], [C(9)]);
  const play = { type: 'play', ids: [s0.players[0]!.hand[0]!.id] };
  const s1 = ok(E.play(s0, 0, play.ids));
  assert.deepEqual(types(deriveEvents(s0, s1, 0, play)), ['play', 'joker', 'turn']);

  const target = { type: 'joker', target: 1 };
  const s2 = ok(E.jokerTarget(s1, 0, 1));
  assert.deepEqual(deriveEvents(s1, s2, 0, target), [{ t: 'throw', by: 0, target: 1 }]);

  const s3 = ok(E.parry(s2, 1)); // seat 0 has no joker left: the pile lands on them
  const evs = deriveEvents(s2, s3, 1, { type: 'parry' });
  assert.deepEqual(types(evs).slice(0, 2), ['parry', 'give']);
  assert.deepEqual(evs[0], { t: 'parry', seat: 1, to: 0, burned: 1 });
  assert.deepEqual(evs[1], { t: 'give', by: 1, target: 0, count: 1, revived: false });
});


test('events: an expert misplay carries the shot flag', () => {
  const s0 = mk([[C(5), C(9)], [C(4)]], [C(12)]);
  s0.rules = E.normalizeRules({ difficulty: 'expert', shot: true });
  const play = { type: 'play', ids: [s0.players[0]!.hand[0]!.id] };
  const evs = deriveEvents(s0, ok(E.play(s0, 0, play.ids)), 0, play);
  const cards = [{ id: play.ids[0], rank: 5, suit: s0.players[0]!.hand[0]!.suit }]; // the table sees what was tried
  assert.deepEqual(evs[0], { t: 'pickup', seat: 0, count: 1, penalty: true, cards, shot: true });
  s0.rules = E.normalizeRules({ difficulty: 'expert', shot: false });
  const off = deriveEvents(s0, ok(E.play(s0, 0, play.ids)), 0, play);
  assert.deepEqual(off[0], { t: 'pickup', seat: 0, count: 1, penalty: true, cards });
});


test('events: accept gives the pile to the decider', () => {
  const s0 = mk([[J(), C(5)], [J(), C(6)], [C(7)]], [C(9), C(10 - 1)]);
  let s = ok(E.play(s0, 0, [s0.players[0]!.hand[0]!.id]));
  s = ok(E.jokerTarget(s, 0, 1));
  const n = ok(E.acceptJoker(s, 1));
  const evs = deriveEvents(s, n, 1, { type: 'accept' });
  assert.deepEqual(evs[0], { t: 'give', by: 0, target: 1, count: 2, revived: false });
  assert.equal(n.current, 0);
});

test('events: a 67 keeps its throw order and three pairs burn as a combo', () => {
  const six = [C(6), C(6, 'S'), C(6, 'D')], seven = [C(7), C(7, 'S'), C(7, 'D')];
  const s0 = mk([[...six, ...seven, C(9)], [C(5)]], [C(5)]);
  const play = { type: 'play', ids: six.flatMap((c, i) => [c.id, seven[i]!.id]) };
  const evs = deriveEvents(s0, ok(E.play(s0, 0, play.ids)), 0, play);
  assert.deepEqual((evs[0]!.cards as Card[]).map((c) => c.rank), [6, 7, 6, 7, 6, 7]);
  assert.deepEqual(evs[1], { t: 'burn', seat: 0, count: 7, by: 'combo' });
});

const said = (s: State, n: State, seat: number, msg: { type: string; [k: string]: unknown }) => tell(n, deriveEvents(s, n, seat, msg)).map((l) => l.text);
const throwing = (hands: Card[][], pile: Card[], count = 1): string[] => {
  const s = mk(hands, pile), ids = s.players[0]!.hand.slice(0, count).map((c) => c.id);
  return said(s, ok(E.play(s, 0, ids)), 0, { type: 'play', ids });
};

test('chat: moves are told the way the rules played out', () => {
  const four = () => [[C(4), C(9)], [C(5)], [C(6)]];
  assert.deepEqual(throwing([[C(8), C(9)], [C(5)], [C(6)]], [C(5)]), ['P0 threw 8, P1 is skipped']);
  assert.deepEqual(throwing([[C(8), C(8), C(9)], [C(5)], [C(6)], [C(6)]], [C(5)], 2), ['P0 threw 8 8, P1 and P2 are skipped']);
  assert.deepEqual(throwing(four(), [C(3)]), ['P0 threw 4, play turns around']);
  assert.deepEqual(throwing([[C(4), C(4), C(9)], [C(5)], [C(6)]], [C(3)], 2), ['P0 threw 4 4, nothing changes']);
  assert.deepEqual(throwing(four().slice(0, 2), [C(3)]), ['P0 threw 4 and goes again']);
  assert.deepEqual(throwing([[C(10), C(9)], [C(5)]], [C(3), C(9)]), ['P0 burned 3']);
  const s = mk([[C(9)], [J(), C(5)], [C(6)]], [C(5), C(12)]);
  assert.deepEqual(said(s, ok(E.pickup(s, 0)), 0, { type: 'pickup' }), ['P0 ate 2']);
});

test('chat: an 8 names exactly the players between the thrower and the next turn', () => {
  let seen = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = E.mulberry32(seed);
    let s = E.newGame(Array.from({ length: 2 + (seed % 5) }, (_, i) => 'P' + i), rng);
    s.players.forEach((_, i) => { s = ok(E.setReady(s, i)); });
    for (let k = 0; k < 400 && s.phase === 'playing'; k++) {
      const seat = E.actingSeat(s), moves = E.legalMoves(s, seat), a = moves[Math.floor(rng() * moves.length)]!;
      const n = ok(E.applyAction(s, seat, a)), evs = deriveEvents(s, n, seat, { ...a, type: a.t }), skip = evs.find((e) => e.t === 'skip');
      for (const l of tell(n, evs)) assert.ok(!/undefined|NaN|null/.test(l.text), l.text);
      if (skip && n.phase === 'playing') {
        const over = skip.seats as number[];
        assert.equal(over.length, skip.n);
        let i = over[over.length - 1]!;
        do i = (i + n.direction + n.players.length) % n.players.length; while (!E.isActive(n, i));
        assert.equal(i, n.current);
        seen++;
      }
      s = n;
    }
  }
  assert.ok(seen > 50, `only ${seen} eights`);
});
