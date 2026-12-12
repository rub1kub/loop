import {
  ChartBar,
  Diamond,
  Infinity as InfinityIcon,
  UserCircle,
  UsersThree,
} from '@phosphor-icons/react';

import type { Tab } from '../types';
import { usePersonalSeason } from '../season2/PilotChrome';

const tabs = [
  { id: 'duel', label: 'DUEL', Icon: InfinityIcon },
  { id: 'rating', label: 'РЕЙТИНГ', Icon: ChartBar },
  { id: 'bank', label: 'BANK', Icon: Diamond },
  { id: 'teams', label: 'КОМАНДЫ', Icon: UsersThree },
  { id: 'profile', label: 'ПРОФИЛЬ', Icon: UserCircle },
] satisfies { id: Tab; label: string; Icon: typeof Diamond }[];

export function TabBar({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  const personal = usePersonalSeason();
  return (
    <nav className="tab-bar" aria-label="Основная навигация">
      {tabs.map(({ id, label, Icon }) => {
        const selected = active === id;
        return (
          <button
            key={id}
            className={`${selected ? 'active' : ''}${id === 'bank' ? ' bank-home-tab' : ''}`}
            onClick={() => onChange(id)}
            aria-current={selected ? 'page' : undefined}
          >
            {personal && id === 'bank' ? (
              <svg
                width="25"
                height="25"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={selected ? 2 : 1.65}
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M12 2.5 2 17l11 4.5 9-5.5Z"
                  fill="currentColor"
                  fillOpacity={selected ? 0.24 : 0}
                />
                <path d="m12 2.5 1 19M6 11.2l6.6 2.7 5.2-3.5" />
              </svg>
            ) : (
              <Icon
                size={25}
                weight={personal ? (selected ? 'bold' : 'regular') : selected ? 'regular' : 'thin'}
                aria-hidden="true"
              />
            )}
            <span>
              {personal
                ? {
                    bank: 'Пирамида',
                    duel: 'Дуэли',
                    rating: 'Рейтинг',
                    teams: 'Команды',
                    profile: 'Профиль',
                  }[id]
                : label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
