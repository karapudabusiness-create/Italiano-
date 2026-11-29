import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { initAuth } from './lib/store';
import { registerSW } from 'virtual:pwa-register';
import { inject } from '@vercel/analytics';

// Vercel Analytics tylko na adresie z Vercela (nie w testach ani w podglądzie lokalnym)
if (location.hostname.endsWith('.vercel.app')) inject();

// Aktualizacje: nowa wersja instaluje się w tle i przeładowuje aplikację.
// Na telefonie aplikacja długo siedzi w pamięci, więc sprawdzamy nowe wersje przy każdym powrocie i co godzinę.
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => void reg.update().catch(() => {});
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  },
  onNeedRefresh() {
    void updateSW(true);
  },
});

void initAuth();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
