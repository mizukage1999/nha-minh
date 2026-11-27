// Bản xem thử trên claude.ai: chạy giao diện thật với dữ liệu mẫu trong bộ nhớ (không có máy chủ, không lưu gì).
window.history.replaceState(null, '', '/');
const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.innerHTML = '<b>Bản xem thử</b> · dữ liệu mẫu, tải lại là về ban đầu';
document.body.prepend(bar);
import('../../src/main');
