// Kiểm thử bộ chuyển nhà cung cấp AI với máy chủ giả (không gọi mạng, không tốn phí).
// Chạy: npx esbuild supabase/functions/_shared/ai.ts --format=esm --outfile=/tmp/ai.mjs && node tests/functions/ai-adapter.mjs /tmp/ai.mjs
globalThis.Deno = { env: { get: (k) => ({ AI_OPENAI_API_KEY: 'sk-test-1234567890', AI_ANTHROPIC_API_KEY: 'ak-test-1234567890', AI_GEMINI_API_KEY: 'g-test-1234567890' })[k] } };
const seen = [];
globalThis.fetch = async (url, init) => { const body = JSON.parse(init.body); seen.push({ url, headers: init.headers, body });
  const r = url.includes('openai') ? { choices: [{ message: { content: 'xin chào' } }], usage: { prompt_tokens: 11, completion_tokens: 3 } }
    : url.includes('anthropic') ? { content: [{ type: 'text', text: 'xin chào' }], usage: { input_tokens: 12, output_tokens: 4 } }
    : { candidates: [{ content: { parts: [{ text: 'xin chào' }] } }], usageMetadata: { promptTokenCount: 13, candidatesTokenCount: 5 } };
  return new Response(JSON.stringify(r), { status: 200 }); };
const { callAi, estimateTokens, configuredProviders } = await import(process.argv[2]);
let fails = 0; const ok = (c, m) => { console.log((c ? 'đạt: ' : 'HỎNG: ') + m); if (!c) fails++; };
const msgs = [{ role: 'user', content: 'Đọc hóa đơn' }]; const img = { mime: 'image/jpeg', base64: 'AAAA' };
const o = await callAi('openai', 'm1', 'receipt', msgs, 100, img);
ok(o.input_tokens === 11 && o.output_tokens === 3 && o.text === 'xin chào', 'OpenAI: đọc token & nội dung');
ok(seen[0].body.messages[0].role === 'system' && seen[0].body.messages[1].content[1].type === 'image_url' && seen[0].headers.authorization === 'Bearer sk-test-1234567890', 'OpenAI: gửi ảnh + khóa đúng chỗ');
const a = await callAi('anthropic', 'm2', 'chat', msgs, 100);
ok(a.input_tokens === 12 && seen[1].body.system.includes('KHÔNG chẩn đoán') && seen[1].headers['x-api-key'], 'Anthropic: system prompt an toàn + token');
const g = await callAi('gemini', 'm3', 'chat', msgs, 100, img);
ok(g.output_tokens === 5 && seen[2].headers['x-goog-api-key'] && !seen[2].url.includes('key=') && seen[2].body.contents[0].parts[0].inline_data, 'Gemini: khóa ở header (không lộ trên URL) + ảnh');
ok(estimateTokens(msgs, 'chat') > 100, 'ước lượng token gồm cả system prompt');
ok(configuredProviders().openai === true, 'nhận biết khóa đã cấu hình');
console.log(fails ? `${fails} HỎNG` : 'Bộ chuyển AI: đạt hết'); if (fails) process.exit(1);
