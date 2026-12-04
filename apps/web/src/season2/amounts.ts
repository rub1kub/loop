import { display, UNIT } from './pool';

// Quotes and receipts are integers in nanoGRAM (or nanoshares). Never round a promise or receipt.
export function exactAmount(raw: bigint | string, minDecimals = 2): string {
  const n = BigInt(raw);
  const abs = n < 0n ? -n : n;
  const fraction = (abs % UNIT)
    .toString()
    .padStart(9, '0')
    .replace(/0+$/, '')
    .padEnd(minDecimals, '0');
  return (
    (n < 0n ? '−' : '') + (abs / UNIT).toLocaleString('ru-RU') + (fraction ? ',' + fraction : '')
  );
}

// The jar is a glanceable overview, not an offer. Mark estimates, but never render a small reserve as zero.
export function overviewAmount(raw: bigint | string): string {
  const n = BigInt(raw);
  if (n < 10_000_000n || n % 10_000_000n === 0n) return exactAmount(n);
  return '≈' + display(n);
}
// A compact amount the player can actually take: don't round up or hide a sub-cent position.
export function withdrawalAmount(raw: bigint | string): string {
  const n = BigInt(raw);
  const cent = UNIT / 100n;
  return exactAmount(n < cent ? n : (n / cent) * cent);
}
export function changeEstimate(delta: bigint): string {
  const amount = overviewAmount(delta < 0n ? -delta : delta);
  const sign = delta < 0n ? '−' : delta > 0n ? '+' : '';
  return amount.startsWith('≈') ? '≈' + sign + amount.slice(1) : sign + amount;
}
