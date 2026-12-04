import { useEffect, useState } from 'react';
import { sameWalletConnection } from '../address';
import { setBackAction } from '../telegram';
import type { Profile } from '../types';
import { exactAmount, withdrawalAmount } from './amounts';
import { feeSplit } from './economics';
import { buy, closed, empty, proceeds, quote, sell, UNIT, type Pool } from './pool';

type Props = {
  linked: Profile['wallet'];
  connected: { address: string; chain: string } | null;
  scope: string;
  restored: boolean;
  onConnect: () => void;
};

// This device's game points never enter a wallet quote or a chain transaction.
function restore(key: string) {
  const p = empty();
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    if (
      Array.isArray(saved) &&
      typeof saved[0] === 'string' &&
      /^\d{1,28}$/.test(saved[0]) &&
      typeof saved[1] === 'number' &&
      Number.isSafeInteger(saved[1]) &&
      saved[1] > 0
    ) {
      p.shares.you = BigInt(saved[0]);
      p.lastBuy = saved[1];
    }
  } catch {
    /* Storage is optional. */
  }
  return p;
}
export function TelegramPilot({ linked, connected, scope, restored, onConnect }: Props) {
  const key = 'loop:s2:points:1:' + scope;
  const [pool, setPool] = useState(() => restore(key));
  const [page, go] = useState<'home' | 'calculator' | 'position' | 'sale'>('home');
  const [input, setInput] = useState('10');
  const [percent, percentage] = useState(100);
  const [error, fail] = useState('');
  const [receipt, tell] = useState('');
  function record(next: Pool) {
    try {
      localStorage.setItem(key, JSON.stringify([next.shares.you.toString(), next.lastBuy]));
    } catch {
      /* Keep this visit playable. */
    }
    setPool(next);
    fail('');
  }
  const verified = restored && sameWalletConnection(linked, connected);
  const calculator = page === 'calculator' && verified;
  useEffect(() => {
    if (page !== 'home') return setBackAction(() => go('home'), 1);
  }, [page]);
  useEffect(() => {
    if (!verified && page !== 'home') go('home');
  }, [verified, page]);
  const match = /^(\d{1,4})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  const gross = match
    ? BigInt(match[1]) * UNIT + BigInt((match[2] ?? '').padEnd(2, '0')) * (UNIT / 100n)
    : 0n;
  const fee = gross > 0n && gross <= 1000n * UNIT ? feeSplit(gross, 0).fee : null;
  const verifying = !restored || (!!connected && !verified);
  const has = pool.shares.you > 0n;
  const shares = (pool.shares.you * BigInt(percent)) / 100n;
  const value = proceeds(pool, pool.shares.you);
  function enter() {
    if (!verified || !fee) return;
    try {
      record(buy(pool, 'you', gross, Date.now()));
      tell('');
      go('position');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Не удалось рассчитать');
    }
  }
  function take() {
    if (!verified || !shares) return;
    try {
      const q = quote(pool, 'you', shares, Date.now());
      record(sell(pool, q, Date.now()));
      tell('Забрано ' + exactAmount(q.minimum) + ' игр. GRAM');
      go('home');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Обнови расчёт');
    }
  }
  return (
    <section className="screen s2-personal" data-page={page}>
      <header className="mode-header">
        <h1>
          {calculator
            ? has
              ? 'Долить в позицию'
              : 'Открыть позицию'
            : page === 'position' && verified
              ? 'Моя позиция'
              : page === 'sale' && verified
                ? 'Забрать'
                : 'Пирамида'}
        </h1>
      </header>
      {page === 'home' && (
        <svg className="pilot-pyramid" viewBox="0 0 240 180" aria-hidden="true" data-active={has}>
          <g strokeLinejoin="round" strokeWidth="1.5">
            <path className="pyramid-light" d="M124 15 23 140 126 169Z" />
            <path className="pyramid-shade" d="m124 15 2 154 91-46Z" />
            <path
              className="pyramid-lines"
              d="m43 115 83 23 74-37M66 87l59 17 57-28M91 56l34 10 34-17"
            />
          </g>
        </svg>
      )}
      {calculator ? (
        <div className="s2-personal-actions">
          <label htmlFor="s2-amount">Сколько игровых GRAM?</label>
          <input
            id="s2-amount"
            inputMode="decimal"
            maxLength={7}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <div aria-live="polite">
            {fee === null ? (
              'От 0,01 до 1 000 GRAM'
            ) : (
              <>
                В позицию попадёт {exactAmount(gross - fee)} GRAM. Комиссия — {exactAmount(fee)}{' '}
                GRAM (10%).
              </>
            )}
          </div>
          <button
            className="primary-button"
            disabled={fee === null || closed(pool, Date.now())}
            onClick={enter}
          >
            {has ? 'Долить' : 'Положить'}
          </button>
        </div>
      ) : verified && page === 'position' && has ? (
        <div className="s2-personal-actions">
          <span>Сейчас можно забрать</span>
          <strong>{withdrawalAmount(value)} игр. GRAM</strong>
          <button
            className="primary-button"
            onClick={() => {
              percentage(100);
              go('sale');
            }}
          >
            Забрать
          </button>
        </div>
      ) : verified && page === 'sale' && has ? (
        <div className="s2-personal-actions">
          <label htmlFor="s2-share">Сколько забрать? {percent}%</label>
          <input
            id="s2-share"
            type="range"
            min="1"
            max="100"
            value={percent}
            onChange={(e) => percentage(Number(e.target.value))}
          />
          <strong>{exactAmount(proceeds(pool, shares))} игр. GRAM</strong>
          <button className="primary-button" onClick={take} disabled={!shares}>
            Забрать {exactAmount(proceeds(pool, shares))} игр. GRAM
          </button>
        </div>
      ) : (
        <div className="s2-personal-actions">
          <p role="status">
            {verified
              ? receipt ||
                (has ? 'Здесь только игровые GRAM.' : 'Попробуй на игровых GRAM, без денег.')
              : verifying
                ? 'Проверяем кошелёк…'
                : 'Подключи кошелёк, чтобы попробовать. Настоящие GRAM не нужны.'}
          </p>
          <button
            className="primary-button"
            disabled={verifying}
            onClick={verified ? () => go(has ? 'position' : 'calculator') : onConnect}
          >
            {verified ? (has ? 'Моя позиция' : 'Открыть позицию') : 'Подключить кошелёк'}
          </button>
          {verified && has && !closed(pool, Date.now()) && (
            <button className="pilot-add" onClick={() => go('calculator')}>
              Долить
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
