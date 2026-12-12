import { useCallback, useEffect, useRef, useState } from 'react';
import { ClockCounterClockwise, ArrowRight } from '@phosphor-icons/react';
import { sameWalletConnection } from '../address';
import { isMockTelegram, setBackAction } from '../telegram';
import type { Profile } from '../types';
import { exactAmount, withdrawalAmount } from './amounts';
import { BUY_WINDOW, closed, proceeds, quote, total } from './pool';
import {
  commitPilot,
  nextPracticeRound,
  previewEntry,
  readPilot,
  type Intent,
} from './pilot-ledger';
import { PyramidMark } from './PyramidMark';
import { PracticeCard } from './PracticeCard';

type Props = {
  linked: Profile['wallet'];
  connected: { address: string; chain: string } | null;
  scope: string;
  restored: boolean;
  onConnect: () => void;
  activeDuel?: boolean;
  onDuel: () => void;
};
type Page = 'home' | 'calculator' | 'position' | 'sale' | 'history' | 'card';
const labels = { open: 'Вход', add: 'Доливка', take: 'Забрано' };
const time = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function restore(key: string) {
  try {
    return readPilot(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function TelegramPilot({
  linked,
  connected,
  scope,
  restored,
  onConnect,
  activeDuel,
  onDuel,
}: Props) {
  const verified = restored && sameWalletConnection(linked, connected);
  const key = 'loop:s2:points:1:' + scope;
  // A disconnect or changed binding must unmount all drafts and previous receipts.
  return (
    <PilotSession
      key={key + ':' + verified}
      storageKey={key}
      verified={verified}
      verifying={!restored || Boolean(connected && !verified)}
      onConnect={onConnect}
      activeDuel={activeDuel}
      onDuel={onDuel}
    />
  );
}

function PilotSession({
  storageKey,
  verified,
  verifying,
  onConnect,
  activeDuel,
  onDuel,
}: Pick<Props, 'activeDuel' | 'onDuel' | 'onConnect'> & {
  storageKey: string;
  verified: boolean;
  verifying: boolean;
}) {
  const [saved, update] = useState(() => (verified ? restore(storageKey) : readPilot(null)));
  const [page, setPage] = useState<Page>('home');
  const [input, setInput] = useState('10');
  const [percent, percentage] = useState(100);
  const [selected, select] = useState(0);
  const [error, fail] = useState('');
  const [receipt, tell] = useState('');
  const [draftAt, start] = useState(() => Date.now());
  const [now, tick] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const refreshDraft = useCallback(() => {
    const t = Date.now();
    start(t);
    tick(t);
    fail('');
  }, []);
  const go = useCallback(
    (target: Page) => {
      if (locked.current) return;
      refreshDraft();
      setPage(target);
    },
    [refreshDraft],
  );
  const reload = useCallback(() => {
    if (locked.current || !verified) return;
    update(restore(storageKey));
    tell('');
    go('home');
  }, [storageKey, verified, go]);
  useEffect(() => {
    if (page !== 'home')
      return setBackAction(
        () => go(page === 'sale' ? 'position' : page === 'card' ? 'history' : 'home'),
        1,
      );
  }, [page, go]);
  useEffect(() => {
    if (!verified) return;
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key === storageKey) reload();
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [reload, storageKey, verified]);
  const lastBuy = saved?.pool.lastBuy;
  const calculating = page === 'sale' || page === 'calculator';
  useEffect(() => {
    const deadlines = [
      lastBuy ? lastBuy + BUY_WINDOW : Infinity,
      calculating ? draftAt + 60_000 : Infinity,
    ];
    const end = Math.min(...deadlines.filter((at) => at > now));
    const refresh = () => tick(Date.now());
    const timer = Number.isFinite(end)
      ? window.setTimeout(refresh, Math.max(0, end - Date.now()))
      : undefined;
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [lastBuy, calculating, now, draftAt]);
  useEffect(() => {
    if (!import.meta.env.DEV || !isMockTelegram()) return;
    const inspect = () =>
      JSON.stringify({
        mode: 'pyramid',
        page,
        verified,
        busy,
        error,
        amount: saved ? exactAmount(total(saved.pool)) : null,
        operations: saved?.history.length,
        expired: calculating && now - draftAt >= 60000,
        percent: page === 'sale' ? percent : null,
      });
    window.render_game_to_text = inspect;
    return () => {
      if (window.render_game_to_text === inspect) delete window.render_game_to_text;
    };
  }, [page, verified, busy, error, saved, calculating, now, draftAt, percent]);

  if (!saved)
    return (
      <section className="screen s2-personal">
        <h1>Пирамида</h1>
        <p role="alert">Не удалось прочитать позицию на устройстве. Данные не изменены.</p>
        <button className="primary-button" onClick={reload}>
          Повторить
        </button>
      </section>
    );
  const { pool, history } = saved;
  const has = pool.shares.you > 0n;
  const ended = closed(pool, now);
  const session =
    page === 'calculator' && ended && !has ? nextPracticeRound(saved, draftAt) : saved;
  const entry = page === 'calculator' ? previewEntry(session, input, draftAt) : null;
  const shares = (pool.shares.you * BigInt(percent)) / 100n;
  const sale = page === 'sale' && shares > 0n ? quote(pool, 'you', shares, draftAt) : null;
  const expired =
    now >= draftAt + 60000 || (page === 'calculator' && ended && !closed(pool, draftAt));
  async function submit(intent: Intent) {
    if (!verified || locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const updated = await commitPilot(storageKey, session, intent);
      update(updated);
      const amount = exactAmount(updated.history[0].amount);
      tell(intent.kind === 'sale' ? 'Забрано ' + amount + ' игр. GRAM' : '');
      setPage(intent.kind === 'sale' ? 'home' : 'position');
      refreshDraft();
    } catch {
      const current = restore(storageKey);
      if (!current || current.raw !== session.raw) {
        update(current);
        tell('');
        setPage('home');
        fail('Позиция изменилась. Проверь новый расчёт.');
      } else if (
        Date.now() >= intent.value.expires ||
        (intent.kind === 'entry' && closed(session.pool, Date.now()))
      ) {
        tick(Date.now());
      } else {
        fail('Не удалось сохранить операцию на устройстве. Попробуй ещё раз.');
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const heading = {
    home: 'Пирамида',
    calculator: has ? 'Долить в позицию' : ended ? 'Новый раунд' : 'Открыть позицию',
    position: 'Моя позиция',
    sale: 'Забрать',
    history: 'Мои операции',
    card: 'Карточка',
  }[page];
  const title = ended && !has ? 'Новый тренировочный раунд' : 'Открыть позицию';
  return (
    <section className="screen s2-personal" data-page={page}>
      {page !== 'position' && (
        <header className="mode-header">
          <h1>{heading}</h1>
          {page === 'home' && history.length > 0 && (
            <button
              className="pilot-history"
              aria-label="Мои операции"
              onClick={() => go('history')}
            >
              <ClockCounterClockwise size={23} />
            </button>
          )}
        </header>
      )}
      {page === 'home' && (
        <>
          <PyramidMark value={total(pool)} />
          <div className="s2-personal-actions">
            {activeDuel && (
              <button className="pilot-return" onClick={onDuel}>
                Вернуться в дуэль <ArrowRight size={18} />
              </button>
            )}
            {receipt && <p role="status">{receipt}</p>}
            {ended ? (
              <p>
                72 часа без взносов.{' '}
                {has ? 'Доливать нельзя, забрать можно.' : 'Тренировочный раунд закрыт.'}
              </p>
            ) : (
              !has && !receipt && <p>Внеси игровые GRAM. Забрать можно часть или всё.</p>
            )}
            <button
              className="primary-button"
              disabled={verifying}
              onClick={() => go(has ? 'position' : 'calculator')}
            >
              {verifying
                ? 'Проверяем кошелёк…'
                : has
                  ? 'Моя позиция'
                  : verified
                    ? title
                    : 'Рассчитать вход'}
            </button>
            {has && !ended && (
              <button
                className="pilot-add"
                onClick={() => {
                  setInput('5');
                  go('calculator');
                }}
              >
                Долить
              </button>
            )}
          </div>
        </>
      )}
      {page === 'calculator' && (
        <div className="s2-personal-actions">
          <label htmlFor="s2-amount">Сколько игровых GRAM?</label>
          <input
            id="s2-amount"
            inputMode="decimal"
            maxLength={7}
            value={input}
            disabled={busy}
            onChange={(e) => {
              setInput(e.target.value);
              refreshDraft();
            }}
          />
          <div aria-live="polite">
            {ended && has ? (
              'Вход закрыт. Позицию можно забрать.'
            ) : !entry ? (
              'От 0,01 до 1 000 GRAM'
            ) : (
              <>
                В позицию попадёт {exactAmount(entry.net)} GRAM. Комиссия — {exactAmount(entry.fee)}{' '}
                GRAM (10%).
              </>
            )}
          </div>
          {ended && has ? (
            <button className="primary-button" onClick={() => go('position')}>
              Моя позиция
            </button>
          ) : !verified ? (
            <>
              <p>Кошелёк нужен для входа. Деньги не спишутся.</p>
              <button className="primary-button" disabled={verifying || !entry} onClick={onConnect}>
                Подключить кошелёк
              </button>
            </>
          ) : expired ? (
            <button className="primary-button" onClick={refreshDraft}>
              Обновить расчёт
            </button>
          ) : (
            <button
              className="primary-button"
              disabled={!entry || busy}
              onClick={() => entry && void submit({ kind: 'entry', value: entry })}
            >
              {has ? 'Долить' : 'Положить'}
            </button>
          )}
        </div>
      )}
      {page === 'position' && has && (
        <div className="s2-personal-actions">
          <div className="pilot-balance">
            <h1>Сейчас можно забрать</h1>
            <strong>
              {withdrawalAmount(proceeds(pool, pool.shares.you))} <small>игр. GRAM</small>
            </strong>
          </div>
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
      )}
      {page === 'sale' && has && (
        <div className="s2-personal-actions">
          <div className="pilot-balance">
            <label htmlFor="s2-share">Доля позиции: {percent}%</label>
            <strong aria-live="polite">
              {exactAmount(sale?.minimum ?? 0n)} <small>игр. GRAM</small>
            </strong>
          </div>
          <input
            id="s2-share"
            type="range"
            min="1"
            max="100"
            value={percent}
            disabled={busy}
            onChange={(e) => {
              percentage(Number(e.target.value));
              refreshDraft();
            }}
          />
          {expired ? (
            <button className="primary-button" onClick={refreshDraft}>
              Обновить расчёт
            </button>
          ) : (
            <button
              className="primary-button"
              disabled={!sale || busy}
              onClick={() => sale && void submit({ kind: 'sale', value: sale })}
            >
              {percent === 100 ? 'Забрать всё' : 'Забрать ' + percent + '%'}
            </button>
          )}
        </div>
      )}
      {page === 'history' && (
        <ol className="pilot-movements">
          {history.map((item, index) => (
            <li key={item.at + ':' + index}>
              <div>
                {labels[item.kind]}
                <small>{time.format(item.at)}</small>
              </div>
              <div>
                {exactAmount(item.amount)} игр. GRAM
                {item.fee !== '0' && <small>Комиссия {exactAmount(item.fee)} GRAM</small>}
                {item.kind === 'take' && (
                  <button
                    className="pilot-card-link"
                    onClick={() => {
                      select(index);
                      go('card');
                    }}
                  >
                    Карточка
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {page === 'card' && history[selected]?.kind === 'take' && (
        <PracticeCard receipt={history[selected]} />
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
