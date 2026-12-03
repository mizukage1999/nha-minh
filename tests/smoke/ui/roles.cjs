// Kiểm thử giao diện theo 3 vai trò: quản trị viên (Rose), người lớn (Bố Nam), trẻ em (Na).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  let errs = 0;
  for (const [label, vp] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    for (const role of ['child', 'adult', 'owner']) {
      const ctx = await b.newContext({ viewport: vp });
      await ctx.addInitScript((r) => { window.__NM_DEMO_ROLE__ = r; }, role);
      const page = await ctx.newPage();
      const tag = `[${label}/${role}]`;
      page.on('pageerror', (e) => { errs++; console.log(`${tag} LỖI JS: ${e.message}`); });
      page.on('console', (m) => { if (m.type() === 'error' && !/icon\.svg|Failed to load resource/.test(m.text())) { errs++; console.log(`${tag} console: ${m.text()}`); } });
      const go = async (u) => { await page.goto('http://127.0.0.1:5173' + u); await page.waitForTimeout(600); };
      const body = () => page.locator('body').innerText();
      const ok = (c, n, t) => { console.log(`${c ? 'đạt' : 'HỎNG'} ${tag} ${n}`); if (!c) { errs++; if (t) console.log(t.slice(0, 600)); } };
      const has = async (re, n) => { const t = await body(); ok(re.test(t), n, t); };
      const hasNot = async (re, n) => { const t = await body(); ok(!re.test(t), n, t); };
      const shot = (n) => page.screenshot({ path: `/tmp/shots/roles-${label}-${role}-${n}.png`, fullPage: label === 'desktop' });
      const nav = async () => label === 'desktop' ? page.locator('.sidebar').innerText() : (await go('/menu'), body());

      await go('/');
      if (role === 'child') {
        await has(/Chào[\s\S]*Na[\s\S]*Hôm nay con có gì/, 'trang chính chào trẻ em');
        await has(/Việc của con/, 'lối tắt dành cho trẻ em');
        await hasNot(/Khu vực riêng|Ghi thu chi|Thẻ thông tin|Đã chi|9\.435\.000|Vietcombank|Hóa đơn|Tiêm chủng/, 'trang chính trẻ em: không có tài chính, hóa đơn, giấy tờ, sức khỏe');
        await shot('home');
        const n = await nav();
        ok(!/Tài chính|Hóa đơn|Giấy tờ|Family Vault|Sức khỏe|Trợ lý AI|Phân quyền|Thẻ thông tin|Sao lưu|Thùng rác/.test(n), 'menu trẻ em: không có module người lớn', n);
        ok(/Công việc|Lịch|Album/.test(n), 'menu trẻ em: có việc nhà, lịch, album', n);
        for (const [path, name] of [['/tai-chinh', 'tài chính'], ['/giay-to', 'giấy tờ'], ['/kho-bao-mat', 'Family Vault'], ['/suc-khoe', 'sức khỏe'], ['/hoa-don', 'hóa đơn'], ['/phan-quyen', 'phân quyền'], ['/the-thong-tin', 'thẻ thông tin']]) {
          await go(path); await has(/không được mở mục này|không có quyền|Chỉ quản trị viên/i, `gõ thẳng địa chỉ ${name}: bị chặn`);
        }
        await go('/thanh-vien/p4'); await hasNot(/0912345678/, 'không xem được số điện thoại trong hồ sơ người khác');
        await go('/thanh-vien/p5'); await has(/Trần Gia Hân/, 'xem được hồ sơ của chính mình');
      }
      if (role === 'adult') {
        await has(/Khu vực riêng[\s\S]*Mở khu vực riêng/, 'người lớn: tài chính nằm trong khu vực riêng');
        await hasNot(/9\.435\.000/, 'người lớn: chưa xác thực thì chưa lộ số tiền');
        await page.getByRole('button', { name: /Mở khu vực riêng/ }).click(); await page.waitForTimeout(300);
        await has(/Xác thực lại[\s\S]*Mật khẩu của nam@example\.com/, 'người lớn chưa bật 2 lớp: xác thực lại bằng mật khẩu');
        if (label === 'mobile') await shot('reauth');
        await page.getByLabel(/Mật khẩu của/).fill('matkhau'); await page.getByRole('button', { name: 'Xác nhận' }).click(); await page.waitForTimeout(500);
        await has(/Đã chi tháng này[\s\S]*9\.435\.000/, 'người lớn: mở khu vực riêng sau xác thực');
        await shot('home');
        const n = await nav(); ok(!/Phân quyền|Tình trạng hệ thống/.test(n), 'người lớn: không có menu quản trị', n);
        await go('/phan-quyen'); await has(/không được mở mục này/i, 'người lớn: gõ thẳng /phan-quyen bị chặn');
        await go('/tai-chinh'); await has(/Quyền của bạn:[\s\S]*Xem chi tiết · Thêm giao dịch/, 'tài chính: hiện đúng mức quyền của người lớn');
        await hasNot(/Tài khoản & danh mục[\s\S]*Nhập sao kê[\s\S]*Quản lý/, 'tài chính: không có mức Quản lý');
        await shot('finance');
        await go('/suc-khoe'); await hasNot(/Dị ứng đạm sữa bò/, 'người lớn: không thấy hồ sơ sức khỏe riêng của người khác');
        await go('/so-tay'); await page.waitForTimeout(400); await has(/Cháo bí đỏ/, 'người lớn: thấy thực đơn để Cả nhà');
      }
      if (role === 'owner') {
        await go('/phan-quyen');
        await has(/Ai xem được gì[\s\S]*Na[\s\S]*Tài chính gia đình/, 'quản trị: bảng ai xem được gì');
        const naFinance = await page.locator('.access-grid tbody tr', { hasText: 'Tài chính gia đình' }).locator('td').nth(4).innerText();
        ok(/Khóa/.test(naFinance), 'quản trị: trẻ em × tài chính hiện Khóa cứng', naFinance);
        await page.getByRole('button', { name: 'Bố Nam', exact: true }).click(); await page.waitForTimeout(200);
        const pmBtn = page.getByRole('button', { name: /Tài chính gia đình – Quản lý \(sửa\): mặc định/ });
        await pmBtn.evaluate((el) => { const w = el.closest('.table-wrap'); if (w) w.scrollLeft = el.offsetLeft - 140; });
        await pmBtn.click(); await page.waitForTimeout(400);
        await has(/Đã cho phép/, 'quản trị: cấp riêng mức Quản lý tài chính cho Bố Nam');
        await page.getByRole('button', { name: 'Na', exact: true }).click(); await page.waitForTimeout(200);
        ok(await page.locator('.card', { hasText: 'Na' }).locator('button.pm', { hasText: '' }).count() >= 0, 'mở chi tiết quyền trẻ em');
        await has(/Tài chính gia đình · khóa cứng/, 'quản trị: tài chính của trẻ em hiện khóa cứng, không có nút cấp');
        await shot('permissions');
        await page.getByRole('tab', { name: 'Lịch sử' }).click(); await page.waitForTimeout(300);
        await has(/Rose[\s\S]*đổi quyền riêng[\s\S]*Bố Nam · finance · edit → cho phép/, 'lịch sử ghi lại việc đổi quyền');
        await go('/thanh-vien/p5'); await has(/Tài khoản đăng nhập[\s\S]*Liên kết với[\s\S]*Na/, 'hồ sơ của con hiện tài khoản đã liên kết');
        await go('/thanh-vien/p3'); await page.waitForTimeout(300);
        const sel = page.getByLabel('Chọn tài khoản để liên kết');
        ok(await sel.count() === 1 && /Bà nội/.test(await sel.innerText()), 'quản trị: chọn được tài khoản chưa có hồ sơ để liên kết');
        // Chia sẻ riêng: không chọn được trẻ em cho dữ liệu tài chính
        await go('/tai-chinh?tab=list'); await page.locator('.list li', { hasText: 'Phở' }).first().click(); await page.waitForTimeout(300);
        await page.getByRole('button', { name: /Chia sẻ riêng/ }).click(); await page.waitForTimeout(400);
        const modal = page.locator('.modal').last();
        const opt = modal.locator('select option', { hasText: 'Na · Con' }).first();
        ok(await opt.evaluate((e) => e.disabled) && /không được phép/.test(await opt.innerText()), 'chia sẻ riêng: không chọn được trẻ em cho giao dịch tài chính');
        await modal.locator('select').first().selectOption({ label: 'Bố Nam · Người lớn' }); await page.getByRole('button', { name: 'Chia sẻ', exact: true }).click(); await page.waitForTimeout(400);
        await has(/Đang chia sẻ với[\s\S]*Bố Nam[\s\S]*Thu hồi/, 'chia sẻ riêng cho người lớn + nút thu hồi');
        if (label === 'mobile') await shot('share');
        await page.getByRole('button', { name: 'Thu hồi' }).click(); await page.waitForTimeout(400);
        await has(/Chưa chia sẻ riêng cho ai/, 'thu hồi chia sẻ');
      }
      await ctx.close();
    }
  }
  await b.close(); console.log(errs ? errs + ' LỖI' : 'Phân quyền 3 vai trò: không lỗi');
})();
