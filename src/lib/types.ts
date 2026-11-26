// Kiểu dữ liệu khớp với database (supabase/migrations). Cập nhật khi thêm cột.
export type Role = 'owner' | 'admin' | 'backup_admin' | 'adult' | 'child' | 'guest';
export type Visibility = 'private' | 'admins' | 'family';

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
