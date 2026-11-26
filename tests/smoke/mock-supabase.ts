// Máy chủ Supabase GIẢ — chỉ để chạy thử giao diện trong trình duyệt tự động (tests/smoke).
// Không dùng trong ứng dụng thật.
/* eslint-disable @typescript-eslint/no-explicit-any */
const FAM = 'f0000000-0000-0000-0000-000000000001';
const ME = 'u0000000-0000-0000-0000-000000000001';
const today = new Date();
const iso = (d: Date) => d.toISOString();
const ymd = (offsetDays: number) => new Date(today.getTime() + offsetDays * 864e5).toISOString().slice(0, 10);

const db: Record<string, any[]> = {
  'people.persons': [
    { id: 'p1', family_id: FAM, owner_id: ME, visibility: 'family', user_id: ME, full_name: 'Nguyễn Thị Hồng', nickname: 'Mẹ Rose', avatar_file_id: null, birth_date: '1999-03-12', birth_date_lunar: false, gender: 'nu', hometown: 'Nam Định', relation_label: 'Mẹ', side: 'nha_minh', is_deceased: false, death_date: null, sort_order: 0, is_protected: true, version: 3, created_at: iso(today), updated_at: iso(today), created_by: ME },
    { id: 'p2', family_id: FAM, owner_id: ME, visibility: 'family', user_id: null, full_name: 'Trần Minh Khang', nickname: 'Bé Bin', avatar_file_id: null, birth_date: '2026-02-10', birth_date_lunar: false, gender: 'nam', hometown: null, relation_label: 'Con trai', side: 'nha_minh', is_deceased: false, death_date: null, sort_order: 1, is_protected: false, version: 1, created_at: iso(today), updated_at: iso(today), created_by: ME },
    { id: 'p3', family_id: FAM, owner_id: ME, visibility: 'family', user_id: null, full_name: 'Lê Thị Bảy', nickname: null, avatar_file_id: null, birth_date: '1938-05-01', birth_date_lunar: true, gender: 'nu', hometown: 'Huế', relation_label: 'Bà ngoại', side: 'ngoai', is_deceased: true, death_date: '2019-04-16', sort_order: 2, is_protected: false, version: 1, created_at: iso(today), updated_at: iso(today), created_by: ME },
    { id: 'p4', family_id: FAM, owner_id: ME, visibility: 'private', user_id: null, full_name: 'Trần Văn Nam', nickname: 'Bố', avatar_file_id: null, birth_date: '1996-11-30', birth_date_lunar: false, gender: 'nam', hometown: 'Hà Nội', relation_label: 'Bố', side: 'nha_minh', is_deceased: false, death_date: null, sort_order: 0, is_protected: false, version: 1, created_at: iso(today), updated_at: iso(today), created_by: ME },
  ],
  'people.person_details': [{ id: 'p1', family_id: FAM, visibility: 'private', birth_time: '06:30:00', birth_place: 'BV Từ Dũ', phone: '0901234567', email: 'rose@example.com', address: 'Q.7, TP.HCM', occupation: 'Sales Admin', workplace: 'VNDC', hobbies: 'May vá, đọc sách', notes: null, custom: { size_ao: 'M' }, version: 2 }],
  'people.relationships': [{ id: 'r1', family_id: FAM, person_a: 'p1', person_b: 'p2', kind: 'parent', label: null }],
  'people.person_events': [
    { id: 'e1', family_id: FAM, person_id: 'p2', kind: 'birthday', title: 'Sinh nhật Bé Bin', is_lunar: false, solar_date: '2026-02-10', lunar_day: null, lunar_month: null, origin_year: 2026, remind_days_before: 3, auto_generated: true, note: null },
    { id: 'e2', family_id: FAM, person_id: 'p3', kind: 'death_anniversary', title: 'Giỗ bà ngoại', is_lunar: true, solar_date: null, lunar_day: 12, lunar_month: 10, origin_year: 2019, remind_days_before: 5, auto_generated: false, note: 'Làm mâm cơm ở quê' },
  ],
  'people.custom_fields': [{ id: 'cf1', family_id: FAM, field_key: 'size_ao', label: 'Size áo', field_type: 'select', options: ['S', 'M', 'L'], sort_order: 0, archived: false }],
  'core.memberships': [
    { id: 'm1', family_id: FAM, user_id: ME, role_key: 'owner', status: 'active', display_name: 'Rose', created_at: iso(today), accepted_at: iso(today) },
    { id: 'm2', family_id: FAM, user_id: 'u2', role_key: 'adult', status: 'active', display_name: 'Bố Nam', created_at: iso(today), accepted_at: iso(today) },
    { id: 'm3', family_id: FAM, user_id: 'u3', role_key: 'guest', status: 'invited', display_name: 'Bà nội', created_at: iso(today), accepted_at: null },
  ],
  'core.notifications': [
    { id: 'n1', kind: 'event_reminder', title: 'Còn 5 ngày: Giỗ bà ngoại', body: '01/12/2026 (12/10 âm lịch)', link: '/thanh-vien/p3', created_at: iso(today), read_at: null },
    { id: 'n2', kind: 'security', title: 'Đăng nhập từ thiết bị mới', body: 'iPhone · Safari', link: '/bao-mat', created_at: iso(today), read_at: null },
  ],
  'core.backups': [{ id: 1, kind: 'nightly', started_at: iso(today), finished_at: iso(today), status: 'success', location: 'github:rose/nha-minh-backup/releases/tag/nightly-20261126', size_bytes: 1843200, checksum: 'ab', verified: true, detail: {} }],
  'core.activity_log': [
    { id: 3, family_id: FAM, actor: ME, action: 'update', module: 'people', record_table: 'people.persons', record_id: 'p1', detail: { fields: ['nickname'] }, status: 'success', user_agent: null, created_at: iso(today) },
    { id: 2, family_id: FAM, actor: ME, action: 'login', module: 'core', record_table: null, record_id: null, detail: { device: 'Windows · Chrome', new_device: false }, status: 'success', user_agent: null, created_at: iso(today) },
    { id: 1, family_id: FAM, actor: ME, action: 'bootstrap', module: 'core', record_table: 'core.families', record_id: FAM, detail: {}, status: 'success', user_agent: null, created_at: iso(today) },
  ],
  'core.record_versions': [{ id: 9, record_table: 'people.persons', record_id: 'p1', version: 2, snapshot: { nickname: 'Hồng' }, changed_by: ME, changed_at: iso(today) }],
  'core.families': [{ id: FAM, name: 'Nhà Mình', timezone: 'Asia/Ho_Chi_Minh', storage_quota_mb: 900, auto_lock_minutes: 15 }],
  'core.retention_policies': [{ data_kind: 'person', label: 'Hồ sơ thành viên', trash_days: 90 }, { data_kind: 'version', label: 'Phiên bản cũ', trash_days: 30 }, { data_kind: 'activity', label: 'Nhật ký hoạt động', trash_days: 730 }],
  'core.modules': [['people', 1, 'Hồ sơ thành viên', 1, true], ['finance', 2, 'Tài chính gia đình', 2, false], ['album', 4, 'Album và kỷ niệm', 3, false], ['notifications', 10, 'Trung tâm thông báo', 1, true]]
    .map(([key, no, name, phase, enabled]) => ({ key, no, name, phase, enabled, version: enabled ? '1.0.0' : '0.0.0' })),
  'core.owner_transfers': [], 'core.emergency_requests': [], 'core.files': [],
};

const rpcs: Record<string, (a: any) => any> = {
  whoami: () => ({ signed_in: true, user_id: ME, email: 'rose@example.com', aal: 'aal2', has_mfa: true, can_bootstrap: false, installation_ready: true, recovery_codes_left: 9,
    membership: { id: 'm1', family_id: FAM, family_name: 'Nhà Mình', role: 'owner', status: 'active', display_name: 'Rose', auto_lock_minutes: 15 } }),
  upcoming_events: () => [
    { event_id: 'e2', person_id: 'p3', person_name: 'Bà ngoại', kind: 'death_anniversary', title: 'Giỗ bà ngoại', next_date: ymd(5), days_left: 5, is_lunar: true, lunar_label: '12/10 âm lịch', occurrence: 7 },
    { event_id: 'e3', person_id: 'p4', person_name: 'Bố', kind: 'birthday', title: 'Sinh nhật Bố', next_date: ymd(4), days_left: 4, is_lunar: false, lunar_label: null, occurrence: 30 },
  ],
  solar_to_lunar: () => [{ lunar_day: 26, lunar_month: 1, lunar_year: 1999, is_leap: false }],
  list_trash: () => [{ record_table: 'people.persons', record_id: 'p9', title: 'Hồ sơ thử', module_key: 'people', deleted_at: iso(today), deleted_by: ME, delete_batch: 'b', purge_at: ymd(90), is_protected: false }],
  my_sessions: () => [{ id: 's1', created_at: iso(today), updated_at: iso(today), user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', ip: '113.161.1.2', aal: 'aal2' }],
  storage_used_bytes: () => 12_582_912,
  register_login: () => false,
};

function query(table: string) {
  let rows = [...(db[table] ?? [])];
  let head = false; let single = false;
  const b: any = {
    select: (_c?: string, o?: any) => { head = !!o?.head; return b; },
    eq: (k: string, v: any) => { rows = rows.filter((r) => r[k] === v); return b; },
    neq: (k: string, v: any) => { rows = rows.filter((r) => r[k] !== v); return b; },
    in: (k: string, vs: any[]) => { rows = rows.filter((r) => vs.includes(r[k])); return b; },
    is: (k: string, v: any) => { rows = rows.filter((r) => r[k] === v); return b; },
    or: () => b, gte: () => b, lte: () => b, order: () => b, limit: () => b,
    insert: () => b, update: () => b,
    single: () => { single = true; return b; }, maybeSingle: () => { single = true; return b; },
    then: (res: any) => res({ data: head ? null : single ? rows[0] ?? null : rows, count: rows.length, error: null }),
  };
  return b;
}

const session = { access_token: 'x', user: { id: ME, email: 'rose@example.com' } };

export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session: (globalThis as any).__signedOut ? null : session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ error: null }), signOut: async () => { (globalThis as any).__signedOut = true; return { error: null }; },
      updateUser: async () => ({ error: null }), resetPasswordForEmail: async () => ({ error: null }), refreshSession: async () => ({}),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2', nextLevel: 'aal2' } }),
        listFactors: async () => ({ data: { totp: [{ id: 'f1' }], all: [] } }),
        challengeAndVerify: async () => ({ error: null }), unenroll: async () => ({}),
        enroll: async () => ({ data: { id: 'f2', totp: { qr_code: '/icon.svg', secret: 'JBSWY3DPEHPK3PXP' } }, error: null }),
      },
    },
    schema: (s: string) => ({
      rpc: async (fn: string, a: any) => ({ data: rpcs[fn] ? rpcs[fn](a) : null, error: null }),
      from: (t: string) => query(`${s}.${t}`),
    }),
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }), upload: async () => ({ error: null }), download: async () => ({ data: null }) }) },
    functions: { invoke: async () => ({ data: { ok: true }, error: null }) },
  };
}
