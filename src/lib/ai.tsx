// Gọi Trợ lý AI qua Edge Function "ai-assist". Luôn 2 bước: ước tính → người dùng xác nhận chi phí → chạy.
import { useState } from 'react';
import { supabase } from './supabase';
import { Modal, Spinner } from '../ui/kit';

export interface AiMessage { role: 'user' | 'assistant'; content: string }
export interface AiRequest { task: 'chat' | 'receipt' | 'classify' | 'summary' | 'menu'; messages: AiMessage[]; image?: { mime: string; base64: string }; max_output_tokens?: number }
export interface AiEstimate { can_use: boolean; reason: string | null; provider: string; model: string; input_tokens: number; max_output_tokens: number;
  est_usd: number; est_vnd: number; month_spent_usd: number; monthly_budget_usd: number; key_configured: boolean }
export interface AiRun { text: string; cost_usd: number; input_tokens: number; output_tokens: number }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ai-assist', { body });
  if (error) {
    let msg = error.message;
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* giữ thông báo gốc */ }
    throw new Error(msg);
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T;
}
export const aiEstimate = (r: AiRequest) => call<AiEstimate>({ action: 'estimate', ...r });
export const aiRun = (r: AiRequest, confirmedMaxUsd: number) => call<AiRun>({ action: 'run', ...r, confirmed_max_usd: confirmedMaxUsd });
export const aiProviders = () => call<{ configured: Record<string, boolean> }>({ action: 'providers' });

export const fmtUsd = (n: number) => (n < 0.01 ? n.toFixed(4) : n.toFixed(2)) + ' USD';

/** Hộp xác nhận chi phí. Không bấm "Đồng ý" thì không có gì được gửi tới nhà cung cấp AI. */
export function useAiConfirm() {
  const [pending, setPending] = useState<{ req: AiRequest; est: AiEstimate; resolve: (r: AiRun | null) => void; reject: (e: unknown) => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const ask = async (req: AiRequest): Promise<AiRun | null> => {
    const est = await aiEstimate(req);
    if (!est.can_use) throw new Error(est.reason ?? 'Chưa dùng được Trợ lý AI');
    if (!est.key_configured) throw new Error('Chủ hệ thống chưa nhập khóa API của nhà cung cấp AI (Edge Function Secrets).');
    return new Promise((resolve, reject) => setPending({ req, est, resolve, reject }));
  };
  const dialog = pending && (
    <Modal title="Xác nhận chi phí AI" onClose={() => { if (!busy) { pending.resolve(null); setPending(null); } }}>
      <div className="stack">
        <p>Yêu cầu này gửi tới <b>{pending.est.provider}</b> · {pending.est.model}{pending.req.image ? ' (kèm 1 ảnh)' : ''}.</p>
        <div className="kv"><dt>Chi phí tối đa</dt><dd><b>{fmtUsd(pending.est.est_usd)}</b> (≈ {pending.est.est_vnd.toLocaleString('vi-VN')} đ)</dd>
          <dt>Đã dùng tháng này</dt><dd>{fmtUsd(pending.est.month_spent_usd)} / {fmtUsd(pending.est.monthly_budget_usd)}</dd></div>
        <p className="faint">Thường thấp hơn mức tối đa; chỉ tính theo số token thật. Nội dung bạn gửi sẽ được nhà cung cấp AI xử lý theo điều khoản của họ.</p>
        <div className="form-actions">
          <button className="btn secondary" disabled={busy} onClick={() => { pending.resolve(null); setPending(null); }}>Không, hủy</button>
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try { pending.resolve(await aiRun(pending.req, pending.est.est_usd)); } catch (e) { pending.reject(e); } finally { setBusy(false); setPending(null); }
          }}>{busy ? <><Spinner /> Đang hỏi AI…</> : 'Đồng ý, gửi'}</button>
        </div>
      </div>
    </Modal>
  );
  return { ask, dialog };
}

/** Thu nhỏ ảnh về JPEG ≤ 1600px để gửi AI (đỡ tốn token, nhanh hơn). */
export async function imageForAi(blob: Blob): Promise<{ mime: string; base64: string }> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const out: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không đọc được ảnh'))), 'image/jpeg', 0.85));
  const bytes = new Uint8Array(await out.arrayBuffer()); let s = ''; for (const x of bytes) s += String.fromCharCode(x);
  return { mime: 'image/jpeg', base64: btoa(s) };
}

/** Lấy JSON đầu tiên trong câu trả lời của AI (AI đôi khi bọc trong ```json). */
export function parseAiJson<T>(text: string): T | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
