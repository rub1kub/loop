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
            <Icon size={25} weight={selected ? 'regular' : 'thin'} aria-hidden="true" />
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
