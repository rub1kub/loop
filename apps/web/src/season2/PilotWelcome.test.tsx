import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PilotWelcome, tourKey } from './PilotWelcome';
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
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Дальше' }));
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
  localStorage.setItem(tourKey('qa'), '4');
  const p = props();
  p.connect.mockRejectedValueOnce(Error());
  const app = render(<PilotWelcome {...p} />);
  fireEvent.click(screen.getByText('Gram Wallet в Telegram'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByText('Пока без кошелька'));
  expect(p.finish).toHaveBeenCalledOnce();
  app.unmount();
  render(<PilotWelcome {...p} replay />);
  expect(screen.getByText('Это LOOP')).toBeTruthy();
});
