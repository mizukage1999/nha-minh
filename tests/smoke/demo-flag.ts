// Chạy trước mọi mã khác của bản xem thử.
const W = window as unknown as { __NM_MEMORY_ROUTER__: boolean; __NM_SWITCH_ROLE__?: (r: string) => void; __NM_NAV__?: (to: string) => void; __NM_DEMO_ROLE__?: string };
W.__NM_MEMORY_ROUTER__ = true;
const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.innerHTML = '<b>Bản xem thử</b> · dữ liệu mẫu, tải lại là về ban đầu <span class="demo-roles">Xem như: '
  + [['owner', 'Quản trị'], ['adult', 'Người lớn'], ['child', 'Trẻ em']].map(([k, l]) => `<button data-role="${k}"${k === (W.__NM_DEMO_ROLE__ ?? 'owner') ? ' class="on"' : ''}>${l}</button>`).join('') + '</span>';
bar.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-role]') as HTMLButtonElement | null;
  if (!b) return;
  bar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  W.__NM_SWITCH_ROLE__?.(b.dataset.role!);
  W.__NM_NAV__?.('/');
});
const css = document.createElement('style');
css.textContent = `.demo-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:7px 12px;background:#2B2A26;color:#F2ECE2;font:13px/1.4 system-ui,sans-serif}
.demo-roles{margin-left:auto;display:inline-flex;align-items:center;gap:4px}
.demo-roles button{font:inherit;border:1px solid #57534B;background:transparent;color:#F2ECE2;border-radius:999px;padding:3px 10px;cursor:pointer}
.demo-roles button.on{background:#D8B878;border-color:#D8B878;color:#2B2A26;font-weight:700}`;
document.head.appendChild(css);
document.body.prepend(bar);
export {};
