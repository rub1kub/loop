import { buy, type Player, type Pool, total } from './pool';

// Separate cash from the curve. This is a read-only diagnostic, not a shortfall payout rule.
export function backing(required: bigint, cash: bigint, operating: bigint, unpaidFees: bigint) {
  if ([required, cash, operating, unpaidFees].some((n) => n < 0n))
    throw Error('Отрицательный баланс');
  const net = cash - operating - unpaidFees,
    available = net > 0n ? net : 0n;
  return { available, required, missing: required > available ? required - available : 0n };
}

// Counterfactual view only. Spending free cash and curing a deficit are NOT settlement rules.
export function inspectRemoval(
  required: bigint,
  cash: bigint,
  operating: bigint,
  fees: bigint,
  percent: number,
) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw Error('Ожидается 0–100%');
  const before = backing(required, cash, operating, fees);
  const removed = (before.available * BigInt(percent)) / 100n;
  return { before, removed, after: backing(required, cash - removed, operating, fees) };
}

export function feeSplit(gross: bigint, referral: 0 | 5 | 10) {
  if (gross <= 0n) throw Error('Пустой взнос');
  const fee = (gross + 9n) / 10n,
    partner = (gross * BigInt(referral)) / 100n;
  return { fee, partner, project: fee - partner };
}

// The preview and execution share the integer model; another player's entry can worsen the price.
export function entryQuote(p: Pool, who: Player, gross: bigint, now: number) {
  const next = buy(p, who, gross, now);
  return {
    who,
    gross,
    fee: next.fees - p.fees,
    net: total(next) - total(p),
    minimumShares: next.shares[who] - p.shares[who],
    positionRevision: p.positionRevision[who],
    expires: now + 60_000,
  };
}
export function enterAtQuote(p: Pool, q: ReturnType<typeof entryQuote>, now: number) {
  if (now >= q.expires || p.positionRevision[q.who] !== q.positionRevision)
    throw Error('Обновите расчёт');
  const next = buy(p, q.who, q.gross, now);
  if (next.shares[q.who] - p.shares[q.who] < q.minimumShares)
    throw Error('Долей стало меньше. Обновите расчёт');
  return next;
}
