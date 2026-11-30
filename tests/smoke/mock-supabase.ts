// Ảnh minh họa cho bản xem thử: mỗi tệp một bức tranh phong cảnh vẽ bằng SVG (không tải ảnh thật).
const PALETTES = [['#F2C9A0', '#C97B4A', '#7A4A2E'], ['#BFE0D4', '#6FA58C', '#2F5D4E'], ['#F6D8A8', '#E0A458', '#8B5E3C'], ['#D9C8E8', '#9B7BB8', '#4E3A66'], ['#BFD7EA', '#6B9AC4', '#2E4C6D'], ['#F4C7C3', '#D97C74', '#7D3B35']];
export function demoImg(path: string): string {
  let h = 0; for (const c of String(path)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b, c] = PALETTES[h % PALETTES.length]; const sx = 120 + (h % 160), sy = 70 + (h % 40);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 300'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='#FFF8EE'/></linearGradient></defs><rect width='400' height='300' fill='url(#g)'/><circle cx='${sx}' cy='${sy}' r='28' fill='#FFF3D6'/><path d='M0 210 Q100 ${140 + (h % 50)} 200 200 T400 ${180 + (h % 30)} V300 H0Z' fill='${b}'/><path d='M0 250 Q120 ${210 + (h % 30)} 260 250 T400 240 V300 H0Z' fill='${c}'/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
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
  'people.person_details': [{ id: 'p4', family_id: FAM, visibility: 'family', birth_time: null, birth_place: null, phone: '0912345678', email: null, address: 'Q.7, TP.HCM', occupation: null, workplace: null, hobbies: null, notes: null, custom: {}, version: 1 }, { id: 'p2', family_id: FAM, visibility: 'family', birth_time: '08:15:00', birth_place: 'BV Từ Dũ, TP.HCM', phone: null, email: null, address: '12 Nguyễn Thị Thập, P. Tân Phú, Q.7, TP.HCM', occupation: null, workplace: null, hobbies: null, notes: null, custom: {}, version: 1 }, { id: 'p1', family_id: FAM, visibility: 'private', birth_time: '06:30:00', birth_place: 'BV Từ Dũ', phone: '0901234567', email: 'rose@example.com', address: 'Q.7, TP.HCM', occupation: 'Sales Admin', workplace: 'VNDC', hobbies: 'May vá, đọc sách', notes: null, custom: { size_ao: 'M' }, version: 2 }],
  'people.relationships': [{ id: 'r1', family_id: FAM, person_a: 'p1', person_b: 'p2', kind: 'parent', label: null }, { id: 'r2', family_id: FAM, person_a: 'p4', person_b: 'p2', kind: 'parent', label: null }, { id: 'r3', family_id: FAM, person_a: 'p1', person_b: 'p4', kind: 'spouse', label: null }, { id: 'r4', family_id: FAM, person_a: 'p3', person_b: 'p1', kind: 'parent', label: null }],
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
  'core.owner_transfers': [], 'core.emergency_requests': [], 'core.files': ['fo0','fo1','fo2','fo3','fo4','fo5','fp0','fp1','fp2','ft0','ft1','ft2','ft3','ft4','ft5'].map((id) => ({ id, object_path: `x/${id}`, original_name: `${id}.jpg`, mime_type: 'image/jpeg', parent_file: null })), 'core.notification_prefs': [], 'core.push_subscriptions': [],
  'finance.accounts': [
    { id: 'a1', family_id: FAM, owner_id: ME, visibility: 'family', name: 'Tiền mặt', kind: 'cash', opening_balance: 2000000, sort_order: 0, archived: false },
    { id: 'a2', family_id: FAM, owner_id: ME, visibility: 'family', name: 'Vietcombank', kind: 'bank', opening_balance: 25000000, sort_order: 1, archived: false },
  ],
  'finance.categories': [
    ['c1', 'expense', 'an_uong', 'Ăn uống', '🍜'], ['c2', 'expense', 'con_cai', 'Cho bé', '🍼'], ['c3', 'expense', 'dien_nuoc', 'Điện, nước, hóa đơn', '💡'],
    ['c4', 'expense', 'di_cho', 'Đi chợ', '🥬'], ['c5', 'expense', 'suc_khoe', 'Khám chữa bệnh, thuốc', '🩺'], ['c6', 'income', 'luong', 'Lương', '💼'], ['c7', 'expense', 'vay', 'Vay mượn', '🏦'],
  ].map(([id, kind, system_key, name, icon], i) => ({ id, family_id: FAM, kind, system_key, name, icon, sort_order: i, archived: false })),
  'finance.transactions': [
    { id: 't1', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'expense', amount: 45000, occurred_on: ymd(0), account_id: 'a1', to_account_id: null, category_id: 'c1', person_id: null, paid_by: ME, counterparty: null, note: 'Phở sáng', tags: [], receipt_file_id: null, source: 'manual', source_ref: null, created_at: iso(today), created_by: ME },
    { id: 't2', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'expense', amount: 890000, occurred_on: ymd(0), account_id: 'a2', to_account_id: null, category_id: 'c2', person_id: 'p2', paid_by: ME, counterparty: null, note: 'Sữa Meiji 2 hộp', tags: [], receipt_file_id: 'f1', source: 'shopping', source_ref: null, created_at: iso(today), created_by: ME },
    { id: 't3', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'income', amount: 15000000, occurred_on: ymd(-1), account_id: 'a2', to_account_id: null, category_id: 'c6', person_id: null, paid_by: ME, counterparty: null, note: 'Lương tháng', tags: [], receipt_file_id: null, source: 'recurring', source_ref: null, created_at: iso(today), created_by: ME },
    { id: 't4', family_id: FAM, owner_id: ME, visibility: 'private', kind: 'transfer', amount: 2000000, occurred_on: ymd(-2), account_id: 'a2', to_account_id: 'a1', category_id: null, person_id: null, paid_by: null, counterparty: null, note: null, tags: [], receipt_file_id: null, source: 'manual', source_ref: null, created_at: iso(today), created_by: ME },
  ],
  'finance.recurring': [{ id: 'rc1', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'expense', title: 'Tiền nhà', amount: 6000000, category_id: null, account_id: 'a2', frequency: 'monthly', every: 1, next_due: ymd(-1), auto_create: false, active: true }],
  'finance.budgets': [{ id: 'b1', family_id: FAM, category_id: 'c1', amount: 6000000, valid_from: ymd(-20), valid_to: null }],
  'finance.savings_goals': [{ id: 'g1', family_id: FAM, owner_id: ME, visibility: 'family', name: 'Quỹ học cho Bin', target_amount: 100000000, target_date: '2031-09-01', note: null }],
  'finance.goal_entries': [{ id: 'ge1', goal_id: 'g1', amount: 12000000, entry_date: ymd(-10), note: null }],
  'finance.debts': [{ id: 'd1', family_id: FAM, owner_id: ME, visibility: 'family', direction: 'borrowed', counterparty: 'Chị Hai', principal: 10000000, start_date: ymd(-60), due_date: ymd(120), note: null, status: 'open' }],
  'finance.debt_payments': [{ id: 'dp1', debt_id: 'd1', amount: 3000000, paid_on: ymd(-5), note: null, transaction_id: null }],
  'finance.assets': [{ id: 'as1', family_id: FAM, owner_id: ME, visibility: 'admins', name: 'Xe Vision', kind: 'xe', value: 28000000, valued_on: ymd(-30), note: null }],
  'bills.utility_accounts': [
    { id: 'u1', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'dien', name: 'Điện nhà', provider: 'EVN HCMC', customer_code: 'PE0400012345', usage_unit: 'kWh', due_day: 20, remind_days_before: 3, default_account_id: 'a2', archived: false },
    { id: 'u2', family_id: FAM, owner_id: ME, visibility: 'family', kind: 'internet', name: 'Internet FPT', provider: 'FPT', customer_code: null, usage_unit: null, due_day: 5, remind_days_before: 3, default_account_id: 'a2', archived: false },
  ],
  'album.items': [0, 1, 2, 3, 4, 5].map((i) => ({ id: `ai${i}`, family_id: FAM, owner_id: ME, visibility: i === 5 ? 'private' : 'family', album_id: i < 3 ? 'al1' : null,
    media_type: i === 2 ? 'video' : 'photo', file_id: `fo${i}`, preview_file_id: `fp${i}`, thumb_file_id: `ft${i}`, taken_at: new Date(today.getTime() - i * 20 * 864e5).toISOString(),
    caption: i === 0 ? 'Bin bốc cây bút' : null, place: null, is_favorite: i === 1, duration_seconds: i === 2 ? 42 : null, created_at: iso(today) })),
  'album.albums': [{ id: 'al1', family_id: FAM, owner_id: ME, visibility: 'family', title: 'Thôi nôi Bin', event_date: ymd(-40), is_protected: false }],
  'album.item_people': [{ item_id: 'ai0', person_id: 'p2' }],
  'baby.growth': [{ id: 'g1', person_id: 'p2', measured_on: ymd(-200), weight_kg: 3.2, height_cm: 50, head_cm: 34, note: 'Lúc sinh', owner_id: ME }, { id: 'g2', person_id: 'p2', measured_on: ymd(-100), weight_kg: 6.8, height_cm: 63, head_cm: null, note: null, owner_id: ME }, { id: 'g3', person_id: 'p2', measured_on: ymd(-5), weight_kg: 9.1, height_cm: 72.5, head_cm: 45, note: null, owner_id: ME }],
  'time_capsule.entries': [{ id: 'te1', capsule_id: 'c1', author_id: ME, body: 'Bin ơi, hôm nay con tròn 9 tháng…', file_id: null, created_at: iso(today) }],
  'health.records_v': [{ id: 'hr0', owner_id: ME, visibility: 'private', person_id: 'p2', kind: 'di_ung', title: 'Dị ứng đạm sữa bò', occurred_on: ymd(-120), facility: null, doctor: null, notes: null, file_ids: [] }, { id: 'hr1', owner_id: ME, visibility: 'private', person_id: 'p2', kind: 'kham', title: 'Khám nhi định kỳ', occurred_on: ymd(-3), facility: 'BV Nhi Đồng 1', doctor: 'Lan', notes: 'Dặn uống nhiều nước', file_ids: ['fo0'] }],
  'health.medications': [{ id: 'hm1', owner_id: ME, visibility: 'private', person_id: 'p2', name: 'Siro ho Prospan', dosage_text: '2,5 ml × 2 lần/ngày sau ăn', times: ['08:00', '20:00'], start_on: ymd(-2), end_on: ymd(5), prescribed_by: 'BS Lan', notes: null, active: true }],
  'health.vaccinations': [{ id: 'hv0', owner_id: ME, visibility: 'private', person_id: 'p2', vaccine: 'Lao (BCG)', dose_no: 1, given_on: '2026-02-11', next_due_on: null, place: 'BV Từ Dũ', notes: null, file_ids: [] }, { id: 'hv2', owner_id: ME, visibility: 'private', person_id: 'p2', vaccine: '6 trong 1', dose_no: 2, given_on: ymd(-30), next_due_on: ymd(5), place: 'VNVC Q.7', notes: null, file_ids: [] }, { id: 'hv1', owner_id: ME, visibility: 'private', person_id: 'p2', vaccine: '6 trong 1', dose_no: 3, given_on: null, next_due_on: ymd(5), place: 'VNVC', notes: null, file_ids: [] }],
  'calendar.events': [{ id: 'ev1', owner_id: ME, visibility: 'family', title: 'Đưa Bin đi bơi', category: 'gia_dinh', starts_at: iso(today), ends_at: null, all_day: false, location: 'Hồ bơi Q7', notes: null, recurrence: 'weekly', recur_until: null, remind_minutes: [30] }],
  'home.items': [{ id: 'hi1', owner_id: ME, visibility: 'family', name: 'Máy lạnh phòng ngủ', category: 'dien_lanh', brand: 'Daikin', model: 'FTKB25', serial_no: null, location: 'Phòng ngủ', purchased_on: ymd(-700), price: 8900000, shop: 'Điện Máy Xanh', warranty_until: ymd(20), file_ids: [], notes: null }],
  'home.maintenance': [{ id: 'mt1', owner_id: ME, visibility: 'family', item_id: 'hi1', title: 'Vệ sinh máy lạnh', every_months: 6, next_due_on: ymd(2), last_done_on: ymd(-180), notes: null }],
  'home.service_log': [{ id: 'sl1', item_id: 'hi1', done_on: ymd(-180), title: 'Vệ sinh máy lạnh', cost: 250000, vendor: 'Điện lạnh Hùng', notes: null }],
  'documents.documents_v': [
    { id: 'dc3', owner_id: ME, visibility: 'family', person_id: 'p2', kind: 'khai_sinh', title: 'Giấy khai sinh của Bin', number_last4: '0215', issued_on: '2026-02-20', expires_on: null, issuer: 'UBND P. Tân Phú', storage_place: 'Bìa hồ sơ xanh, tủ sách', notes: null, file_ids: ['fo2'], is_protected: true, days_to_expiry: null },
    { id: 'dc4', owner_id: ME, visibility: 'family', person_id: 'p2', kind: 'bao_hiem_y_te', title: 'Thẻ BHYT trẻ em', number_last4: '4521', issued_on: '2026-02-25', expires_on: '2032-02-09', issuer: 'BHXH Q.7', storage_place: 'Ví của mẹ', notes: null, file_ids: ['fo3'], is_protected: true, days_to_expiry: 1898 },{ id: 'dc1', owner_id: ME, visibility: 'private', person_id: 'p1', kind: 'cccd', title: 'CCCD của mẹ', number_last4: '6789', issued_on: '2021-05-01', expires_on: ymd(40), issuer: 'Cục CS QLHC', storage_place: 'Tủ sắt phòng ngủ', notes: null, file_ids: ['fo1'], is_protected: true, days_to_expiry: 40 },
    { id: 'dc2', owner_id: ME, visibility: 'family', person_id: null, kind: 'so_do', title: 'Sổ hồng căn hộ', number_last4: null, issued_on: null, expires_on: null, issuer: null, storage_place: 'Két sắt', notes: null, file_ids: [], is_protected: true, days_to_expiry: null }],
  'family_vault.keys': [],
  'tasks.tasks': [{ id: 'tk1', owner_id: ME, visibility: 'family', title: 'Đổ rác', notes: null, category: 'viec_nha', assignee: ME, due_on: ymd(0), priority: 2, status: 'todo', recurrence: 'daily', points: 2, done_at: null, done_by: null },
    { id: 'tk2', owner_id: ME, visibility: 'family', title: 'Đóng học phí', notes: null, category: 'giay_to', assignee: 'u2', due_on: ymd(-1), priority: 1, status: 'todo', recurrence: 'none', points: 0, done_at: null, done_by: null },
    { id: 'tk3', owner_id: ME, visibility: 'family', title: 'Tưới cây', notes: null, category: 'viec_nha', assignee: ME, due_on: ymd(0), priority: 3, status: 'done', recurrence: 'daily', points: 5, done_at: iso(today), done_by: ME }],
  'notebook.recipes': [{ id: 'rc1', owner_id: ME, visibility: 'family', title: 'Cháo bí đỏ', ingredients: 'Bí đỏ 100g\nGạo 2 thìa\nThịt bằm 30g', steps: 'Nấu cháo nhừ rồi cho bí', servings: 1, minutes: 40, tags: ['ăn dặm'], for_baby: true, source: null }],
  'notebook.meal_plans': [{ id: 'mp1', owner_id: ME, visibility: 'family', plan_date: ymd(0), meal: 'trua', recipe_id: 'rc1', title: null, note: null }],
  'notebook.notes': [{ id: 'nt1', owner_id: ME, visibility: 'family', title: 'Wifi cho khách', body: 'Mạng: NhaMinh-Guest', pinned: true, color: 'vang', tags: ['nha'], updated_at: iso(today) }],
  'finance.imports': [{ id: 'im1', file_name: 'saoke-thang10.csv', rows_total: 42, rows_inserted: 40, rows_duplicate: 2, date_from: ymd(-60), date_to: ymd(-30), created_at: iso(today), account_id: 'a2' }],
  'inbox.items': [
    { id: 'in1', owner_id: ME, visibility: 'family', source: 'chia_se', body: 'Tiền điện tháng 11: 1.245.000đ, hạn 5/12', url: null, file_ids: ['fo0'], status: 'moi', assignee: null, suggested_kind: 'hoa_don', due_hint: ymd(8), converted_table: null, converted_id: null, created_at: iso(today), created_by: ME, handled_at: null },
    { id: 'in2', owner_id: 'u2', visibility: 'family', source: 'giong_noi', body: 'Mai họp phụ huynh lúc 7 giờ', url: null, file_ids: [], status: 'moi', assignee: null, suggested_kind: 'lich', due_hint: ymd(1), converted_table: null, converted_id: null, created_at: iso(today), created_by: 'u2', handled_at: null },
  ],
  'ai.usage': [{ id: 'au1', purpose: 'chat', provider: 'openai', model: 'gpt-test', cost_usd: 0.0012, est_cost_usd: 0.004, status: 'ok', created_at: iso(today), input_tokens: 300, output_tokens: 220 }],
  'shopping.lists': [{ id: 'l1', family_id: FAM, owner_id: ME, visibility: 'family', name: 'Đi siêu thị cuối tuần', status: 'open', created_at: iso(today) }],
  'shopping.items': [
    { id: 'i1', family_id: FAM, list_id: 'l1', name: 'Sữa Meiji', quantity: 2, unit: 'hộp', expected_price: 900000, actual_price: null, for_baby: true, proposed_by: ME, assigned_to: 'u2', bought: false, bought_at: null, bought_by: null, transaction_id: null, note: 'Loại 800g', sort_order: 0 },
    { id: 'i2', family_id: FAM, list_id: 'l1', name: 'Nước rửa chén', quantity: 1, unit: 'chai', expected_price: 40000, actual_price: null, for_baby: false, proposed_by: 'u2', assigned_to: null, bought: false, bought_at: null, bought_by: null, transaction_id: null, note: null, sort_order: 1 },
    { id: 'i3', family_id: FAM, list_id: 'l1', name: 'Trứng gà', quantity: 10, unit: 'quả', expected_price: 35000, actual_price: 33000, for_baby: false, proposed_by: ME, assigned_to: null, bought: true, bought_at: iso(today), bought_by: ME, transaction_id: 't9', note: null, sort_order: 2 },
  ],
};
const m = (n: number) => { const d = new Date(today); d.setDate(1); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10); };

const rpcs: Record<string, (a: any) => any> = {
  'ai.status': () => [{ enabled: true, provider: 'openai', model: 'gpt-test', can_use: true, reason: null, month_spent_usd: 0.42, monthly_budget_usd: 2, per_request_max_usd: 0.05,
    my_requests_today: 1, daily_requests_per_user: 20, allow_images: true, price_in_per_mtok: 0.15, price_out_per_mtok: 0.6, max_output_tokens: 800, usd_vnd_rate: 25000, allowed_roles: ['owner', 'adult'] }],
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
  summary: (a: any) => a.p_grain === 'month' && a.p_from === a.p_to?.slice(0, 8) + '01'
    ? [{ period_start: a.p_from, income: 15000000, expense: 9435000, net: 5565000, tx_count: 24 }]
    : [5, 4, 3, 2, 1, 0].map((n) => ({ period_start: m(n), income: 15000000 + n * 300000, expense: 8000000 + ((n * 1300000) % 4000000), net: 0, tx_count: 20 })),
  by_category: () => [{ category_id: 'c1', name: 'Ăn uống', icon: '🍜', total: 4200000, tx_count: 31 }, { category_id: 'c2', name: 'Cho bé', icon: '🍼', total: 2890000, tx_count: 6 },
    { category_id: 'c3', name: 'Điện, nước, hóa đơn', icon: '💡', total: 1545000, tx_count: 3 }, { category_id: null, name: 'Chưa phân loại', icon: '•', total: 800000, tx_count: 2 }],
  account_balances: () => [{ account_id: 'a1', name: 'Tiền mặt', kind: 'cash', balance: 1955000 }, { account_id: 'a2', name: 'Vietcombank', kind: 'bank', balance: 31240000 }],
  budget_status: () => [{ budget_id: 'b1', category_id: 'c1', name: 'Ăn uống', icon: '🍜', budget: 6000000, spent: 5200000 }, { budget_id: 'b2', category_id: null, name: 'Tổng chi cả tháng', icon: 'Σ', budget: 9000000, spent: 9435000 }],
  month_compare: () => [{ category_id: 'c1', name: 'Ăn uống', icon: '🍜', this_month: 4200000, last_month: 3900000, avg_3m: 4000000, change_pct: 5, is_spike: false },
    { category_id: 'c5', name: 'Khám chữa bệnh, thuốc', icon: '🩺', this_month: 1800000, last_month: 300000, avg_3m: 400000, change_pct: 350, is_spike: true }],
  suggest_category: () => [{ category_id: 'c1', score: 3 }],
  net_worth: () => [{ accounts: 33195000, assets: 28000000, debts_owed: 7000000, loans_receivable: 0, net: 54195000 }],
  period_trends: () => [
    { period_id: 'bp1', utility_id: 'u1', utility_name: 'Điện nhà', kind: 'dien', period_month: m(0), amount: 1245000, usage: 412, due_date: ymd(3), paid_on: null, prev_amount: 820000, avg_prev3: 800000, change_pct: 56, is_spike: true, status: 'unpaid' },
    { period_id: 'bp2', utility_id: 'u1', utility_name: 'Điện nhà', kind: 'dien', period_month: m(1), amount: 820000, usage: 290, due_date: ymd(-27), paid_on: ymd(-29), prev_amount: 790000, avg_prev3: 780000, change_pct: 5, is_spike: false, status: 'paid' },
    { period_id: 'bp3', utility_id: 'u1', utility_name: 'Điện nhà', kind: 'dien', period_month: m(2), amount: 790000, usage: 281, due_date: ymd(-57), paid_on: ymd(-58), prev_amount: 760000, avg_prev3: null, change_pct: null, is_spike: false, status: 'paid' },
    { period_id: 'bp4', utility_id: 'u2', utility_name: 'Internet FPT', kind: 'internet', period_month: m(0), amount: 300000, usage: null, due_date: ymd(-2), paid_on: null, prev_amount: 300000, avg_prev3: 300000, change_pct: 0, is_spike: false, status: 'overdue' },
  ],
  my_permissions: () => ['people', 'finance', 'bills', 'shopping', 'album', 'baby', 'family_tree', 'time_capsule', 'notifications', 'health', 'calendar', 'home', 'documents', 'vault', 'tasks', 'notebook', 'inbox', 'assistant']
    .flatMap((m) => ['view', 'create', 'edit', 'delete', 'download', 'share'].map((a) => ({ module_key: m, action: a }))),
  album_summary: () => [{ album_id: 'al1', title: 'Thôi nôi Bin', event_date: ymd(-40), visibility: 'family', owner_id: ME, item_count: 3, cover_thumb: 'ft0', first_at: iso(today), last_at: iso(today), is_protected: false }],
  on_this_day: () => [{ item_id: 'ai3', years_ago: 1, taken_at: iso(today), thumb_file_id: 'ft3', caption: null, media_type: 'photo' }],
  set_people: () => null,
  timeline: () => [
    { kind: 'milestone', record_id: 'm1', on_date: ymd(-3), title: 'Bước đi đầu tiên', body: 'Đi được 3 bước tới chỗ mẹ', thumb_file_id: 'ft0', sub_kind: 'di' },
    { kind: 'diary', record_id: 'd1', on_date: ymd(-4), title: null, body: 'Hôm nay Bin gọi “mẹ”', thumb_file_id: null, sub_kind: 'vui' },
    { kind: 'growth', record_id: 'g3', on_date: ymd(-5), title: null, body: '9.1 kg · 72.5 cm', thumb_file_id: null, sub_kind: null },
    { kind: 'photo', record_id: 'ai0', on_date: ymd(-6), title: null, body: 'Bin bốc cây bút', thumb_file_id: 'ft0', sub_kind: 'photo' },
  ],
  tree_data: () => [{ persons: db['people.persons'], relationships: db['people.relationships'].map((r: any) => ({ id: r.id, a: r.person_a, b: r.person_b, kind: r.kind, label: r.label })) }],
  list: () => [
    { capsule_id: 'c1', title: 'Gửi Bin năm 18 tuổi', owner_id: ME, for_person_id: 'p2', recipients: [], open_on: '2044-02-10', sealed_at: null, entry_count: 2, my_entries: 1, is_open: false, can_read: false, days_left: 6280, is_protected: false },
    { capsule_id: 'c2', title: 'Nhà mình 5 năm nữa', owner_id: 'u2', for_person_id: null, recipients: [], open_on: ymd(40), sealed_at: iso(today), entry_count: 4, my_entries: 1, is_open: false, can_read: false, days_left: 40, is_protected: true },
  ],
  agenda: () => [
    { source: 'event', ref_id: 'ev1', title: 'Đưa Bin đi bơi', starts_at: iso(today), ends_at: null, all_day: false, category: 'gia_dinh', link: '/lich', detail: 'Hồ bơi Q7' },
    { source: 'person_event', ref_id: 'e2', title: 'Giỗ bà ngoại', starts_at: ymd(5) + 'T00:00:00+07:00', ends_at: null, all_day: true, category: 'ky_niem', link: '/thanh-vien/p3', detail: '12/10 âm lịch' },
    { source: 'vaccine', ref_id: 'hv1', title: 'Tiêm: 6 trong 1 (mũi 3)', starts_at: ymd(5) + 'T00:00:00+07:00', ends_at: null, all_day: true, category: 'kham', link: '/suc-khoe', detail: null },
    { source: 'task', ref_id: 'tk1', title: 'Đổ rác', starts_at: ymd(0) + 'T00:00:00+07:00', ends_at: null, all_day: true, category: 'gia_dinh', link: '/cong-viec', detail: null },
  ],
  points_board: () => [{ user_id: ME, display_name: 'Rose', done_count: 3, points: 9 }],
  status: () => [{ has_vault: false, item_count: 0, locked_until: null, auto_lock_minutes: null }],
  reveal_number: (a: any) => ({ dc3: '079 2026 000 215', dc4: 'TE1 79 79 2600 4521', dc1: '0791 2345 6789' } as Record<string, string>)[a.p_id] ?? '0791 2345 6789',
  search: (a: any) => (String(a.p_q).length < 2 ? [] : [
    { module: 'finance', title: 'Phở sáng', snippet: '45.000 đ · hôm nay', link: '/tai-chinh?tab=transactions', at: iso(today) },
    { module: 'notebook', title: 'Cháo bí đỏ', snippet: 'Công thức', link: '/so-tay', at: iso(today) },
    { module: 'home', title: 'Máy lạnh phòng ngủ', snippet: 'Daikin FTKB25', link: '/nha-cua', at: iso(today) }]),
  permission_matrix: () => ['backup_admin', 'adult', 'child', 'guest'].flatMap((r) => [['people', 'Hồ sơ thành viên', 1], ['finance', 'Tài chính gia đình', 2], ['album', 'Album và kỷ niệm', 4], ['tasks', 'Công việc gia đình', 13]]
    .map(([k, n, no]) => ({ role_key: r, module_key: k, module_name: n, module_no: no, actions: r === 'guest' ? [] : r === 'child' ? (k === 'album' || k === 'tasks' ? ['view'] : []) : ['create', 'delete', 'download', 'edit', 'share', 'view'] }))),
  set_role_permission: () => null,
  system_health: () => ({ db_bytes: 48_000_000, db_limit_bytes: 524288000, storage_bytes: 12_582_912, storage_quota_bytes: 943718400, files: 37,
    last_backup: { at: iso(today), status: 'success', verified: true, kind: 'nightly' }, last_verified_backup_at: iso(today), column_key: true, cron: true, push_devices: 2, push_pending: 0,
    ai_enabled: false, ai_month_spent_usd: 0, trash_items: 1, members: 2, admins: 1, admins_with_mfa: 1, has_backup_admin: false, modules_enabled: 18, activity_chain_ok: true }),
  import_statement: (a: any) => [{ import_id: 'im2', inserted: a.p_rows.length - 1, duplicates: 1 }],
  counts: () => [{ status: 'moi', n: 2 }, { status: 'xong', n: 5 }],
  save_settings: () => null,
  price_history: () => [{ bought_at: iso(today), quantity: 2, unit: 'hộp', actual_price: 880000, unit_price: 440000, list_name: 'Siêu thị' }, { bought_at: ymd(-30), quantity: 1, unit: 'hộp', actual_price: 465000, unit_price: 465000, list_name: 'Đi chợ' }],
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
    or: () => b, gte: () => b, lte: () => b, order: () => b, limit: () => b, range: () => b,
    insert: () => b, update: () => b, upsert: () => b,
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
      rpc: async (fn: string, a: any) => ({ data: rpcs[`${s}.${fn}`] ? rpcs[`${s}.${fn}`](a) : rpcs[fn] ? rpcs[fn](a) : null, error: null }),
      from: (t: string) => query(`${s}.${t}`),
    }),
    storage: { from: () => ({ createSignedUrl: async (p: string) => ({ data: { signedUrl: demoImg(p) }, error: null }), createSignedUrls: async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: demoImg(p) })), error: null }), upload: async () => ({ error: null }), download: async () => ({ data: null }) }) },
    functions: { invoke: async (name: string, o: any) => {
      if (name !== 'ai-assist') return { data: { ok: true }, error: null };
      const b = o?.body ?? {};
      if (b.action === 'providers') return { data: { configured: { openai: true, anthropic: false, gemini: false } }, error: null };
      if (b.action === 'estimate') return { data: { can_use: true, reason: null, provider: 'openai', model: 'gpt-test', input_tokens: 420, max_output_tokens: 800, est_usd: 0.000543, est_vnd: 14, month_spent_usd: 0.42, monthly_budget_usd: 2, key_configured: true }, error: null };
      return { data: { text: b.task === 'receipt' ? '{"amount": 1245000, "date": "2026-11-20", "merchant": "EVN HCMC"}' : 'Tháng này chi cho Ăn uống chiếm 45%…', cost_usd: 0.0003, input_tokens: 400, output_tokens: 120 }, error: null };
    } },
  };
}
