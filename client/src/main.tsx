import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { A11yProvider } from './a11y';
import './theme.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <A11yProvider>
      <App />
    </A11yProvider>
  </StrictMode>,
);

// Register the SW only in production builds, so dev HMR is never served from cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('[sw] registration failed', err));
  });
} else if ('serviceWorker' in navigator) {
  // In dev, a worker left over from an earlier production preview on the same port would keep serving the old build.
  void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
}
