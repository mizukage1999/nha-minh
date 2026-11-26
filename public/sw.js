// Service worker của NHÀ MÌNH.
// - Lưu sẵn khung ứng dụng (HTML/JS/CSS/icon) để mở được khi mất mạng và cài như ứng dụng.
// - KHÔNG BAO GIỜ lưu dữ liệu gia đình hay phản hồi từ Supabase vào bộ nhớ đệm.
const VERSION = 'nha-minh-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;             // Supabase & dịch vụ ngoài: đi thẳng mạng

  if (req.mode === 'navigate') {                                // Trang: mạng trước, mất mạng thì dùng khung đã lưu
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put('/', copy));
        return res;
      }).catch(() => caches.match('/')),
    );
    return;
  }
  if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname)) {   // Tệp tĩnh có mã băm: lưu đệm
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
