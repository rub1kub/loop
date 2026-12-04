import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PilotWelcome, tourKey, tourProgress } from './PilotWelcome';
const props = () => ({
  id: 'qa',
  replay: false,
  verified: false,
  waiting: false,
  error: null,
  connect: vi.fn(async () => {}),
  finish: vi.fn(),
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
it('explains the two different stakes before opening either wallet, and waits for verification', async () => {
  const p = props();
  const app = render(<PilotWelcome {...p} />);
  expect(screen.queryByText('Gram Wallet в Telegram')).toBeNull();
  expect(screen.getByText(/тренировка без денег/i)).toBeVisible();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }));
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  expect(screen.queryByText(/настоящие GRAM|пропустить|2 из 3/i)).toBeNull();
  expect(screen.getByText(/из своих кошельков/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gram Wallet в Telegram' }));
  await waitFor(() => expect(p.connect).toHaveBeenCalledWith(true));
  await waitFor(() => expect(screen.getByText('Другой кошелёк')).not.toBeDisabled());
  fireEvent.click(screen.getByText('Другой кошелёк'));
  expect(p.connect).toHaveBeenLastCalledWith(false);
  expect(p.finish).not.toHaveBeenCalled();
  app.unmount();
  render(<PilotWelcome {...p} verified />);
  fireEvent.click(screen.getByText('Войти в LOOP'));
  expect(p.finish).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(tourKey('qa'))).toBe('done');
});
it('allows retry or skipping after cancellation and replays from the beginning', async () => {
  localStorage.setItem('loop:s2:welcome:1:qa', '4');
  const p = props();
  p.connect.mockRejectedValueOnce(Error());
  const app = render(<PilotWelcome {...p} />);
  fireEvent.click(screen.getByText('Gram Wallet в Telegram'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByText('Войти без кошелька'));
  expect(p.finish).toHaveBeenCalledOnce();
  app.unmount();
  render(<PilotWelcome {...p} replay />);
  expect(screen.getByRole('heading', { name: 'Пирамида' })).toBeVisible();
});
it('allows entry without connecting from the wallet step and remembers old and new completions', () => {
  localStorage.setItem('loop:s2:welcome:1:returning', 'done');
  expect(tourProgress('returning')).toBe('done');
  const p = props();
  render(<PilotWelcome {...p} />);
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }));
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }));
  fireEvent.click(screen.getByRole('button', { name: 'Войти без кошелька' }));
  expect(tourProgress('qa')).toBe('done');
  expect(p.finish).toHaveBeenCalledOnce();
  expect(p.connect).not.toHaveBeenCalled();
});
