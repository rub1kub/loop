import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelegramPilot } from './TelegramPilot';
import { applyPilot, previewEntry, readPilot } from './pilot-ledger';
import { BUY_WINDOW, quote } from './pool';

const bridge = vi.hoisted(() => ({ back: null as null | (() => void) }));
vi.mock('../telegram', () => ({
  isMockTelegram: () => false,
  setBackAction: (action: () => void) => {
    bridge.back = action;
    return () => {
      bridge.back = null;
    };
  },
}));
const props = {
  linked: { address: 'fixture', network: -3, verified_at: 'test' },
  connected: { address: 'fixture', chain: '-3' },
  scope: 'test',
  restored: true,
  onConnect: vi.fn(),
  onDuel: vi.fn(),
};
const key = 'loop:s2:points:1:test';
const button = (name: string) => screen.getByRole('button', { name });
function initial(at: number) {
  const state = readPilot(null);
  return applyPilot(state, { kind: 'entry', value: previewEntry(state, '10', at)! }, at);
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.removeItem(key);
  vi.clearAllMocks();
});

describe('personal practice screens', () => {
  it('lets a guest check the fee but not use another session’s position', () => {
    const saved = initial(Date.now());
    localStorage.setItem(key, saved.raw!);
    const view = render(<TelegramPilot {...props} />);
    fireEvent.click(button('Мои операции'));
    expect(screen.getByText('Вход')).toBeVisible();
    view.rerender(<TelegramPilot {...props} connected={null} />);
    expect(screen.queryByText('Вход')).toBeNull();
    fireEvent.click(button('Рассчитать вход'));
    expect(screen.getByText(/Комиссия — 1,00 GRAM/)).toBeVisible();
    fireEvent.click(button('Подключить кошелёк'));
    expect(props.onConnect).toHaveBeenCalledOnce();
    expect(localStorage.getItem(key)).toBe(saved.raw);
  });
  it('cancels a partial sale with Telegram Back and invalidates the next stale quote', () => {
    vi.useFakeTimers();
    const saved = initial(Date.now());
    localStorage.setItem(key, saved.raw!);
    render(<TelegramPilot {...props} />);
    fireEvent.click(button('Моя позиция'));
    fireEvent.click(button('Забрать'));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '25' } });
    expect(button('Забрать 25%')).toBeVisible();
    act(() => bridge.back!());
    expect(screen.getByText('Сейчас можно забрать')).toBeVisible();
    fireEvent.click(button('Забрать'));
    expect(button('Забрать всё')).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(screen.queryByText('Забрать всё')).toBeNull();
    fireEvent.click(button('Обновить расчёт'));
    expect(button('Забрать всё')).toBeEnabled();
    expect(localStorage.getItem(key)).toBe(saved.raw);
  });
  it('does not silently move a pending entry across the round boundary', () => {
    vi.useFakeTimers();
    const at = Date.now() - BUY_WINDOW + 1000;
    const snapshot = initial(at);
    const { pool } = snapshot;
    const out = applyPilot(
      snapshot,
      { kind: 'sale', value: quote(pool, 'you', pool.shares.you, at) },
      at,
    );
    localStorage.setItem(key, out.raw!);
    render(<TelegramPilot {...props} />);
    fireEvent.click(button('Открыть позицию'));
    expect(button('Положить')).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Положить')).toBeNull();
    expect(button('Обновить расчёт')).toBeVisible();
    expect(localStorage.getItem(key)).toBe(out.raw);
  });
});
