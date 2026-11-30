// Kiểu dữ liệu khớp với database (supabase/migrations). Cập nhật khi thêm cột.
export type Role = 'owner' | 'admin' | 'backup_admin' | 'adult' | 'child' | 'guest';
export type Visibility = 'private' | 'admins' | 'adults' | 'family';

export interface Membership {
  id: string; family_id: string; family_name: string; role: Role; status: 'active' | 'invited';
  display_name: string; auto_lock_minutes: number;
}
export interface WhoAmI {
  signed_in: boolean; user_id: string; email: string; aal: 'aal1' | 'aal2'; has_mfa: boolean;
  can_bootstrap: boolean; installation_ready: boolean; membership: Membership | null; recovery_codes_left: number;
}

export interface MemberRow {
  id: string; family_id: string; user_id: string; role_key: Role; status: 'invited' | 'active' | 'suspended' | 'removed';
  display_name: string; created_at: string; accepted_at: string | null;
}

export interface Person {
  id: string; family_id: string; owner_id: string; visibility: Visibility; user_id: string | null;
  full_name: string; nickname: string | null; avatar_file_id: string | null; birth_date: string | null;
  birth_date_lunar: boolean; gender: 'nam' | 'nu' | 'khac' | null; hometown: string | null; relation_label: string | null;
  side: 'noi' | 'ngoai' | 'nha_minh' | 'khac' | null; is_deceased: boolean; death_date: string | null; sort_order: number;
  is_protected: boolean; version: number; created_at: string; updated_at: string; created_by: string;
}
export interface PersonDetails {
  id: string; family_id: string; visibility: Visibility; birth_time: string | null; birth_place: string | null;
  phone: string | null; email: string | null; address: string | null; occupation: string | null; workplace: string | null;
  hobbies: string | null; notes: string | null; custom: Record<string, string | number | null>; version: number;
}
export interface Relationship {
  id: string; family_id: string; person_a: string; person_b: string; kind: 'parent' | 'spouse' | 'sibling' | 'other'; label: string | null;
}
export interface PersonEvent {
  id: string; family_id: string; person_id: string; kind: 'birthday' | 'wedding' | 'death_anniversary' | 'anniversary' | 'other';
  title: string; is_lunar: boolean; solar_date: string | null; lunar_day: number | null; lunar_month: number | null;
  origin_year: number | null; remind_days_before: number; auto_generated: boolean; note: string | null;
}
export interface UpcomingEvent {
  event_id: string; person_id: string; person_name: string; kind: PersonEvent['kind']; title: string; next_date: string;
  days_left: number; is_lunar: boolean; lunar_label: string | null; occurrence: number | null;
}
export interface CustomField {
  id: string; family_id: string; field_key: string; label: string; field_type: 'text' | 'long_text' | 'number' | 'date' | 'select';
  options: string[]; sort_order: number; archived: boolean;
}
export interface VersionRow { id: number; record_table: string; record_id: string; version: number; snapshot: Record<string, unknown>; changed_by: string | null; changed_at: string; }
export interface TrashRow { record_table: string; record_id: string; title: string; module_key: string; deleted_at: string; deleted_by: string; delete_batch: string; purge_at: string; is_protected: boolean; }
export interface LogRow { id: number; family_id: string | null; actor: string | null; action: string; module: string; record_table: string | null; record_id: string | null; detail: Record<string, unknown>; status: 'success' | 'failure'; user_agent: string | null; created_at: string; }
export interface NotificationRow { id: string; kind: string; title: string; body: string; link: string | null; created_at: string; read_at: string | null; }
export interface BackupRow { id: number; kind: string; started_at: string; finished_at: string; status: 'success' | 'failure'; location: string; size_bytes: number | null; checksum: string | null; verified: boolean; detail: Record<string, unknown>; }
export interface SessionRow { id: string; created_at: string; updated_at: string | null; user_agent: string | null; ip: string | null; aal: string | null; }
export interface Family { id: string; name: string; timezone: string; storage_quota_mb: number; auto_lock_minutes: number; }
export interface RetentionPolicy { data_kind: string; label: string; trash_days: number; }
export interface ModuleRow { key: string; no: number; name: string; phase: number; version: string; enabled: boolean; }
export interface OwnerTransfer { id: string; family_id: string; from_user: string; to_user: string; status: string; created_at: string; executable_at: string | null; }
export interface EmergencyRequest { id: string; family_id: string; requested_by: string; target_user: string; reason: string; status: string; created_at: string; executable_at: string; }
export interface FileRow { id: string; object_path: string; original_name: string; mime_type: string; size_bytes: number; kind: string; parent_file: string | null; status: string; }

// ---------- Giai đoạn 2 ----------
export interface Account { id: string; family_id: string; owner_id: string; visibility: Visibility; name: string; kind: 'cash' | 'bank' | 'ewallet' | 'credit' | 'savings' | 'other'; opening_balance: number; sort_order: number; archived: boolean; }
export interface AccountBalance { account_id: string; name: string; kind: string; balance: number; }
export interface Category { id: string; family_id: string; kind: 'expense' | 'income'; system_key: string | null; name: string; icon: string; sort_order: number; archived: boolean; }
export interface Transaction {
  id: string; family_id: string; owner_id: string; visibility: Visibility; kind: 'expense' | 'income' | 'transfer'; amount: number;
  occurred_on: string; account_id: string | null; to_account_id: string | null; category_id: string | null; person_id: string | null;
  paid_by: string | null; counterparty: string | null; note: string | null; tags: string[]; receipt_file_id: string | null;
  source: string; source_ref: string | null; created_at: string; created_by: string;
}
export interface SummaryRow { period_start: string; income: number; expense: number; net: number; tx_count: number; }
export interface CategoryTotal { category_id: string | null; name: string; icon: string; total: number; tx_count: number; }
export interface MonthCompare { category_id: string | null; name: string; icon: string; this_month: number; last_month: number; avg_3m: number; change_pct: number | null; is_spike: boolean; }
export interface BudgetRow { id: string; family_id: string; category_id: string | null; amount: number; valid_from: string; valid_to: string | null; }
export interface BudgetStatus { budget_id: string; category_id: string | null; name: string; icon: string; budget: number; spent: number; }
export interface Recurring { id: string; family_id: string; owner_id: string; visibility: Visibility; kind: 'expense' | 'income'; title: string; amount: number; category_id: string | null; account_id: string | null; frequency: 'weekly' | 'monthly' | 'yearly'; every: number; next_due: string; auto_create: boolean; active: boolean; }
export interface SavingsGoal { id: string; family_id: string; owner_id: string; visibility: Visibility; name: string; target_amount: number; target_date: string | null; note: string | null; }
export interface GoalEntry { id: string; goal_id: string; amount: number; entry_date: string; note: string | null; }
export interface Debt { id: string; family_id: string; owner_id: string; visibility: Visibility; direction: 'borrowed' | 'lent'; counterparty: string; principal: number; start_date: string; due_date: string | null; note: string | null; status: 'open' | 'closed'; }
export interface DebtPayment { id: string; debt_id: string; amount: number; paid_on: string; note: string | null; transaction_id: string | null; }
export interface Asset { id: string; family_id: string; owner_id: string; visibility: Visibility; name: string; kind: string; value: number; valued_on: string; note: string | null; }
export interface NetWorth { accounts: number; assets: number; debts_owed: number; loans_receivable: number; net: number; }
export interface UtilityAccount { id: string; family_id: string; owner_id: string; visibility: Visibility; kind: string; name: string; provider: string | null; customer_code: string | null; usage_unit: string | null; due_day: number | null; remind_days_before: number; default_account_id: string | null; archived: boolean; }
export interface BillTrend { period_id: string; utility_id: string; utility_name: string; kind: string; period_month: string; amount: number; usage: number | null; due_date: string | null; paid_on: string | null; prev_amount: number | null; avg_prev3: number | null; change_pct: number | null; is_spike: boolean; status: 'paid' | 'overdue' | 'unpaid'; }
export interface ShoppingList { id: string; family_id: string; owner_id: string; visibility: Visibility; name: string; status: 'open' | 'done'; created_at: string; }
export interface ShoppingItem { id: string; family_id: string; list_id: string; name: string; quantity: number; unit: string | null; expected_price: number | null; actual_price: number | null; for_baby: boolean; proposed_by: string | null; assigned_to: string | null; bought: boolean; bought_at: string | null; bought_by: string | null; transaction_id: string | null; note: string | null; sort_order: number; }
export interface PriceHistory { bought_at: string; quantity: number; unit: string | null; actual_price: number; unit_price: number; list_name: string; }
export interface NotificationPrefs { user_id: string; push_enabled: boolean; quiet_start: string | null; quiet_end: string | null; muted_kinds: string[]; }
