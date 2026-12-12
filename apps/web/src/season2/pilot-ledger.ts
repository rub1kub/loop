import { z } from 'zod';
import { enterAtQuote, entryQuote } from './economics';
import { closed, empty, quote, sell, total, UNIT } from './pool';

// One local snapshot per verified binding. It must never be treated as a wallet ledger.
const digits = z.string().regex(/^\d{1,28}$/);
const stamp = z.number().int().positive().max(8_640_000_000_000_000);
const movement = z.object({
  kind: z.enum(['open', 'add', 'take']),
  amount: digits,
  fee: digits,
  at: stamp,
});
const saved = z.object({
  shares: digits,
  lastBuy: stamp,
  revision: z.number().int().nonnegative(),
  history: z.array(movement).max(50),
});
export type Movement = z.infer<typeof movement>;
export function readPilot(raw: string | null) {
  const pool = empty();
  const initial = { pool, history: [] as Movement[], raw };
  if (raw === null) return initial;
  const parsed: unknown = JSON.parse(raw);
  // The previous release only saved [shares, lastBuy]. Never guess earlier payments.
  const legacy: unknown[] | null = Array.isArray(parsed) ? parsed : null;
  const data = legacy
    ? saved.parse({ shares: legacy[0], lastBuy: legacy[1], revision: 0, history: [] })
    : saved.parse(parsed);
  pool.shares.you = BigInt(data.shares);
  pool.lastBuy = data.lastBuy;
  pool.revision = pool.positionRevision.you = data.revision;
  return { pool, history: data.history, raw };
}
export type Snapshot = ReturnType<typeof readPilot>;
export function nextPracticeRound(snapshot: Snapshot, now: number): Snapshot {
  if (!closed(snapshot.pool, now) || snapshot.pool.shares.you !== 0n) return snapshot;
  return { ...snapshot, pool: { ...snapshot.pool, lastBuy: null } };
}
export type Intent =
  | { kind: 'entry'; value: ReturnType<typeof entryQuote> }
  | { kind: 'sale'; value: ReturnType<typeof quote> };

export function previewEntry(snapshot: Snapshot, input: string, now: number) {
  const match = /^(\d{1,4})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const gross = BigInt(match[1]) * UNIT + BigInt((match[2] ?? '').padEnd(2, '0')) * (UNIT / 100n);
  if (!gross || gross > 1000n * UNIT) return null;
  const pool = snapshot.pool;
  if (closed(pool, now)) return null;
  return entryQuote(pool, 'you', gross, now);
}

export function applyPilot(snapshot: Snapshot, intent: Intent, now: number): Snapshot {
  const { pool, history } = snapshot;
  const next =
    intent.kind === 'entry' ? enterAtQuote(pool, intent.value, now) : sell(pool, intent.value, now);
  const fee = next.fees - pool.fees;
  const row: Movement = {
    kind: intent.kind === 'sale' ? 'take' : pool.shares.you ? 'add' : 'open',
    amount: (intent.kind === 'sale'
      ? total(pool) - total(next)
      : total(next) - total(pool) + fee
    ).toString(),
    fee: fee.toString(),
    at: now,
  };
  const rows = [row, ...history].slice(0, 50);
  const raw = JSON.stringify({
    shares: next.shares.you.toString(),
    lastBuy: next.lastBuy,
    revision: next.revision,
    history: rows,
  });
  return { pool: next, history: rows, raw };
}

export function commitPilot(key: string, snapshot: Snapshot, intent: Intent) {
  const commit = () => {
    if (localStorage.getItem(key) !== snapshot.raw) throw new Error('Позиция изменилась');
    const updated = applyPilot(snapshot, intent, Date.now());
    // Never acknowledge an operation when there is no durable copy.
    localStorage.setItem(key, updated.raw!);
    return updated;
  };
  return navigator.locks ? navigator.locks.request(key, commit) : Promise.resolve(commit());
}
