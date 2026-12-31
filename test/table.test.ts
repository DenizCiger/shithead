import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AHIF } from '../src/engine.ts';
// @ts-ignore: the client is plain JavaScript
import { memory, remember, read } from '../public/table/read.js';

test('the face-down card with id 0 is still on the table', () => {
  const seat = (name: string) => ({ name, color: 0, connected: true, bot: false });
  const player = (s: number, downCount: number) => ({ seat: s, name: 'P' + s, handCount: 0, up: [], downCount, ready: true, active: downCount > 0 });
  const view = {
    phase: 'playing', you: 0, current: 0, direction: 1, seats: [seat('P0'), seat('P1')], players: [player(0, 1), player(1, 1)],
    finished: [], pile: [], pileCount: 0, deckCount: 0, rules: AHIF, hand: [], playable: [], zone: 'down', downIds: [0], log: [],
  };
  const mem = memory();
  remember(mem, view);
  const st = read(view, mem, {});
  assert.deepEqual(st.players[0].down.map(Boolean), [true, false, false]);
  // an empty place stays null: the animations look for the place that just became empty
  assert.deepEqual(st.players[0].down.slice(1), [null, null]);
});
