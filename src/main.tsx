import { applyPalette } from './lib/palette';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

applyPalette();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// PWA: đăng ký service worker (chỉ bản build, tránh lưu đệm khi đang phát triển).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
