import { expect, it } from 'vitest';
import { pilotDuelReaction } from './pilot-reaction';

const base: Parameters<typeof pilotDuelReaction>[0] = {
  status: 'matched',
  reveal: false,
  won: false,
  pending: false,
  boosting: true,
};
it.each<[Partial<typeof base>, ReturnType<typeof pilotDuelReaction>]>([
  [{ status: 'idle' }, null],
  [{ status: 'idle', pending: true }, 'think'],
  [{ status: 'searching' }, 'wait'],
  [{}, 'hello'],
  [{ lastBoost: 'you' }, 'ready'],
  [{ lastBoost: 'opponent' }, 'watch'],
  [{ boosting: false }, 'watch'],
  [{ lastBoost: 'you', pending: true }, 'think'],
  [{ status: 'result', won: true }, null],
  [{ status: 'result', won: true, reveal: true }, 'proud'],
  [{ status: 'result', reveal: true }, 'gentle'],
])('maps %o to %s', (changes, mood) => {
  expect(pilotDuelReaction({ ...base, ...changes })).toBe(mood);
});
