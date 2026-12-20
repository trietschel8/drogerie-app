import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { migrateSettings } from './db';

registerSW({ immediate: true });
migrateSettings().catch(() => {});
// Daten vor automatischem Löschen durch den Browser schützen
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
