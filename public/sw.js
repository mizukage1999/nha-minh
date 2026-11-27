// Service worker của NHÀ MÌNH.
// - Lưu sẵn khung ứng dụng (HTML/JS/CSS/icon) để mở được khi mất mạng và cài như ứng dụng.
// - KHÔNG BAO GIỜ lưu dữ liệu gia đình hay phản hồi từ Supabase vào bộ nhớ đệm.
const VERSION = 'nha-minh-v3';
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

// ---------- Nhận nội dung "Chia sẻ → Nhà Mình" từ ứng dụng khác (Giai đoạn 5) ----------
// Chỉ cất tạm trên máy (Cache "nm-share") rồi mở trang Inbox; trang Inbox đọc xong sẽ xóa. Không gửi đi đâu khi chưa bấm Thêm.
async function receiveShare(req) {
  const fd = await req.formData();
  const c = await caches.open('nm-share');
  const files = fd.getAll('files').filter((f) => f && typeof f === 'object' && f.size > 0 && f.size <= 50 * 1024 * 1024).slice(0, 10);
  await Promise.all(files.map((f, i) => c.put(`/__share/file/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream' } }))));
  await c.put('/__share/meta', new Response(JSON.stringify({
    title: String(fd.get('title') || '').slice(0, 300), text: String(fd.get('text') || '').slice(0, 5000), url: String(fd.get('url') || '').slice(0, 2000),
    files: files.map((f) => ({ name: f.name || 'tep', type: f.type || 'application/octet-stream' })),
  }), { headers: { 'content-type': 'application/json' } }));
  return Response.redirect('/hop-thu?chia-se=1', 303);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method === 'POST' && new URL(req.url).pathname === '/chia-se') { event.respondWith(receiveShare(req)); return; }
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

// ---------- Thông báo đẩy (Giai đoạn 2) ----------
// Nội dung đẩy chỉ gồm tiêu đề ngắn + đường dẫn; không chứa dữ liệu nhạy cảm.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data && event.data.text() }; }
  const title = data.title || 'Nhà Mình';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || undefined,
    data: { link: data.link || '/thong-bao' },
    lang: 'vi',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/thong-bao';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) { c.navigate(link); return c.focus(); }
    }
    return self.clients.openWindow(link);
  }));
});
