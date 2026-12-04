import { useEffect, useRef, useState } from 'react';
import { LoopMascot } from '../components/LoopMascot';
import { setBackAction } from '../telegram';

const steps = [
  [
    'Знакомство',
    'Это LOOP',
    'Два режима: в Пирамиде ты управляешь своей позицией, в дуэли играешь против другого человека.',
  ],
  [
    'Пирамида',
    'Что можно забрать?',
    'Взносы наполняют общую банку, выводы её уменьшают. В пилоте из 10 игровых GRAM в банку попадут 9. Вывести их в кошелёк нельзя.',
  ],
  [
    'Дуэли',
    'За что платят в DUEL?',
    'Оба игрока ставят реальные GRAM. Победитель получает банк за вычетом комиссии. Усиление меняет шанс, но не гарантирует победу. Проигравший теряет ставку.',
  ],
  [
    'Команда и рейтинг',
    'Играй с друзьями',
    'Собери команду и сравнивай очки в рейтинге. Очки — не деньги. Реферальные выплаты начисляются за подтверждённые взносы приглашённых. Твой процент — в Профиле.',
  ],
  [
    'Кошелёк',
    'Подключи свой кошелёк',
    'Кошелёк попросит подтвердить адрес. Это подпись для входа, не перевод GRAM.',
  ],
] as const;
export const tourKey = (id: string) => 'loop:s2:welcome:1:' + id;
export function tourProgress(id: string) {
  try {
    const s = localStorage.getItem(tourKey(id));
    return s === 'done' ? 'done' : s && /^[0-4]$/.test(s) ? Number(s) : 0;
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
    [tag, heading, detail] = steps[page];
  return (
    <main className="s2-welcome" aria-label="Знакомство с LOOP">
      <header>
        <span>{tag}</span>
        <span>
          {page + 1} / {steps.length}
        </span>
      </header>
      <div className="s2-steps" aria-hidden="true">
        {steps.map((s, i) => (
          <i key={s[0]} data-lit={i <= page} />
        ))}
      </div>
      <div className="s2-story">
        <LoopMascot
          mood={(['hello', 'think', 'ready', 'proud', 'watch'] as const)[page]}
          className="s2-story-loop"
        />
        <h1 ref={title} tabIndex={-1}>
          {last && verified ? 'Кошелёк подключён' : heading}
        </h1>
        <p>{last && verified ? 'Адрес подтверждён. Можно входить в LOOP.' : detail}</p>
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
                className="secondary-button"
                disabled={waiting || opening}
                onClick={() => void open(false)}
              >
                Другой кошелёк
              </button>
              {(problem || error) && <p role="alert">{problem || error}</p>}
              <button className="s2-skip" onClick={done}>
                Пока без кошелька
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
