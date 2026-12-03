const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }); let errs = 0;
 for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  const ctx = await b.newContext({ viewport: vp }); const page = await ctx.newPage();
  page.on('pageerror', (e) => { errs++; console.log('LỖI', e.message); });
  const ok = (c, n) => { console.log(`${c ? 'đạt' : 'HỎNG'} [${vp.width}] ${n}`); if (!c) errs++; };
  await page.goto('http://127.0.0.1:5173/hop-thu'); await page.waitForTimeout(700);
  const card = page.locator('.tx-confirm').first();
  ok(await card.count() > 0, 'tin MoMo hiện thẻ xác nhận');
  const t = await card.innerText();
  ok(/Khoản chi 59\.000/.test(t) && /MoMo/.test(t), 'đọc đúng: chi 59.000 đ từ MoMo');
  ok((await card.getByLabel('Số tiền').inputValue()) === '59000' && /Highlands Coffee/.test(await card.locator('input').last().inputValue()), 'điền sẵn số tiền và nơi thanh toán');
  if (vp.width < 600) await page.screenshot({ path: '/tmp/shots/tx-confirm-mobile.png' });
  await card.getByRole('button', { name: /Đúng, ghi vào/ }).click(); await page.waitForTimeout(600);
  ok(/Đã ghi khoản chi/.test(await page.locator('body').innerText()), 'bấm ✓ thì ghi vào tài chính');
  await page.goto('http://127.0.0.1:5173/hop-thu'); await page.waitForTimeout(700);
  ok(await page.locator('.inbox-card', { hasText: 'họp phụ huynh' }).locator('.tx-confirm').count() === 0, 'tin thường không hiện thẻ thu chi');
  ok(await page.locator('.inbox-card', { hasText: 'Tiền điện tháng 11' }).locator('.tx-confirm').count() === 0, 'nhắc hóa đơn (chưa trả) không bị ghi nhầm thành khoản chi');
  await ctx.close();
 }
 await b.close(); console.log(errs ? errs + ' LỖI' : 'Đọc tin MoMo/ngân hàng: không lỗi'); })();
