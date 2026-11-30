// Chia sẻ riêng một bản ghi cho từng thành viên — có hạn hoặc không, thu hồi bất cứ lúc nào.
// Database (core.share_record) kiểm tra: chỉ chủ bản ghi; không chia sẻ module khóa cứng cho trẻ em / khách.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate } from '../lib/format';
import { core } from '../lib/supabase';
import { Icon } from './icons';
import { Empty, Loading, Modal, ROLE_LABEL, Spinner, useAction, useLoad } from './kit';

/** Bảng hỗ trợ chia sẻ riêng (khớp core.shareable_tables) và module của nó. */
export const SHAREABLE: Record<string, string> = {
  'album.albums': 'album', 'album.items': 'album', 'baby.milestones': 'baby', 'baby.diary': 'baby', 'bills.utility_accounts': 'bills',
  'calendar.events': 'calendar', 'documents.documents': 'documents', 'finance.accounts': 'finance', 'finance.transactions': 'finance',
  'finance.debts': 'finance', 'finance.savings_goals': 'finance', 'health.records': 'health', 'health.medications': 'health',
  'health.vaccinations': 'health', 'home.items': 'home', 'notebook.notes': 'notebook', 'notebook.recipes': 'notebook',
  'people.persons': 'people', 'people.person_details': 'people', 'shopping.lists': 'shopping', 'tasks.tasks': 'tasks',
};
/** Module khóa cứng với trẻ em / khách (khớp core.child_locked). */
export const CHILD_LOCKED = ['finance', 'bills', 'documents', 'vault', 'health', 'assistant'];

interface Share { id: string; grantee_user: string; grantee_name: string; expires_at: string | null; mine: boolean }
interface Member { user_id: string; display_name: string; role_key: string }

export function ShareButton({ table, id, label = 'Chia sẻ riêng' }: { table: string; id: string; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!SHAREABLE[table]) return null;
  return <>
    <button type="button" className="btn ghost small" onClick={() => setOpen(true)}><Icon name="users" size={16} /> {label}</button>
    {open && <ShareDialog table={table} id={id} onClose={() => setOpen(false)} />}
  </>;
}

const UNTIL: [string, string][] = [['', 'Không thời hạn'], ['1', '1 ngày'], ['7', '7 ngày'], ['30', '30 ngày']];

export function ShareDialog({ table, id, onClose }: { table: string; id: string; onClose: () => void }) {
  const perms = usePerms();
  const act = useAction();
  const module = SHAREABLE[table];
  const [who, setWho] = useState('');
  const [days, setDays] = useState('');
  const data = useLoad(async () => {
    const [members, shares] = await Promise.all([
      unwrap(core().from('memberships').select('user_id, display_name, role_key').eq('status', 'active')) as Promise<Member[]>,
      unwrap(core().rpc('list_shares', { p_family: perms.familyId, p_table: table, p_id: id })) as Promise<Share[]>,
    ]);
    return { members: members.filter((m) => m.user_id !== perms.userId), shares };
  }, [table, id]);
  const locked = (m: Member) => (m.role_key === 'child' || m.role_key === 'guest') && CHILD_LOCKED.includes(module);
  const share = () => act.run(async () => {
    const until = days ? new Date(Date.now() + Number(days) * 864e5).toISOString() : null;
    await unwrap(core().rpc('share_record', { p_table: table, p_id: id, p_user: who, p_until: until }));
    setWho(''); data.reload();
  }, 'Đã chia sẻ');
  const revoke = (s: Share) => act.run(async () => { await unwrap(core().rpc('revoke_share', { p_share: s.id })); data.reload(); }, 'Đã thu hồi');

  return (
    <Modal title="Chia sẻ riêng" onClose={onClose}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>Chỉ người được chọn mới xem được mục này (không sửa được). Họ nhận một thông báo không ghi nội dung. Bạn có thể thu hồi bất cứ lúc nào.</p>
        {data.loading ? <Loading /> : data.error ? <div className="alert error">Không tải được danh sách.</div> : <>
          <section>
            <h3 style={{ fontSize: '.95rem' }}>Đang chia sẻ với</h3>
            {data.data!.shares.length === 0 ? <Empty icon="🔒">Chưa chia sẻ riêng cho ai.</Empty> : (
              <ul className="list">{data.data!.shares.map((s) => (
                <li key={s.id}><div className="grow"><b>{s.grantee_name}</b><div className="faint">{s.expires_at ? `đến ${fmtDate(s.expires_at.slice(0, 10))}` : 'không thời hạn'}</div></div>
                  <button className="btn small secondary" disabled={act.busy} onClick={() => void revoke(s)}>Thu hồi</button></li>))}</ul>)}
          </section>
          <div className="form-grid">
            <label className="field">Chia sẻ thêm cho
              <select value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">— Chọn thành viên —</option>
                {data.data!.members.filter((m) => !data.data!.shares.some((s) => s.grantee_user === m.user_id)).map((m) => (
                  <option key={m.user_id} value={m.user_id} disabled={locked(m)}>{m.display_name} · {ROLE_LABEL[m.role_key]}{locked(m) ? ' — không được phép' : ''}</option>))}
              </select></label>
            <label className="field">Trong bao lâu
              <select value={days} onChange={(e) => setDays(e.target.value)}>{UNTIL.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
          <div className="form-actions">
            <button type="button" className="btn ghost" onClick={onClose}>Đóng</button>
            <button type="button" className="btn" disabled={!who || act.busy} onClick={() => void share()}>{act.busy ? <Spinner /> : 'Chia sẻ'}</button>
          </div>
        </>}
      </div>
    </Modal>
  );
}
