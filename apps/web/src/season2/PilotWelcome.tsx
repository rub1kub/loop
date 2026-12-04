import { useEffect, useRef, useState } from 'react';
import { LoopMascot } from '../components/LoopMascot';
import { setBackAction } from '../telegram';

const steps = [
  [
    'Пирамида',
    'Тренировка без денег. Положишь 10 игровых GRAM — после комиссии сможешь забрать 9.',
  ],
  [
    'Дуэль',
    'Ставите поровну из своих кошельков. Победителю — обе ставки минус комиссия. Проигравший теряет свою.',
  ],
  ['Кошелёк', 'Подтверди адрес. Деньги не спишутся.'],
] as const;
export const tourKey = (id: string) => 'loop:s2:welcome:2:' + id;
export function tourProgress(id: string) {
  try {
    const s = localStorage.getItem(tourKey(id));
    if (s !== null) return s === 'done' ? 'done' : /^[0-2]$/.test(s) ? Number(s) : 0;
    const old = localStorage.getItem('loop:s2:welcome:1:' + id);
    if (old === 'done') return 'done';
    return old === '4' || old === '3' ? 2 : old === '2' ? 1 : 0;
  } catch {
    return 0;
  }
}
function remember(id: string, value: string) {
  try {
    localStorage.setItem(tourKey(id), value);
  } catch {
    /* usable without persistent storage */
  }
}
export function PilotWelcome({
  id,
  replay,
  verified,
  waiting,
  error,
  connect,
  finish,
}: {
  id: string;
  replay: boolean;
  verified: boolean;
  waiting: boolean;
  error: string | null;
  connect: (telegram: boolean) => Promise<void>;
  finish: () => void;
}) {
  const [page, set] = useState(() => {
    const p = tourProgress(id);
    return !replay && typeof p === 'number' ? p : 0;
  });
  const [problem, fail] = useState(''),
    [opening, busy] = useState(false);
  const pending = useRef(false),
    title = useRef<HTMLHeadingElement>(null);
  const go = (n: number) => {
    set(n);
    fail('');
    remember(id, String(n));
  };
  const done = () => {
    remember(id, 'done');
    finish();
  };
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (page > 0) return setBackAction(() => go(page - 1), 20);
  }, [page, id, replay]);
  async function open(telegram: boolean) {
    if (pending.current || waiting || verified) return;
    pending.current = true;
    busy(true);
    fail('');
    try {
      await connect(telegram);
    } catch {
      fail('Не удалось открыть кошелёк. Попробуй ещё раз или выбери другой.');
    } finally {
      pending.current = false;
      busy(false);
    }
  }
  const last = page === steps.length - 1,
    [heading, detail] = steps[page];
  return (
    <main className="s2-welcome" aria-label="Знакомство с LOOP">
      <div
        className="s2-steps"
        role="progressbar"
        aria-label="Знакомство"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={page + 1}
      >
        {steps.map((s, i) => (
          <i key={s[0]} data-lit={i <= page} />
        ))}
      </div>
      <div className="s2-story">
        <LoopMascot mood={(['hello', 'ready', 'watch'] as const)[page]} className="s2-story-loop" />
        <h1 ref={title} tabIndex={-1}>
          {last && verified ? 'Кошелёк подключён' : heading}
        </h1>
        {(!last || !verified) && <p>{detail}</p>}
      </div>
      <footer>
        {last ? (
          verified ? (
            <button className="primary-button" onClick={done}>
              Войти в LOOP
            </button>
          ) : (
            <>
              <button
                className="primary-button"
                disabled={waiting || opening}
                onClick={() => void open(true)}
              >
                {waiting ? 'Проверяем кошелёк…' : 'Gram Wallet в Telegram'}
              </button>
              <button
                className="s2-skip"
                disabled={waiting || opening}
                onClick={() => void open(false)}
              >
                Другой кошелёк
              </button>
              {(problem || error) && <p role="alert">{problem || error}</p>}
              <button className="s2-skip" onClick={done}>
                Войти без кошелька
              </button>
            </>
          )
        ) : (
          <button className="primary-button" onClick={() => go(page + 1)}>
            Дальше
          </button>
        )}
      </footer>
    </main>
  );
}
