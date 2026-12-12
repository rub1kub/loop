import { expect, test } from '@playwright/test';

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [430, 960],
  [1280, 850],
]) {
  test(`public S2: five stable tabs at ${width}×${height}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: width === 320 ? 'reduce' : 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?screen=personal-pilot');
    const next = page.getByRole('button', { name: 'Дальше', exact: true });
    await next.click();
    await next.click();
    await page.getByRole('button', { name: 'Войти без кошелька' }).click();
    const shell = page.locator('.app-shell');
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    const canvas = page.getByRole('button', { name: 'Открыть полотно' });
    const tabs = {
      bank: 'Пирамида',
      duel: 'Дуэли',
      rating: 'Рейтинг',
      teams: 'Команды',
      profile: 'Профиль',
    };
    for (const [id, label] of Object.entries(tabs)) {
      const tab = nav.getByRole('button', { name: label, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-current', 'page');
      await expect(shell).toHaveAttribute('data-pilot-world', id);
      await expect(shell.locator('.screen').first()).toBeVisible();
      await expect(shell.locator('.loop-actor')).toHaveCount(0);
      await expect(shell.getByText(/^сезон\s*[·:]/i)).toHaveCount(0);
      if (id !== 'profile') await expect(canvas).toHaveCount(0);
      const fits = await nav.evaluate((bar) => {
        const bounds = bar.getBoundingClientRect();
        return (
          Math.abs(bounds.bottom - innerHeight) <= 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          Array.from(bar.querySelectorAll('button')).every((button) => {
            const slot = button.getBoundingClientRect();
            const text = button.querySelector('span')!.getBoundingClientRect();
            return (
              text.left >= slot.left - 1 &&
              text.right <= slot.right + 1 &&
              text.bottom <= bounds.bottom &&
              text.top >= bounds.top
            );
          })
        );
      });
      expect(fits, id).toBe(true);
      if (id === 'bank' || id === 'profile') {
        await page.screenshot({ path: testInfo.outputPath(id + '.png'), animations: 'disabled' });
      }
    }
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(
      44,
    );
    await canvas.click();
    await page.getByRole('button', { name: 'Закрыть полотно' }).click();
    await expect(canvas).toBeVisible();
    await expect(shell).toHaveAttribute('data-pilot-world', 'profile');
    await page.getByText('Кошелёк и история', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'Позиция BANK' })).toContainText(
      'Собрано частично',
    );
    await expect(page.getByRole('link', { name: /BANK .*позиция/ })).toHaveAttribute(
      'href',
      /\/transaction\/demo-bank-funding$/,
    );
    await expect(shell.getByText(/PLUSH BRICK|PBRICK|dTrade|RedoTrade/i)).toHaveCount(0);
    await page.reload();
    await expect(nav.getByRole('button', { name: 'Пирамида' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Дальше', exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
