import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TabBar } from './TabBar';
import { PersonalSeason } from '../season2/PilotChrome';

describe('TabBar', () => {
  it('keeps DUEL and rating before the centered BANK action', () => {
    const onChange = vi.fn();
    render(<TabBar active="duel" onChange={onChange} />);

    const tabs = screen.getAllByRole('button');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'DUEL',
      'РЕЙТИНГ',
      'BANK',
      'КОМАНДЫ',
      'ПРОФИЛЬ',
    ]);
    expect(tabs[2]).toHaveClass('bank-home-tab');
    expect(tabs[0]).toHaveAttribute('aria-current', 'page');

    fireEvent.click(tabs[1]);
    expect(onChange).toHaveBeenCalledWith('rating');
  });
  it('keeps all five tabs in the personal pilot and only changes the player labels', () => {
    const view = render(
      <PersonalSeason.Provider value={true}>
        <TabBar active="bank" onChange={vi.fn()} />
      </PersonalSeason.Provider>,
    );
    const tabs = view.container.querySelectorAll('nav button');
    expect(Array.from(tabs, (tab) => tab.textContent)).toEqual([
      'Дуэли',
      'Рейтинг',
      'Пирамида',
      'Команды',
      'Профиль',
    ]);
    expect(tabs[2]).toHaveAttribute('aria-current', 'page');
    view.unmount();
  });
});
