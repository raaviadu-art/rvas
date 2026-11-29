import './polyfills';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline service worker when supported (HTTP/HTTPS PWA on Android 8.1+)
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true);
      },
    });
  } catch {
    // Ignore SW registration errors in restricted WebViews
  }
}

createRoot(document.getElementById('root')!).render(<App />);
