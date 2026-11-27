// Trợ lý AI. Hai bước bắt buộc:
//   1. action "estimate": ước tính chi phí tối đa (không gọi AI, không ghi gì).
//   2. action "run": người dùng đã xác nhận mức `confirmed_max_usd` → giữ chỗ ngân sách (ai.reserve, kiểm tra trong database)
//      → gọi nhà cung cấp → ghi chi phí thật (ai.finalize). AI tắt / hết ngân sách / vượt mức → từ chối, không phát sinh chi phí.
import { adminClient, handle, HttpError, json, userClient, whoami } from '../_shared/common.ts';
import { callAi, configuredProviders, estimateTokens, TASK_PROMPTS, type AiImage, type ChatMessage, type Provider } from '../_shared/ai.ts';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? '');
  const client = userClient(req);
  const me = await whoami(client);
  const fam = me.membership?.status === 'active' ? me.membership.family_id : null;
  if (!fam) throw new HttpError(403, 'Chưa thuộc gia đình nào');

  if (action === 'providers') return json({ configured: configuredProviders() });

  const task = String(body.task ?? 'chat');
  if (!(task in TASK_PROMPTS)) throw new HttpError(400, 'Nhiệm vụ không hợp lệ');
  const messages: ChatMessage[] = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
    .map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content ?? '').slice(0, 20000) }))
    .filter((m: ChatMessage) => m.content.trim());
  if (!messages.length || messages[messages.length - 1].role !== 'user') throw new HttpError(400, 'Chưa có câu hỏi');
  let image: AiImage | undefined;
  if (body.image) {
    const mime = String(body.image.mime ?? ''); const b64 = String(body.image.base64 ?? '');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new HttpError(400, 'Ảnh phải là JPG, PNG hoặc WebP');
    if (b64.length * 0.75 > MAX_IMAGE_BYTES) throw new HttpError(400, 'Ảnh lớn hơn 4 MB — hãy thu nhỏ');
    image = { mime, base64: b64 };
  }

  const { data: stRows, error: stErr } = await client.schema('ai').rpc('status', { p_family: fam });
  if (stErr) throw new HttpError(400, stErr.message);
  const st = (stRows as any[])[0];
  const inputTokens = estimateTokens(messages, task);
  const maxOut = Math.min(Number(body.max_output_tokens ?? st.max_output_tokens), st.max_output_tokens);
  const est = Math.round((((inputTokens + (image ? 1600 : 0)) * Number(st.price_in_per_mtok)) + maxOut * Number(st.price_out_per_mtok)) / 1e6 * 1e6) / 1e6;

  if (action === 'estimate') {
    return json({ can_use: st.can_use, reason: st.reason, provider: st.provider, model: st.model, input_tokens: inputTokens, max_output_tokens: maxOut,
      est_usd: est, est_vnd: Math.ceil(est * st.usd_vnd_rate), month_spent_usd: Number(st.month_spent_usd), monthly_budget_usd: Number(st.monthly_budget_usd),
      key_configured: st.provider !== 'none' ? configuredProviders()[st.provider as Provider] ?? false : false });
  }
  if (action !== 'run') throw new HttpError(400, 'Hành động không hợp lệ');
  const confirmed = Number(body.confirmed_max_usd);
  if (!(confirmed > 0)) throw new HttpError(400, 'Cần xác nhận chi phí trước khi chạy');

  const { data: resRows, error: resErr } = await client.schema('ai').rpc('reserve', {
    p_family: fam, p_purpose: task, p_input_tokens: inputTokens, p_max_output_tokens: maxOut, p_has_image: !!image, p_confirmed_max_usd: confirmed,
  });
  if (resErr) throw new HttpError(403, resErr.message);
  const r = (resRows as any[])[0];
  const admin = adminClient();
  try {
    const out = await callAi(r.provider as Provider, r.model, task, messages, maxOut, image);
    const { data: cost } = await admin.schema('ai').rpc('finalize', { p_usage: r.usage_id, p_input_tokens: out.input_tokens, p_output_tokens: out.output_tokens, p_ok: true });
    return json({ text: out.text, cost_usd: cost, input_tokens: out.input_tokens, output_tokens: out.output_tokens });
  } catch (e) {
    await admin.schema('ai').rpc('finalize', { p_usage: r.usage_id, p_input_tokens: 0, p_output_tokens: 0, p_ok: false, p_error: String((e as Error).message) });
    throw new HttpError(502, (e as Error).message);
  }
}));
