import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  inspectCachedOfflineMedia,
  registerOfflineUpdateHandler,
  setOfflineSwState,
} from './lib/offlineAssets';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const updateSW = registerSW({
    immediate: true,
    onOfflineReady() {
      setOfflineSwState('ready');
      void inspectCachedOfflineMedia();
    },
    onNeedRefresh() {
      setOfflineSwState('update_available');
    },
    onRegisterError(err) {
      setOfflineSwState('error', err instanceof Error ? err.message : 'Service worker gagal didaftarkan.');
    },
  });
  registerOfflineUpdateHandler(updateSW);
  void inspectCachedOfflineMedia();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
