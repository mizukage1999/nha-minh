// Chạy trước mọi mã khác của bản xem thử.
(window as unknown as { __NM_MEMORY_ROUTER__: boolean }).__NM_MEMORY_ROUTER__ = true;
const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.innerHTML = '<b>Bản xem thử</b> · dữ liệu mẫu, tải lại là về ban đầu';
document.body.prepend(bar);
export {};
