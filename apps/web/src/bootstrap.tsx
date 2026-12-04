import { TonConnectUIProvider } from '@tonconnect/ui-react';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';

const manifestUrl =
  import.meta.env.VITE_TONCONNECT_MANIFEST_URL ??
  `${window.location.origin}/tonconnect-manifest.json`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TonConnectUIProvider
      manifestUrl={manifestUrl}
      actionsConfiguration={{ twaReturnUrl: 'https://t.me/getloopbot?startapp' }}
    >
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </TonConnectUIProvider>
  </StrictMode>,
);
