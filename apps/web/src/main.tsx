import { Buffer } from 'buffer';

import controlStylesUrl from './control/control.css?url';
import landingStylesUrl from './landing/landing.css?url';
import miniAppStylesUrl from './styles.css?url';
import pixelStylesUrl from './features/pixels/pixels.css?url';
import { resolveWebSurface } from './surface';
import { loadTelegramSdk, prepareTelegramPresentation, setTelegramShell } from './telegram';

globalThis.Buffer = Buffer;

function loadStylesheet(href: string, surface: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.loopStylesheet = surface;
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener(
      'error',
      () => reject(new Error(`Failed to load ${surface} stylesheet`)),
      { once: true },
    );
    document.head.append(link);
  });
}

const surface = resolveWebSurface({
  pathname: window.location.pathname,
  search: window.location.search,
  hash: window.location.hash,
  telegramInitData: window.Telegram?.WebApp?.initData,
  mockTelegram: import.meta.env.VITE_MOCK_TELEGRAM === 'true',
});

if (surface === 'control') {
  void loadStylesheet(controlStylesUrl, surface).then(() => import('./control/bootstrap'));
} else if (surface === 'mini-app') {
  setTelegramShell('launch');
  prepareTelegramPresentation();
  void loadTelegramSdk().then(prepareTelegramPresentation);
  const splash = document.createElement('main');
  splash.className = 'loader s2-loading';
  splash.setAttribute('role', 'status');
  splash.setAttribute('aria-label', 'LOOP загружается');
  const brand = document.createElement('strong');
  brand.textContent = 'LOOP';
  splash.append(brand);
  document.getElementById('root')?.replaceChildren(splash);
  void Promise.all([
    loadStylesheet(miniAppStylesUrl, surface),
    loadStylesheet(pixelStylesUrl, 'mini-app-pixels').then(
      () => {
        document.documentElement.dataset.loopPixelStyles = 'ready';
      },
      () => {
        document.documentElement.dataset.loopPixelStyles = 'unavailable';
      },
    ),
  ])
    .then(() => import('./bootstrap'))
    .catch(() => {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Не удалось открыть LOOP · Повторить';
      retry.onclick = () => window.location.reload();
      splash.replaceChildren(retry);
    });
} else {
  void loadStylesheet(landingStylesUrl, surface).then(() => import('./landing/bootstrap'));
}
