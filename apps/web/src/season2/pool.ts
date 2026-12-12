// Offline reference model, not a wallet or contract. Units: nanoGRAM / nanoshare.
export const UNIT = 1_000_000_000n;
export type Curve = 100 | 200 | 400 | 'linear';
export type Player = 'you' | 'other';
export type Pool = {
  curve: Curve;
  shares: Record<Player, bigint>;
  positionRevision: Record<Player, number>;
  paid: Record<Player, bigint>;
  received: Record<Player, bigint>;
  fees: bigint;
  revision: number;
  lastBuy: number | null;
};
export const empty = (curve: Curve = 200): Pool => ({
  curve,
  shares: { you: 0n, other: 0n },
  positionRevision: { you: 0, other: 0 },
  paid: { you: 0n, other: 0n },
  received: { you: 0n, other: 0n },
  fees: 0n,
  revision: 0,
  lastBuy: null,
});
export const supply = (p: Pool) => p.shares.you + p.shares.other;
// Round the cumulative reserve once; sequential redemptions telescope exactly.
export function reserve(s: bigint, curve: Curve = 200) {
  if (curve === 'linear') return s;
  const K = BigInt(curve) * UNIT;
  return s + (s * s + K - 1n) / K;
}
export const BUY_WINDOW = 72 * 3600_000;
export const closed = (p: Pool, now: number) => p.lastBuy !== null && now - p.lastBuy >= BUY_WINDOW;
export const total = (p: Pool) => reserve(supply(p), p.curve);
export function buy(p: Pool, who: Player, gross: bigint, now: number): Pool {
  if (closed(p, now)) throw Error('Сезон закрыт для входа');
  if (gross <= 0n) throw Error('Сумма должна быть больше нуля');
  const fee = (gross + 9n) / 10n;
  const s = supply(p),
    budget = gross - fee,
    start = reserve(s, p.curve);
  let lo = 0n,
    hi = budget;
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (reserve(s + mid, p.curve) - start <= budget) lo = mid;
    else hi = mid - 1n;
  }
  if (!lo) throw Error('Недостаточно для покупки доли');
  const cost = reserve(s + lo, p.curve) - start + fee; // Unspent rounding dust stays with buyer.
  return {
    ...p,
    shares: { ...p.shares, [who]: p.shares[who] + lo },
    positionRevision: { ...p.positionRevision, [who]: p.positionRevision[who] + 1 },
    paid: { ...p.paid, [who]: p.paid[who] + cost },
    fees: p.fees + fee,
    revision: p.revision + 1,
    lastBuy: now,
  };
}
export function proceeds(p: Pool, amount: bigint) {
  const s = supply(p);
  if (amount < 0n || amount > s) throw Error('Недопустимое количество долей');
  return reserve(s, p.curve) - reserve(s - amount, p.curve);
}
export type Quote = {
  who: Player;
  amount: bigint;
  minimum: bigint;
  expires: number;
  positionRevision: number;
};
export function quote(p: Pool, who: Player, amount: bigint, now: number): Quote {
  if (amount <= 0n || amount > p.shares[who]) throw Error('Недостаточно долей');
  return {
    who,
    amount,
    minimum: proceeds(p, amount),
    expires: now + 60_000,
    positionRevision: p.positionRevision[who],
  };
}
export function sell(p: Pool, q: Quote, now: number): Pool {
  if (
    now >= q.expires ||
    q.amount <= 0n ||
    q.amount > p.shares[q.who] ||
    q.positionRevision !== p.positionRevision[q.who]
  )
    throw Error('Обновите расчёт');
  const value = proceeds(p, q.amount);
  if (value < q.minimum) throw Error('Сумма стала ниже минимума. Обновите расчёт');
  return {
    ...p,
    shares: { ...p.shares, [q.who]: p.shares[q.who] - q.amount },
    positionRevision: { ...p.positionRevision, [q.who]: p.positionRevision[q.who] + 1 },
    received: { ...p.received, [q.who]: p.received[q.who] + value },
    revision: p.revision + 1,
  };
}
export function display(n: bigint) {
  const cents = (n + 5_000_000n) / 10_000_000n;
  return (cents / 100n).toLocaleString('ru-RU') + ',' + (cents % 100n).toString().padStart(2, '0');
}
