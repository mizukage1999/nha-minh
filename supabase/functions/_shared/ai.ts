// Bộ chuyển nhà cung cấp AI — đổi nhà cung cấp chỉ cần đổi cấu hình, không đổi mã giao diện.
// Khóa API đọc từ Edge Function Secrets: AI_OPENAI_API_KEY, AI_ANTHROPIC_API_KEY, AI_GEMINI_API_KEY.

export type Provider = 'openai' | 'anthropic' | 'gemini';
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface AiImage { mime: string; base64: string }
export interface AiResult { text: string; input_tokens: number; output_tokens: number }

const KEY_ENV: Record<Provider, string> = { openai: 'AI_OPENAI_API_KEY', anthropic: 'AI_ANTHROPIC_API_KEY', gemini: 'AI_GEMINI_API_KEY' };
export const providerKey = (p: Provider) => Deno.env.get(KEY_ENV[p]) ?? '';
export const configuredProviders = () => Object.fromEntries((Object.keys(KEY_ENV) as Provider[]).map((p) => [p, providerKey(p).length > 10]));

export const SYSTEM_PROMPT = `Bạn là trợ lý của ứng dụng gia đình "Nhà Mình". Trả lời bằng tiếng Việt, ngắn gọn, thân thiện.
Quy tắc bắt buộc:
- Chỉ dựa trên thông tin người dùng gửi kèm trong tin nhắn; không bịa số liệu. Không biết thì nói không biết.
- Về sức khỏe: KHÔNG chẩn đoán bệnh, KHÔNG kê đơn, KHÔNG đề xuất hay thay đổi liều thuốc. Chỉ đưa thông tin chung và khuyên hỏi bác sĩ / dược sĩ; dấu hiệu nguy hiểm → khuyên đi cấp cứu hoặc gọi 115.
- Về tiền bạc: không khuyên mua bán chứng khoán, tiền số; không yêu cầu hay ghi lại mật khẩu, mã PIN, OTP.
- Không tự thực hiện thao tác gì trong ứng dụng; chỉ gợi ý để người dùng tự bấm.`;

export const TASK_PROMPTS: Record<string, string> = {
  chat: '',
  receipt: 'Đọc ảnh hóa đơn / biên lai. Chỉ trả về JSON hợp lệ, không giải thích: {"amount": số tiền tổng (đồng, số nguyên) hoặc null, "date": "YYYY-MM-DD" hoặc null, "merchant": tên cửa hàng hoặc null, "category_hint": một trong ["an_uong","di_cho","dien_nuoc","con_cai","suc_khoe","mua_sam","khac"], "items": [tên món chính, tối đa 10]}. Không chắc thì để null.',
  classify: 'Phân loại mục ghi chú gia đình. Chỉ trả về JSON: {"kind": một trong ["viec","lich","chi_tieu","hoa_don","giay_to","suc_khoe","ghi_chu","mua_sam"], "title": tiêu đề ngắn ≤ 80 ký tự, "date": "YYYY-MM-DD" hoặc null, "amount": số tiền (đồng) hoặc null}.',
  summary: 'Tóm tắt tình hình thu chi từ số liệu tổng hợp được gửi kèm (đã là số tổng, không có giao dịch chi tiết): 3–5 gạch đầu dòng nhận xét + 2–3 gợi ý tiết kiệm thực tế. Không bịa thêm số.',
  menu: 'Gợi ý thực đơn 7 ngày (sáng, trưa, tối) ưu tiên dùng các món trong danh sách công thức gửi kèm, cân đối, dễ nấu. Trình bày dạng bảng ngắn.',
};

/** Ước lượng token (thận trọng cho tiếng Việt: ~1 token / 3 ký tự) — dùng để giữ chỗ chi phí tối đa. */
export function estimateTokens(messages: ChatMessage[], task: string): number {
  const chars = SYSTEM_PROMPT.length + (TASK_PROMPTS[task] ?? '').length + messages.reduce((s, m) => s + m.content.length + 8, 0);
  return Math.ceil(chars / 3) + 20;
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60_000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Nhà cung cấp AI báo lỗi ${r.status}: ${String(j?.error?.message ?? j?.error ?? '').slice(0, 200)}`);
    return j;
  } finally { clearTimeout(t); }
}

export async function callAi(provider: Provider, model: string, task: string, messages: ChatMessage[], maxTokens: number, image?: AiImage): Promise<AiResult> {
  const key = providerKey(provider);
  if (!key) throw new Error(`Chưa cấu hình khóa API cho ${provider} (Edge Function Secrets: ${KEY_ENV[provider]})`);
  const system = SYSTEM_PROMPT + (TASK_PROMPTS[task] ? '\n\nNhiệm vụ: ' + TASK_PROMPTS[task] : '');
  const last = messages.length - 1;
  if (provider === 'openai') {
    const msgs = [{ role: 'system', content: system }, ...messages.map((m, i) => (i === last && image && m.role === 'user'
      ? { role: 'user', content: [{ type: 'text', text: m.content }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }] }
      : m))];
    const j = await post('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { model, messages: msgs, max_completion_tokens: maxTokens });
    return { text: j.choices?.[0]?.message?.content ?? '', input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 };
  }
  if (provider === 'anthropic') {
    const msgs = messages.map((m, i) => (i === last && image && m.role === 'user'
      ? { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.base64 } }, { type: 'text', text: m.content }] }
      : m));
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, { model, system, messages: msgs, max_tokens: maxTokens });
    return { text: (j.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n'), input_tokens: j.usage?.input_tokens ?? 0, output_tokens: j.usage?.output_tokens ?? 0 };
  }
  const contents = messages.map((m, i) => ({ role: m.role === 'assistant' ? 'model' : 'user',
    parts: [...(i === last && image ? [{ inline_data: { mime_type: image.mime, data: image.base64 } }] : []), { text: m.content }] }));
  const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key },
    { system_instruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: maxTokens } });
  return { text: (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join(''),
    input_tokens: j.usageMetadata?.promptTokenCount ?? 0, output_tokens: j.usageMetadata?.candidatesTokenCount ?? 0 };
}
