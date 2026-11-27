// MODULE 18 — Trợ lý AI: TẮT mặc định; chỉ chủ hệ thống bật, chọn nhà cung cấp, nhập giá & ngân sách.
// Mỗi câu hỏi phải bấm xác nhận chi phí ước tính. Trợ lý chỉ thấy đúng những gì bạn gửi kèm — không tự đọc dữ liệu gia đình.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { aiProviders, fmtUsd, useAiConfirm, type AiMessage } from '../lib/ai';
import { unwrap } from '../lib/errors';
import { fmtDateTime, todayVN } from '../lib/format';
import { monthEnd, monthStart, vnd } from '../lib/money';
import { useSpeech } from '../lib/speech';
import { ai, finance, notebook } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';

interface Status { enabled: boolean; provider: string; model: string; can_use: boolean; reason: string | null; month_spent_usd: number; monthly_budget_usd: number;
  per_request_max_usd: number; my_requests_today: number; daily_requests_per_user: number; allow_images: boolean; price_in_per_mtok: number; price_out_per_mtok: number;
  max_output_tokens: number; usd_vnd_rate: number; allowed_roles: string[] }
const PROVIDERS: [string, string, string][] = [['openai', 'OpenAI', 'AI_OPENAI_API_KEY'], ['anthropic', 'Anthropic (Claude)', 'AI_ANTHROPIC_API_KEY'], ['gemini', 'Google Gemini', 'AI_GEMINI_API_KEY']];

export function AssistantPage() {
  const perms = usePerms();
  const st = useLoad(async () => (await unwrap(ai().rpc('status', { p_family: perms.familyId })) as Status[])[0], [perms.familyId]);
  if (!perms.can('assistant') && !perms.isOwner) return <Empty icon="🔒">Bạn chưa được cấp quyền dùng Trợ lý AI.</Empty>;
  if (st.loading) return <Loading />;
  if (st.error) return <ErrorBox error={st.error} onRetry={st.reload} />;
  const s = st.data!;
  const pct = s.monthly_budget_usd > 0 ? Math.min(100, (Number(s.month_spent_usd) / Number(s.monthly_budget_usd)) * 100) : 0;
  return (
    <div>
      <PageHead title="Trợ lý AI" sub="Tắt mặc định. Mỗi lần hỏi đều hiện chi phí ước tính để bạn đồng ý trước — không bao giờ tự phát sinh chi phí." />
      <div className="card">
        <div className="row">
          <Badge tone={s.enabled ? 'green' : undefined}>{s.enabled ? 'Đang bật' : 'Đang tắt'}</Badge>
          {s.enabled && <span className="faint">{PROVIDERS.find(([k]) => k === s.provider)?.[1]} · {s.model}</span>}
          <span className="spacer" />
          {s.enabled && <span className="faint">Hôm nay bạn dùng {s.my_requests_today}/{s.daily_requests_per_user} lượt</span>}
        </div>
        {s.enabled && <>
          <div className="bar" style={{ marginTop: 10 }}><div style={{ width: `${pct}%`, background: pct >= 80 ? 'var(--red)' : undefined }} /></div>
          <span className="faint">Tháng này: {fmtUsd(Number(s.month_spent_usd))} / {fmtUsd(Number(s.monthly_budget_usd))} (≈ {Math.round(Number(s.month_spent_usd) * s.usd_vnd_rate).toLocaleString('vi-VN')} / {Math.round(Number(s.monthly_budget_usd) * s.usd_vnd_rate).toLocaleString('vi-VN')} đ)</span>
        </>}
        {!s.can_use && <p className="faint" style={{ marginBottom: 0 }}>ℹ️ {s.reason}{!s.enabled && !perms.isOwner ? ' — chỉ chủ hệ thống bật được.' : ''}</p>}
      </div>
      {perms.isOwner && <AiSettings s={s} onSaved={st.reload} />}
      {s.can_use && <Chat onUsed={st.reload} />}
      {s.enabled && <Usage />}
    </div>
  );
}

function AiSettings({ s, onSaved }: { s: Status; onSaved: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [open, setOpen] = useState(!s.enabled);
  const [f, setF] = useState({ enabled: s.enabled, provider: s.provider === 'none' ? 'openai' : s.provider, model: s.model, price_in_per_mtok: String(s.price_in_per_mtok), price_out_per_mtok: String(s.price_out_per_mtok),
    monthly_budget_usd: String(s.monthly_budget_usd || ''), per_request_max_usd: String(s.per_request_max_usd), daily_requests_per_user: String(s.daily_requests_per_user),
    max_output_tokens: String(s.max_output_tokens), allowed_roles: s.allowed_roles, allow_images: s.allow_images, usd_vnd_rate: String(s.usd_vnd_rate) });
  const keys = useLoad(() => aiProviders().catch(() => ({ configured: {} as Record<string, boolean> })), []);
  const { busy, run } = useAction();
  const num = (x: string) => Number(String(x).replace(',', '.'));
  if (!open) return <div className="card row"><span className="grow">⚙️ Cấu hình AI (chỉ chủ hệ thống)</span><button className="btn secondary small" onClick={() => setOpen(true)}>Mở</button></div>;
  return (
    <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
      if (f.enabled && !(num(f.monthly_budget_usd) > 0)) throw new Error('Đặt ngân sách tháng > 0 để bật AI.');
      if (f.enabled && !f.model.trim()) throw new Error('Nhập tên model.');
      if (f.enabled && !(num(f.price_in_per_mtok) > 0 || num(f.price_out_per_mtok) > 0)) throw new Error('Nhập giá theo bảng giá hiện hành của nhà cung cấp — cần để chặn vượt ngân sách.');
      await unwrap(ai().rpc('save_settings', { p_family: perms.familyId, p: { enabled: f.enabled, provider: f.enabled ? f.provider : (s.provider === 'none' ? 'none' : f.provider), model: f.model.trim(),
        price_in_per_mtok: num(f.price_in_per_mtok) || 0, price_out_per_mtok: num(f.price_out_per_mtok) || 0, monthly_budget_usd: num(f.monthly_budget_usd) || 0,
        per_request_max_usd: num(f.per_request_max_usd) || 0.05, daily_requests_per_user: num(f.daily_requests_per_user) || 20, max_output_tokens: num(f.max_output_tokens) || 800,
        allowed_roles: f.allowed_roles, allow_images: f.allow_images, usd_vnd_rate: num(f.usd_vnd_rate) || 25000 } }));
      toast.ok(f.enabled ? 'Đã bật Trợ lý AI với ngân sách bạn đặt' : 'Đã lưu (AI vẫn tắt)'); onSaved();
    }); }}>
      <div className="card-head"><h2>⚙️ Cấu hình AI</h2><button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Thu gọn</button></div>
      <div className="alert info">Khóa API <b>không</b> nhập ở đây. Dán vào Supabase → Edge Functions → Secrets (tên biến bên dưới). Đổi nhà cung cấp chỉ cần đổi lựa chọn + nhập khóa tương ứng.</div>
      <label className="check"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> <b>Bật Trợ lý AI</b> (có thể phát sinh chi phí theo ngân sách dưới đây)</label>
      <div className="form-grid">
        <label className="field">Nhà cung cấp<select value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })}>{PROVIDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span className="hint">Biến khóa: <code>{PROVIDERS.find(([k]) => k === f.provider)?.[2]}</code> — {keys.loading ? '…' : keys.data?.configured[f.provider] ? '✅ đã có' : '⚠ chưa có'}</span></label>
        <label className="field">Model<input value={f.model} maxLength={100} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="tên model trên trang nhà cung cấp" /></label>
        <label className="field">Giá đầu vào (USD / 1 triệu token)<input inputMode="decimal" value={f.price_in_per_mtok} onChange={(e) => setF({ ...f, price_in_per_mtok: e.target.value })} /></label>
        <label className="field">Giá đầu ra (USD / 1 triệu token)<input inputMode="decimal" value={f.price_out_per_mtok} onChange={(e) => setF({ ...f, price_out_per_mtok: e.target.value })} /></label>
        <label className="field">Ngân sách tháng (USD)<input inputMode="decimal" value={f.monthly_budget_usd} onChange={(e) => setF({ ...f, monthly_budget_usd: e.target.value })} placeholder="vd 2" /><span className="hint">Hết là dừng, không tự gia hạn</span></label>
        <label className="field">Tối đa mỗi lần (USD)<input inputMode="decimal" value={f.per_request_max_usd} onChange={(e) => setF({ ...f, per_request_max_usd: e.target.value })} /></label>
        <label className="field">Số lượt / người / ngày<input inputMode="numeric" value={f.daily_requests_per_user} onChange={(e) => setF({ ...f, daily_requests_per_user: e.target.value })} /></label>
        <label className="field">Độ dài trả lời tối đa (token)<input inputMode="numeric" value={f.max_output_tokens} onChange={(e) => setF({ ...f, max_output_tokens: e.target.value })} /></label>
        <label className="field">Tỷ giá hiển thị (đ / USD)<input inputMode="numeric" value={f.usd_vnd_rate} onChange={(e) => setF({ ...f, usd_vnd_rate: e.target.value })} /></label>
      </div>
      <div className="field"><span>Ai được dùng</span><div className="chips">{([['owner', 'Chủ hệ thống'], ['admin', 'Quản trị'], ['backup_admin', 'Quản trị dự phòng'], ['adult', 'Người lớn']] as const).map(([k, l]) => {
        const on = f.allowed_roles.includes(k);
        return <button type="button" key={k} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={k === 'owner'} onClick={() => setF({ ...f, allowed_roles: on ? f.allowed_roles.filter((x) => x !== k) : [...f.allowed_roles, k] })}>{l}</button>;
      })}</div><span className="hint">Trẻ em và khách không bao giờ dùng được AI.</span></div>
      <label className="check"><input type="checkbox" checked={f.allow_images} onChange={(e) => setF({ ...f, allow_images: e.target.checked })} /> Cho gửi ảnh (đọc hóa đơn) — tốn hơn văn bản</label>
      <p className="faint">Giá thay đổi theo thời gian: xem bảng giá trên trang của nhà cung cấp rồi nhập đúng. Ứng dụng dùng giá này để chặn trước khi vượt ngân sách.</p>
      <div className="form-actions"><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu cấu hình'}</button></div>
    </form>
  );
}

function Chat({ onUsed }: { onUsed: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [msgs, setMsgs] = useState<(AiMessage & { cost?: number })[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = useAiConfirm();
  const end = useRef<HTMLDivElement>(null);
  const speech = useSpeech((t) => setText((s) => (s ? s + ' ' : '') + t));
  useEffect(() => { end.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' }); }, [msgs]);
  const send = async (content: string, task: 'chat' | 'summary' | 'menu' = 'chat') => {
    const history = [...msgs.map(({ role, content: c }) => ({ role, content: c })), { role: 'user' as const, content }];
    setBusy(true);
    try {
      const r = await confirm.ask({ task, messages: history.slice(-8) });
      if (!r) return;
      setMsgs([...history, { role: 'assistant', content: r.text, cost: r.cost_usd }]); setText(''); onUsed();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const summary = async () => {
    try {
      const m0 = monthStart(todayVN());
      const [sum, cats] = await Promise.all([
        unwrap(finance().rpc('summary', { p_family: perms.familyId, p_from: m0, p_to: monthEnd(m0), p_grain: 'month' })) as Promise<{ income: number; expense: number }[]>,
        unwrap(finance().rpc('by_category', { p_family: perms.familyId, p_from: m0, p_to: monthEnd(m0), p_kind: 'expense' })) as Promise<{ name: string; total: number }[]>,
      ]);
      const s = sum[0] ?? { income: 0, expense: 0 };
      await send(`Số liệu tổng hợp tháng ${m0.slice(5, 7)}/${m0.slice(0, 4)} của gia đình (chỉ số tổng, không có chi tiết):\nThu: ${vnd(s.income)}\nChi: ${vnd(s.expense)}\nChi theo danh mục:\n${cats.map((c) => `- ${c.name}: ${vnd(c.total)}`).join('\n')}`, 'summary');
    } catch (e) { toast.error(e); }
  };
  const menu = async () => {
    try {
      const r = await unwrap(notebook().from('recipes').select('title, for_baby').limit(60)) as { title: string; for_baby: boolean }[];
      await send(`Các món nhà tôi hay nấu: ${r.map((x) => x.title + (x.for_baby ? ' (cho bé)' : '')).join(', ') || '(chưa có công thức)'}. Gợi ý thực đơn tuần tới.`, 'menu');
    } catch (e) { toast.error(e); }
  };
  return (
    <div className="card stack">
      <div className="card-head"><h2>💬 Hỏi trợ lý</h2>{msgs.length > 0 && <button className="btn ghost small" onClick={() => setMsgs([])}>Cuộc mới</button>}</div>
      <div className="chips">
        {perms.canFinance && <button className="chip" disabled={busy} onClick={() => void summary()}>📊 Nhận xét thu chi tháng này</button>}
        {perms.can('notebook') && <button className="chip" disabled={busy} onClick={() => void menu()}>🍲 Gợi ý thực đơn tuần</button>}
      </div>
      <p className="faint" style={{ margin: 0 }}>Trợ lý chỉ thấy nội dung bạn gửi. Nút “Nhận xét thu chi” chỉ gửi số tổng theo danh mục, không gửi từng giao dịch. Không dùng để chẩn đoán bệnh hay quyết định thuốc.</p>
      <div className="chat">{msgs.map((m, i) => <div key={i} className={`bubble ${m.role}`}><div className="pre">{m.content}</div>{m.cost !== undefined && <span className="faint">{fmtUsd(Number(m.cost))}</span>}</div>)}<div ref={end} /></div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send(text.trim()); }}>
        <textarea className="grow" rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Hỏi gì cũng được, vd: gợi ý quà sinh nhật cho bé 1 tuổi dưới 500k" />
        <button type="button" className="btn secondary" aria-label="Nói" onClick={() => (speech.listening ? speech.stop() : speech.start())}>{speech.listening ? '⏹' : '🎙'}</button>
        <button className="btn" disabled={busy || !text.trim()}>{busy ? <Spinner /> : 'Gửi'}</button>
      </form>
      {confirm.dialog}
    </div>
  );
}

function Usage() {
  const u = useLoad(() => unwrap(ai().from('usage').select('*').order('created_at', { ascending: false }).limit(30)) as Promise<{ id: string; purpose: string; provider: string; model: string; cost_usd: number | null; est_cost_usd: number; status: string; created_at: string; input_tokens: number | null; output_tokens: number | null }[]>, []);
  if (u.loading || !(u.data ?? []).length) return null;
  return (
    <div className="card table-wrap"><h3>Lịch sử dùng AI</h3><table className="table">
      <thead><tr><th>Lúc</th><th>Việc</th><th>Model</th><th>Token vào/ra</th><th>Chi phí</th><th>Trạng thái</th></tr></thead>
      <tbody>{u.data!.map((x) => <tr key={x.id}><td>{fmtDateTime(x.created_at)}</td><td>{x.purpose}</td><td>{x.model}</td><td>{x.input_tokens ?? '–'}/{x.output_tokens ?? '–'}</td>
        <td>{x.cost_usd !== null ? fmtUsd(Number(x.cost_usd)) : `≤ ${fmtUsd(Number(x.est_cost_usd))}`}</td><td>{({ ok: 'Xong', error: 'Lỗi', reserved: 'Đang chạy', expired: 'Bỏ dở (0 đ)' } as Record<string, string>)[x.status]}</td></tr>)}</tbody>
    </table></div>
  );
}
