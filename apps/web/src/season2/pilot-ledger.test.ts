import { describe, expect, it, vi } from 'vitest';
import {
  applyPilot,
  commitPilot,
  nextPracticeRound,
  previewEntry,
  readPilot,
  type Snapshot,
} from './pilot-ledger';
import { BUY_WINDOW, quote, total, UNIT } from './pool';

const start = 1_800_000_000_000;
const enter = (state: Snapshot, text: string, now: number) =>
  applyPilot(
    state,
    {
      kind: 'entry',
      value: previewEntry(state, text, now)!,
    },
    now,
  );
const full = (state: Snapshot, now: number) =>
  applyPilot(
    state,
    {
      kind: 'sale',
      value: quote(state.pool, 'you', state.pool.shares.you, now),
    },
    now,
  );
describe('device practice journal', () => {
  it('migrates a position without fabricating a receipt', () => {
    const account = readPilot(JSON.stringify(['12345', start]));
    expect(account.pool.shares.you).toBe(12345n);
    expect(account.history).toEqual([]);
    expect(() => readPilot('["-1",1]')).toThrow();
    expect(() => readPilot('not-json')).toThrow();
    expect(() => readPilot('')).toThrow();
    expect(() => readPilot('["1",8640000000000001]')).toThrow();
  });
  it('conserves entry net through a top-up, partial exit, reload, exit and new entry', () => {
    const one = enter(readPilot(null), '10', start);
    const two = enter(readPilot(one.raw), '5', start + 1);
    const partial = applyPilot(
      two,
      { kind: 'sale', value: quote(two.pool, 'you', two.pool.shares.you / 2n, start + 2) },
      start + 3,
    );
    const final = full(readPilot(partial.raw), start + 4);
    expect(total(final.pool)).toBe(0n);
    expect(BigInt(final.history[0].amount) + BigInt(final.history[1].amount)).toBe(total(two.pool));
    expect(total(two.pool)).toBeLessThanOrEqual((135n * UNIT) / 10n);
    expect(enter(readPilot(final.raw), '0,01', start + 5).history.map((row) => row.kind)).toEqual([
      'open',
      'take',
      'take',
      'add',
      'open',
    ]);
  });
  it('does not silently renew an expired calculation or execute it twice', () => {
    const state = readPilot(null);
    const intent = { kind: 'entry', value: previewEntry(state, '1', start)! } as const;
    expect(() => applyPilot(state, intent, start + 60000)).toThrow('Обновите расчёт');
    const updated = applyPilot(state, intent, start + 59999);
    expect(() => applyPilot(readPilot(updated.raw), intent, start + 59999)).toThrow();
    const exit = quote(updated.pool, 'you', updated.pool.shares.you, start + 60000);
    expect(() => applyPilot(updated, { kind: 'sale', value: exit }, start + 120000)).toThrow();
  });
  it('keeps exits open after 72h and never resets an outstanding position', () => {
    const state = enter(readPilot(null), '10', start);
    const end = start + BUY_WINDOW;
    expect(previewEntry(state, '5', end - 1)).toBeTruthy();
    expect(previewEntry(state, '5', end)).toBeNull();
    expect(nextPracticeRound(state, end)).toBe(state);
    const out = full(state, end + 1);
    const next = enter(nextPracticeRound(out, end + 2), '3', end + 2);
    expect(next.history.map((x) => x.kind)).toEqual(['open', 'take', 'open']);
  });
  it('rejects concurrent drafts, keeping the winning revision and exact amounts', async () => {
    const key = 'pilot-journal-test';
    const state = readPilot(null);
    const intent = { kind: 'entry', value: previewEntry(state, '0,01', Date.now())! } as const;
    try {
      const saved = await commitPilot(key, state, intent);
      await expect(async () => await commitPilot(key, state, intent)).rejects.toThrow(
        'Позиция изменилась',
      );
      expect(localStorage.getItem(key)).toBe(saved.raw);
      expect(total(saved.pool)).toBe(9_000_000n);
    } finally {
      localStorage.removeItem(key);
    }
  });
  it('never reports a saved receipt when storage refuses a write', async () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('quota');
    });
    try {
      const state = readPilot(null);
      const intent = { kind: 'entry', value: previewEntry(state, '10', Date.now())! } as const;
      await expect(async () => await commitPilot('blocked', state, intent)).rejects.toThrow(
        'quota',
      );
      expect(state.history).toEqual([]);
    } finally {
      blocked.mockRestore();
    }
  });
  it.each(['', '0', '0,001', '-1', '1e3', '1.999', '1000.01'])('rejects %s', (input) => {
    expect(previewEntry(readPilot(null), input, start)).toBeNull();
  });
});
