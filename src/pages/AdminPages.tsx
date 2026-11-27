// Thùng rác, Nhật ký hoạt động, Sao lưu & xuất dữ liệu, Cài đặt, Thông báo.
import { useMemo, useState } from 'react';
import { useAuth, usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtBytes, fmtDate, fmtDateTime } from '../lib/format';
import { BUCKET } from '../lib/files';
import { Link } from '../lib/router';
import { album, baby, bills, calendar, core, documents, finance, health, home, inbox, notebook, people, shopping, supabase, tasks, timeCapsule } from '../lib/supabase';
import type { BackupRow, CustomField, Family, LogRow, MemberRow, ModuleRow, NotificationRow, RetentionPolicy, TrashRow } from '../lib/types';
import { buildZip, type ZipEntry } from '../lib/zip';
import { NotifySettings } from './NotifySettings';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';

const TABLE_LABEL: Record<string, string> = { 'people.persons': 'Hồ sơ', 'people.relationships': 'Quan hệ', 'people.person_events': 'Ngày kỷ niệm', 'core.files': 'Tệp',
  'finance.transactions': 'Giao dịch', 'finance.accounts': 'Tài khoản', 'finance.budgets': 'Ngân sách', 'finance.recurring': 'Khoản định kỳ', 'finance.savings_goals': 'Mục tiêu tiết kiệm',
  'finance.goal_entries': 'Góp tiết kiệm', 'finance.debts': 'Khoản nợ', 'finance.debt_payments': 'Trả nợ', 'finance.assets': 'Tài sản',
  'bills.utility_accounts': 'Khoản hóa đơn', 'bills.periods': 'Kỳ hóa đơn', 'shopping.lists': 'Danh sách mua sắm', 'shopping.items': 'Món cần mua',
  'album.albums': 'Album', 'album.items': 'Ảnh / video', 'baby.milestones': 'Cột mốc của bé', 'baby.growth': 'Số đo của bé', 'baby.diary': 'Nhật ký của bé',
  'time_capsule.capsules': 'Hộp thời gian', 'health.records': 'Lần khám', 'health.medications': 'Thuốc', 'health.vaccinations': 'Mũi tiêm',
  'calendar.events': 'Sự kiện', 'home.items': 'Đồ dùng', 'home.maintenance': 'Lịch bảo dưỡng', 'home.service_log': 'Sửa chữa', 'documents.documents': 'Giấy tờ',
  'family_vault.items': 'Mục trong Family Vault (đã mã hóa)', 'tasks.tasks': 'Công việc', 'notebook.recipes': 'Công thức', 'notebook.meal_plans': 'Thực đơn', 'notebook.notes': 'Ghi chú', 'inbox.items': 'Mục Inbox' };

// =====================================================================
export function TrashPage() {
  const perms = usePerms();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [purging, setPurging] = useState(false);
  const list = useLoad(async () => (await unwrap(core().rpc('list_trash', { p_family: perms.familyId }))) as TrashRow[], [perms.familyId]);
  const act = useAction();
  const rows = (list.data ?? []).sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  const key = (r: TrashRow) => `${r.record_table}|${r.record_id}`;
  const chosen = rows.filter((r) => selected.has(key(r)));
  const toggle = (r: TrashRow) => setSelected((s) => { const n = new Set(s); if (n.has(key(r))) n.delete(key(r)); else n.add(key(r)); return n; });
  const byTable = (rs: TrashRow[]) => Object.entries(rs.reduce<Record<string, string[]>>((a, r) => { (a[r.record_table] ??= []).push(r.record_id); return a; }, {}));

  return (
    <div>
      <PageHead title="Thùng rác" sub="Mục đã xóa được giữ lại theo thời hạn trong Cài đặt rồi mới xóa hẳn. Khôi phục một mục sẽ khôi phục cả nhóm xóa cùng lúc.">
        <button className="btn secondary" disabled={!chosen.length || act.busy} onClick={() => act.run(async () => {
          for (const [t, ids] of byTable(chosen)) await unwrap(core().rpc('restore_from_trash', { p_table: t, p_ids: ids }));
          setSelected(new Set()); list.reload();
        }, 'Đã khôi phục')}>Khôi phục ({chosen.length})</button>
        {perms.isAdmin && <button className="btn danger" disabled={!chosen.length} onClick={() => setPurging(true)}>Xóa vĩnh viễn</button>}
      </PageHead>
      <div className="card">
        {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : rows.length === 0 ? <Empty icon="🗑️">Thùng rác trống.</Empty> : (
          <ul className="list">{rows.map((r) => (
            <li key={key(r)}>
              <input type="checkbox" checked={selected.has(key(r))} onChange={() => toggle(r)} aria-label={`Chọn ${r.title}`} />
              <div className="grow">
                <div className="title">{r.title || '(không tên)'}</div>
                <div className="faint">{TABLE_LABEL[r.record_table] ?? r.record_table} · xóa {fmtDateTime(r.deleted_at)} · tự xóa hẳn từ {fmtDate(r.purge_at)}</div>
              </div>
            </li>
          ))}</ul>
        )}
      </div>
      {purging && (
        <Confirm title={`Xóa vĩnh viễn ${chosen.length} mục?`} danger typeToConfirm="XOA VINH VIEN" confirmText="Xóa vĩnh viễn"
          onClose={() => setPurging(false)} onConfirm={async (typed) => {
            try {
              for (const [t, ids] of byTable(chosen)) await unwrap(core().rpc('purge_from_trash', { p_table: t, p_ids: ids, p_confirm: typed }));
              toast.ok('Đã xóa vĩnh viễn'); setPurging(false); setSelected(new Set()); list.reload();
            } catch (e) { toast.error(e); }
          }}>
          Không thể hoàn tác trong ứng dụng. Dữ liệu chỉ còn trong các bản sao lưu cũ (giữ 30 ngày).
        </Confirm>
      )}
    </div>
  );
}

// =====================================================================
const ACTION_LABEL: Record<string, string> = {
  create: 'Thêm', update: 'Sửa', delete: 'Xóa (thùng rác)', restore: 'Khôi phục', purge: 'Xóa vĩnh viễn', login: 'Đăng nhập', logout: 'Đăng xuất',
  download: 'Tải xuống', export: 'Xuất dữ liệu', view_sensitive: 'Xem dữ liệu nhạy cảm', mfa_enrolled: 'Bật 2 lớp', mfa_failed: 'Sai mã 2 lớp',
  invite: 'Mời thành viên', accept_invite: 'Chấp nhận lời mời', change_role: 'Đổi vai trò', change_status: 'Đổi trạng thái tài khoản',
  bootstrap: 'Khởi tạo hệ thống', update_settings: 'Đổi cài đặt', update_retention: 'Đổi thời hạn lưu giữ', revoke_session: 'Đăng xuất từ xa',
  recovery_codes_created: 'Tạo mã khôi phục', recovery_code_use: 'Dùng mã khôi phục', emergency_request: 'Yêu cầu khôi phục khẩn cấp',
  emergency_cancel: 'Hủy khôi phục khẩn cấp', emergency_execute: 'Thực hiện khôi phục khẩn cấp', owner_transfer_start: 'Bắt đầu bàn giao',
  owner_transfer_accept: 'Chấp nhận bàn giao', owner_transfer_cancel: 'Hủy bàn giao', owner_transfer_complete: 'Hoàn tất bàn giao', purge_expired: 'Tự dọn dữ liệu quá hạn',
};

export function ActivityLogPage() {
  const perms = usePerms();
  const [actor, setActor] = useState(''); const [action, setAction] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [chain, setChain] = useState<string | null>(null);
  const members = useLoad(async () => (await unwrap(core().from('memberships').select('user_id, display_name'))) as Pick<MemberRow, 'user_id' | 'display_name'>[], []);
  const log = useLoad(async () => {
    let q = core().from('activity_log').select('*').order('id', { ascending: false }).limit(300);
    if (actor) q = q.eq('actor', actor);
    if (action) q = q.eq('action', action);
    if (from) q = q.gte('created_at', `${from}T00:00:00+07:00`);
    if (to) q = q.lte('created_at', `${to}T23:59:59+07:00`);
    return (await unwrap(q)) as LogRow[];
  }, [actor, action, from, to]);
  const name = useMemo(() => Object.fromEntries((members.data ?? []).map((m) => [m.user_id, m.display_name])), [members.data]);
  const act = useAction();
  return (
    <div>
      <PageHead title="Nhật ký hoạt động" sub={perms.isAdmin ? 'Mọi thao tác trong gia đình. Nhật ký không ai sửa hay xóa được.' : 'Các thao tác của chính bạn.'}>
        {perms.isAdmin && <button className="btn secondary" disabled={act.busy} onClick={() => act.run(async () => {
          const r = await unwrap(core().rpc('verify_activity_chain')) as number | null;
          setChain(r === null ? 'ok' : String(r));
        })}>Kiểm tra toàn vẹn</button>}
      </PageHead>
      {chain && <div className={`alert ${chain === 'ok' ? 'ok' : 'error'}`} style={{ marginBottom: 12 }}>
        {chain === 'ok' ? 'Nhật ký toàn vẹn: không có dòng nào bị sửa hay xóa lén.' : `Phát hiện nhật ký bị can thiệp từ dòng #${chain}. Hãy kiểm tra bản sao lưu.`}</div>}
      <div className="card">
        <div className="form-grid" style={{ marginBottom: 10 }}>
          {perms.isAdmin && <label className="field">Người thực hiện<select value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Tất cả</option>{(members.data ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select></label>}
          <label className="field">Hành động<select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Tất cả</option>{Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field">Từ ngày<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field">Đến ngày<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {log.loading ? <Loading /> : log.error ? <ErrorBox error={log.error} onRetry={log.reload} /> : (log.data ?? []).length === 0 ? <Empty icon="📜">Không có hoạt động phù hợp.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Thời gian</th><th>Người</th><th>Hành động</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
            <tbody>{log.data!.map((r) => (
              <tr key={r.id}>
                <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(r.created_at)}</td>
                <td>{r.actor ? name[r.actor] ?? 'Người dùng đã gỡ' : 'Hệ thống'}</td>
                <td>{ACTION_LABEL[r.action] ?? r.action} {r.status === 'failure' && <Badge tone="red">thất bại</Badge>}</td>
                <td className="faint">{r.record_table ? TABLE_LABEL[r.record_table] ?? r.record_table : r.module}</td>
                <td className="faint" style={{ maxWidth: 320 }}>{describe(r)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}

function describe(r: LogRow): string {
  const d = r.detail as Record<string, unknown>;
  if (Array.isArray(d.fields)) return `Trường: ${(d.fields as string[]).join(', ')}`;
  if (typeof d.device === 'string') return `${d.device}${d.new_device ? ' (thiết bị mới)' : ''}`;
  if (d.from && d.to) return `${String(d.from)} → ${String(d.to)}`;
  if (typeof d.count === 'number') return `${d.count} mục`;
  return '';
}

// =====================================================================
export function BackupPage() {
  const perms = usePerms();
  const { me } = useAuth();
  const list = useLoad(async () => perms.isAdmin ? (await unwrap(core().from('backups').select('*').order('finished_at', { ascending: false }).limit(60))) as BackupRow[] : [], [perms.isAdmin]);
  const [exporting, setExporting] = useState<string | null>(null);
  const toast = useToast();

  const exportZip = async () => {
    setExporting('Đang đọc dữ liệu…');
    try {
      const enc = new TextEncoder();
      const entries: ZipEntry[] = [];
      const add = (name: string, obj: unknown) => entries.push({ name, data: enc.encode(JSON.stringify(obj, null, 2)) });
      const tables: [string, ReturnType<typeof people>][] = [['persons', people()], ['person_details', people()], ['relationships', people()],
        ['person_events', people()], ['custom_fields', people()]];
      for (const [t, s] of tables) add(`ho-so/${t}.json`, await unwrap(s.from(t).select('*')));
      add('he-thong/thanh-vien.json', await unwrap(core().from('memberships').select('display_name, role_key, status, created_at')));
      if (perms.canFinance) {
        for (const t of ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'savings_goals', 'goal_entries', 'debts', 'debt_payments', 'assets'])
          add(`tai-chinh/${t}.json`, await unwrap(finance().from(t).select('*')));
        for (const t of ['utility_accounts', 'periods']) add(`hoa-don/${t}.json`, await unwrap(bills().from(t).select('*')));
      }
      if (perms.canShopping) for (const t of ['lists', 'items']) add(`mua-sam/${t}.json`, await unwrap(shopping().from(t).select('*')));
      if (perms.can('album')) for (const t of ['albums', 'items', 'item_people']) add(`album/${t}.json`, await unwrap(album().from(t).select('*')));
      if (perms.can('baby')) for (const t of ['milestones', 'growth', 'diary']) add(`hanh-trinh-cua-be/${t}.json`, await unwrap(baby().from(t).select('*')));
      if (perms.can('time_capsule')) {   // chỉ thư người xuất được đọc (hộp đã niêm phong vẫn khóa)
        add('hop-thoi-gian/capsules.json', await unwrap(timeCapsule().from('capsules').select('*')));
        add('hop-thoi-gian/entries.json', await unwrap(timeCapsule().from('entries').select('*')));
      }
      if (perms.can('health')) { add('suc-khoe/records.json', await unwrap(health().from('records_v').select('*')));
        for (const t of ['medications', 'vaccinations']) add(`suc-khoe/${t}.json`, await unwrap(health().from(t).select('*'))); }
      if (perms.can('calendar')) add('lich/events.json', await unwrap(calendar().from('events').select('*')));
      if (perms.can('home')) for (const t of ['items', 'maintenance', 'service_log']) add(`nha-cua/${t}.json`, await unwrap(home().from(t).select('*')));
      if (perms.can('documents')) add('giay-to/documents.json', await unwrap(documents().from('documents_v').select('*')));   // số giấy tờ chỉ có 4 số cuối
      if (perms.can('tasks')) add('cong-viec/tasks.json', await unwrap(tasks().from('tasks').select('*')));
      if (perms.can('notebook')) for (const t of ['recipes', 'meal_plans', 'notes']) add(`so-tay/${t}.json`, await unwrap(notebook().from(t).select('*')));
      if (perms.can('inbox')) add('inbox/items.json', await unwrap(inbox().from('items').select('*')));
      // Family Vault KHÔNG có trong ZIP: dữ liệu mã hóa đầu cuối, chỉ mở được trong ứng dụng bằng mật khẩu kho.
      const files = (await unwrap(core().from('files').select('*').eq('status', 'ready'))) as { id: string; object_path: string; original_name: string; kind: string }[];
      add('tep/danh-sach-tep.json', files);
      let i = 0;
      for (const f of files.filter((x) => x.kind === 'original')) {
        setExporting(`Đang tải tệp ${++i}/${files.filter((x) => x.kind === 'original').length}…`);
        const { data, error } = await supabase.storage.from(BUCKET).download(f.object_path);
        if (error || !data) continue;
        entries.push({ name: `tep/goc/${f.id}-${f.original_name}`, data: new Uint8Array(await data.arrayBuffer()) });
      }
      add('DOC-TOI.json', { ung_dung: 'NHÀ MÌNH – FAMILY HUB', xuat_luc: new Date().toISOString(), nguoi_xuat: me?.email,
        ghi_chu: 'Chỉ gồm dữ liệu người xuất được phép xem. Tệp gốc nằm trong thư mục tep/goc, đối chiếu qua tep/danh-sach-tep.json.' });
      const blob = new Blob([buildZip(entries)], { type: 'application/zip' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `nha-minh-${new Date().toISOString().slice(0, 10)}.zip`; a.click(); URL.revokeObjectURL(a.href);
      await core().rpc('log_client_event', { p_family: perms.familyId, p_action: 'export', p_detail: { files: files.length } });
      toast.ok(`Đã xuất ${entries.length} mục (${fmtBytes(blob.size)})`);
    } catch (e) { toast.error(e); } finally { setExporting(null); }
  };

  return (
    <div>
      <PageHead title="Sao lưu & xuất dữ liệu" />
      <section className="card">
        <h2>Tải dữ liệu về máy</h2>
        <p className="muted">Xuất mọi dữ liệu bạn được phép xem thành một tệp ZIP (JSON + tệp gốc). Nên làm mỗi tháng và cất vào ổ cứng riêng.</p>
        <button className="btn" disabled={!!exporting} onClick={exportZip}>{exporting ? <><Spinner /> {exporting}</> : 'Xuất ZIP'}</button>
      </section>
      {perms.isAdmin ? (
        <section className="card">
          <h2>Sao lưu tự động hằng đêm</h2>
          <p className="muted">Chạy lúc 02:30 trên GitHub Actions: sao lưu database + tệp, <b>khôi phục thử</b> vào máy chủ tạm để đối chiếu, mã hóa rồi cất vào kho riêng. Chỉ bản khôi phục thử thành công mới được tính là sao lưu thành công.</p>
          {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} /> : (list.data ?? []).length === 0 ? (
            <div className="alert warn">Chưa có bản sao lưu nào được ghi nhận. Làm theo docs/SETUP.md, bước 7.</div>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Lúc</th><th>Loại</th><th>Kết quả</th><th>Dung lượng</th><th>Nơi lưu</th></tr></thead>
              <tbody>{list.data!.map((b) => (
                <tr key={b.id}><td>{fmtDateTime(b.finished_at)}</td><td>{b.kind}</td>
                  <td>{b.status === 'success' && b.verified ? <Badge tone="green">Đã khôi phục thử ✓</Badge> : <Badge tone="red">Lỗi</Badge>}</td>
                  <td>{fmtBytes(b.size_bytes)}</td><td className="faint truncate" style={{ maxWidth: 260 }}>{b.location}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      ) : <p className="faint">Trạng thái sao lưu tự động chỉ quản trị viên xem được.</p>}
    </div>
  );
}

// =====================================================================
export function SettingsPage() {
  const perms = usePerms();
  const { refresh } = useAuth();
  const toast = useToast();
  const data = useLoad(async () => {
    const [fam, ret, cf, mods, used] = await Promise.all([
      unwrap(core().from('families').select('*').eq('id', perms.familyId).single()) as Promise<Family>,
      unwrap(core().from('retention_policies').select('*').order('data_kind')) as Promise<RetentionPolicy[]>,
      unwrap(people().from('custom_fields').select('*').order('sort_order')) as Promise<CustomField[]>,
      unwrap(core().from('modules').select('*').order('no')) as Promise<ModuleRow[]>,
      unwrap(core().rpc('storage_used_bytes', { p_family: perms.familyId })) as Promise<number>,
    ]);
    return { fam, ret, cf, mods, used };
  }, [perms.familyId]);
  const [fam, setFam] = useState<Family | null>(null);
  const [addingField, setAddingField] = useState(false);
  const act = useAction();
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const d = data.data!;
  const f = fam ?? d.fam;
  const usedPct = Math.round((d.used / (d.fam.storage_quota_mb * 1048576)) * 100);

  return (
    <div>
      <PageHead title="Cài đặt" />
      <div className="grid grid-2">
        <section className="card">
          <h2>Gia đình</h2>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void act.run(async () => {
            await unwrap(core().rpc('update_family_settings', { p_family: f.id, p_name: f.name, p_quota_mb: f.storage_quota_mb, p_auto_lock: f.auto_lock_minutes }));
            await refresh(); data.reload(); setFam(null);
          }, 'Đã lưu cài đặt'); }}>
            <label className="field">Tên gia đình<input required maxLength={100} value={f.name} onChange={(e) => setFam({ ...f, name: e.target.value })} /></label>
            <label className="field">Hạn mức dung lượng tệp (MB)<span className="hint">Đã dùng {fmtBytes(d.used)} ({usedPct}%). Gói miễn phí Supabase có 1 GB — đặt tối đa ~900 MB.</span>
              <input type="number" min={1} value={f.storage_quota_mb} onChange={(e) => setFam({ ...f, storage_quota_mb: Number(e.target.value) })} /></label>
            <label className="field">Tự khóa sau (phút không thao tác)<input type="number" min={1} max={240} value={f.auto_lock_minutes} onChange={(e) => setFam({ ...f, auto_lock_minutes: Number(e.target.value) })} /></label>
            <div className="form-actions"><button className="btn" disabled={act.busy || !perms.isAdmin}>Lưu</button></div>
          </form>
        </section>
        <section className="card">
          <h2>Thời hạn lưu giữ trong thùng rác</h2>
          {!perms.isOwner && <p className="faint">Chỉ chủ hệ thống đổi được.</p>}
          <ul className="list">{d.ret.map((r) => <RetentionRow key={r.data_kind} r={r} canEdit={perms.isOwner} familyId={perms.familyId} onSaved={() => { toast.ok('Đã lưu'); data.reload(); }} />)}</ul>
        </section>
      </div>
      <section className="card">
        <div className="card-head"><h2>Trường tùy chỉnh cho hồ sơ</h2><button className="btn small" disabled={!perms.isAdmin} onClick={() => setAddingField(true)}>+ Thêm trường</button></div>
        {d.cf.length === 0 ? <p className="faint">Chưa có. Ví dụ: Nhóm máu, Size áo, Biệt danh hồi nhỏ…</p> : (
          <ul className="list">{d.cf.map((c) => (
            <li key={c.id}><div className="grow"><b>{c.label}</b> <span className="faint">· {c.field_type}{c.options.length ? `: ${c.options.join(', ')}` : ''}</span></div>
              {c.archived ? <Badge>Đã ẩn</Badge> : null}
              <button className="btn ghost small" disabled={!perms.isAdmin || act.busy} onClick={() => act.run(async () => {
                await unwrap(people().from('custom_fields').update({ archived: !c.archived }).eq('id', c.id)); data.reload();
              })}>{c.archived ? 'Hiện lại' : 'Ẩn'}</button></li>
          ))}</ul>
        )}
      </section>
      <section className="card">
        <h2>Các module</h2>
        <p className="faint">Đủ 18 module đã thống nhất. Module chỉ hiện trong ứng dụng khi đã làm xong và được bạn duyệt.</p>
        <div className="table-wrap"><table className="table"><thead><tr><th>#</th><th>Module</th><th>Giai đoạn</th><th>Trạng thái</th></tr></thead>
          <tbody>{d.mods.map((m) => <tr key={m.key}><td>{String(m.no).padStart(2, '0')}</td><td>{m.name}</td><td>{m.phase}</td>
            <td>{m.enabled ? <Badge tone="green">Đang dùng · v{m.version}</Badge> : <Badge>Chưa triển khai</Badge>}</td></tr>)}</tbody></table></div>
      </section>
      {addingField && <CustomFieldForm familyId={perms.familyId} userId={perms.userId} onClose={() => setAddingField(false)} onSaved={() => { setAddingField(false); data.reload(); }} />}
    </div>
  );
}

function RetentionRow({ r, canEdit, familyId, onSaved }: { r: RetentionPolicy; canEdit: boolean; familyId: string; onSaved: () => void }) {
  const [days, setDays] = useState(r.trash_days);
  const act = useAction();
  return (
    <li><div className="grow">{r.label}</div>
      <input type="number" min={7} max={3650} value={days} disabled={!canEdit} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 96 }} aria-label={`Số ngày giữ ${r.label}`} />
      <span className="faint">ngày</span>
      {canEdit && days !== r.trash_days && <button className="btn small" disabled={act.busy} onClick={() => act.run(async () => {
        await unwrap(core().rpc('update_retention', { p_family: familyId, p_kind: r.data_kind, p_days: days })); onSaved();
      })}>Lưu</button>}
    </li>
  );
}

function CustomFieldForm({ familyId, userId, onClose, onSaved }: { familyId: string; userId: string; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(''); const [type, setType] = useState<CustomField['field_type']>('text'); const [opts, setOpts] = useState('');
  const { busy, run } = useAction();
  const key = label.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  return (
    <Modal title="Thêm trường tùy chỉnh" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await unwrap(people().from('custom_fields').insert({ family_id: familyId, field_key: /^[a-z]/.test(key) ? key : `f_${key}`, label: label.trim(),
          field_type: type, options: type === 'select' ? opts.split(',').map((s) => s.trim()).filter(Boolean) : [], created_by: userId }));
        onSaved();
      }, 'Đã thêm trường'); }}>
        <label className="field">Tên trường<input required maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="field">Kiểu<select value={type} onChange={(e) => setType(e.target.value as CustomField['field_type'])}>
          <option value="text">Chữ ngắn</option><option value="long_text">Đoạn văn</option><option value="number">Số</option><option value="date">Ngày</option><option value="select">Chọn từ danh sách</option></select></label>
        {type === 'select' && <label className="field">Các lựa chọn<span className="hint">Cách nhau bằng dấu phẩy</span><input required value={opts} onChange={(e) => setOpts(e.target.value)} /></label>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy || key.length < 2}>Lưu</button></div>
      </form>
    </Modal>
  );
}

// =====================================================================
export function NotificationsPage() {
  const list = useLoad(async () => (await unwrap(core().from('notifications').select('*').order('created_at', { ascending: false }).limit(100))) as NotificationRow[], []);
  const act = useAction();
  const unread = (list.data ?? []).filter((n) => !n.read_at).length;
  return (
    <div>
      <PageHead title="Thông báo" sub="Nhắc sinh nhật, ngày giỗ, hóa đơn, khoản định kỳ, cảnh báo bảo mật và sao lưu.">
        <button className="btn secondary" disabled={!unread || act.busy} onClick={() => act.run(async () => {
          await unwrap(core().rpc('mark_notifications_read', { p_ids: null })); list.reload();
        })}>Đánh dấu đã đọc tất cả</button>
      </PageHead>
      <NotifySettings />
      <div className="card">
        {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : (list.data ?? []).length === 0 ? <Empty icon="🔔">Chưa có thông báo.</Empty> : (
          <ul className="list">{list.data!.map((n) => (
            <li key={n.id} style={{ opacity: n.read_at ? 0.65 : 1 }}>
              <div className="grow">
                <div className="title">{!n.read_at && '● '}{n.link ? <Link to={n.link} onClick={() => core().rpc('mark_notifications_read', { p_ids: [n.id] })}>{n.title}</Link> : n.title}</div>
                {n.body && <div className="muted">{n.body}</div>}
                <div className="faint">{fmtDateTime(n.created_at)}</div>
              </div>
            </li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}
