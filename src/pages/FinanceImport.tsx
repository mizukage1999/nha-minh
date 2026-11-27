// Nhập sao kê ngân hàng (CSV): đọc trên máy → xem trước → nhập. Không kết nối ngân hàng, không cần mật khẩu / OTP.
import { useState } from 'react';
import { unwrap } from '../lib/errors';
import { fmtDate, fmtDateTime } from '../lib/format';
import { vnd } from '../lib/money';
import { detectMapping, parseCsv, toRows, type Mapping } from '../lib/statement';
import { finance } from '../lib/supabase';
import { Empty, Loading, Spinner, useLoad, useToast } from '../ui/kit';
import type { Refs } from './Finance';

const COLS: [keyof Mapping, string, boolean][] = [['date', 'Ngày', true], ['description', 'Nội dung', true], ['amount', 'Số tiền (có dấu −/+)', false],
  ['debit', 'Ghi nợ (tiền ra)', false], ['credit', 'Ghi có (tiền vào)', false], ['ref', 'Số tham chiếu', false]];

export function ImportTab({ refs, onChanged }: { refs: Refs; onChanged: () => void }) {
  const toast = useToast();
  const banks = refs.accounts.filter((a) => !a.archived);
  const [account, setAccount] = useState(banks.find((a) => a.kind === 'bank')?.id ?? banks[0]?.id ?? '');
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null);
  const [map, setMap] = useState<Mapping | null>(null);
  const [busy, setBusy] = useState(false);
  const history = useLoad(() => unwrap(finance().from('imports').select('*').order('created_at', { ascending: false }).limit(10)) as Promise<{ id: string; file_name: string | null; rows_total: number; rows_inserted: number; rows_duplicate: number; date_from: string | null; date_to: string | null; created_at: string; account_id: string }[]>, []);
  const parsed = file && map ? toRows(file.rows, map) : null;
  const load = async (f: File) => {
    if (f.size > 5 * 1048576) { toast.error(new Error('Tệp lớn hơn 5 MB.')); return; }
    if (/\.xlsx?$/i.test(f.name)) { toast.error(new Error('Hãy mở tệp bằng Excel → Lưu thành → CSV (UTF-8), rồi chọn tệp .csv.')); return; }
    let text = await f.text();
    if (text.includes('�')) text = new TextDecoder('windows-1258').decode(await f.arrayBuffer());   // tệp mã hóa kiểu Windows cũ
    const rows = parseCsv(text);
    setFile({ name: f.name, rows }); setMap(detectMapping(rows) ?? { header: 0, date: 0, description: 1, amount: 2, debit: null, credit: null, ref: null });
  };
  const run = async () => {
    if (!parsed?.rows.length) return;
    setBusy(true);
    try {
      let ins = 0, dup = 0;
      for (let i = 0; i < parsed.rows.length; i += 1000) {
        const chunk = parsed.rows.slice(i, i + 1000).map(({ date, amount, description, external_id }) => ({ date, amount, description, external_id }));
        const [r] = await unwrap(finance().rpc('import_statement', { p_account: account, p_rows: chunk, p_file_name: file!.name })) as { inserted: number; duplicates: number }[];
        ins += r.inserted; dup += r.duplicates;
      }
      toast.ok(`Đã nhập ${ins} giao dịch${dup ? `, bỏ qua ${dup} dòng đã có` : ''}`);
      setFile(null); setMap(null); history.reload(); onChanged();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  if (!banks.length) return <div className="card"><Empty icon="🏦">Tạo một tài khoản ngân hàng ở tab “Tài khoản & danh mục” trước.</Empty></div>;
  const header = file && map ? file.rows[map.header] ?? [] : [];
  const sumIn = parsed?.rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0) ?? 0;
  const sumOut = parsed?.rows.filter((r) => r.amount < 0).reduce((s, r) => s - r.amount, 0) ?? 0;
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Nhập sao kê ngân hàng</h2>
        <p className="faint" style={{ margin: 0 }}>Tải sao kê từ Internet Banking dạng <b>CSV</b> (hoặc Excel → Lưu thành CSV UTF-8). Tệp được đọc ngay trên máy; ứng dụng không kết nối ngân hàng và <b>không bao giờ hỏi mật khẩu, mã PIN hay OTP</b>. Nhập lại cùng tệp không bị trùng.</p>
        <div className="form-grid">
          <label className="field">Vào tài khoản<select value={account} onChange={(e) => setAccount(e.target.value)}>{banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="field">Tệp sao kê (.csv)<input type="file" accept=".csv,text/csv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} /></label>
        </div>
      </div>
      {file && map && (
        <div className="card stack">
          <div className="card-head"><h3>{file.name}</h3><button className="btn ghost small" onClick={() => { setFile(null); setMap(null); }}>Bỏ</button></div>
          {!detectMapping(file.rows) && <div className="alert warn">Chưa tự nhận ra các cột — chọn tay bên dưới.</div>}
          <div className="form-grid">
            <label className="field">Dòng tiêu đề<select value={map.header} onChange={(e) => setMap({ ...map, header: +e.target.value })}>
              {file.rows.slice(0, 40).map((r, i) => <option key={i} value={i}>Dòng {i + 1}: {r.slice(0, 4).join(' | ').slice(0, 60)}</option>)}</select></label>
            {COLS.map(([k, l, req]) => (
              <label key={k} className="field">{l}<select value={map[k] === null ? '' : String(map[k])} onChange={(e) => setMap({ ...map, [k]: e.target.value === '' ? null : +e.target.value })}>
                {!req && <option value="">— Không có —</option>}{header.map((h, i) => <option key={i} value={i}>{h || `Cột ${i + 1}`}</option>)}</select></label>))}
          </div>
          {parsed && <>
            <p><b>{parsed.rows.length}</b> giao dịch · tiền vào <span style={{ color: 'var(--green)' }}>{vnd(sumIn)}</span> · tiền ra <span style={{ color: 'var(--red)' }}>{vnd(sumOut)}</span>{parsed.skipped ? ` · bỏ ${parsed.skipped} dòng không phải giao dịch (tổng, số dư…)` : ''}</p>
            <div className="table-wrap"><table className="table"><thead><tr><th>Ngày</th><th>Nội dung</th><th style={{ textAlign: 'right' }}>Số tiền</th></tr></thead>
              <tbody>{parsed.rows.slice(0, 15).map((r) => <tr key={r.external_id}><td>{fmtDate(r.date)}</td><td>{r.description}</td>
                <td style={{ textAlign: 'right', color: r.amount < 0 ? 'var(--red)' : 'var(--green)' }}>{r.amount > 0 ? '+' : '−'}{vnd(Math.abs(r.amount))}</td></tr>)}</tbody></table></div>
            {parsed.rows.length > 15 && <p className="faint">… và {parsed.rows.length - 15} dòng nữa.</p>}
            <p className="faint">Danh mục được gợi ý theo các lần bạn ghi trước; sửa lại ở tab Giao dịch nếu cần.</p>
            <div className="form-actions"><button className="btn" disabled={busy || !parsed.rows.length} onClick={() => void run()}>{busy ? <><Spinner /> Đang nhập…</> : `Nhập ${parsed.rows.length} giao dịch`}</button></div>
          </>}
        </div>
      )}
      <div className="card"><h3>Các lần nhập gần đây</h3>
        {history.loading ? <Loading /> : !(history.data ?? []).length ? <p className="faint">Chưa nhập lần nào.</p> : <ul className="list">{history.data!.map((h) => (
          <li key={h.id} className="row"><span className="grow"><b>{h.file_name ?? 'Sao kê'}</b><div className="faint">{refs.accounts.find((a) => a.id === h.account_id)?.name} · {h.date_from ? `${fmtDate(h.date_from)} – ${fmtDate(h.date_to)}` : ''} · {fmtDateTime(h.created_at)}</div></span>
            <span className="faint">{h.rows_inserted} mới · {h.rows_duplicate} trùng</span></li>))}</ul>}
      </div>
    </div>
  );
}
