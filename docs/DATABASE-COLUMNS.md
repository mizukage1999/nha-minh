# Cấu trúc database — chi tiết từng cột

_Tự sinh từ migration bằng scripts/gen-db-docs.sql. Không sửa tay._


## ai.settings

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| family_id | uuid | có |  |
| enabled | boolean | có | false |
| provider | text | có | 'none'::text |
| model | text | có | ''::text |
| price_in_per_mtok | numeric | có | 0 |
| price_out_per_mtok | numeric | có | 0 |
| monthly_budget_usd | numeric | có | 0 |
| per_request_max_usd | numeric | có | 0.05 |
| daily_requests_per_user | smallint | có | 20 |
| max_output_tokens | integer | có | 800 |
| allowed_roles | ARRAY | có | '{owner}'::text[] |
| allow_images | boolean | có | false |
| usd_vnd_rate | integer | có | 25000 |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |

## ai.usage

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| user_id | uuid |  |  |
| purpose | text | có |  |
| provider | text | có |  |
| model | text | có |  |
| est_cost_usd | numeric | có |  |
| input_tokens | integer |  |  |
| output_tokens | integer |  |  |
| cost_usd | numeric |  |  |
| status | text | có | 'reserved'::text |
| error | text |  |  |
| created_at | timestamp with time zone | có | now() |
| finished_at | timestamp with time zone |  |  |

## album.albums

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| title | text | có |  |
| description | text |  |  |
| event_date | date |  |  |
| place | text |  |  |
| cover_item_id | uuid |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## album.item_people

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| item_id | uuid | có |  |
| person_id | uuid | có |  |
| family_id | uuid | có |  |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |

## album.items

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| album_id | uuid |  |  |
| media_type | text | có |  |
| file_id | uuid | có |  |
| preview_file_id | uuid |  |  |
| thumb_file_id | uuid |  |  |
| taken_at | timestamp with time zone |  |  |
| width | integer |  |  |
| height | integer |  |  |
| duration_seconds | numeric |  |  |
| caption | text |  |  |
| place | text |  |  |
| is_favorite | boolean | có | false |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## baby.diary

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| person_id | uuid | có |  |
| entry_date | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| body | text | có |  |
| mood | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## baby.growth

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| person_id | uuid | có |  |
| measured_on | date | có |  |
| weight_kg | numeric |  |  |
| height_cm | numeric |  |  |
| head_cm | numeric |  |  |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## baby.milestones

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| person_id | uuid | có |  |
| kind | text | có |  |
| title | text | có |  |
| occurred_on | date | có |  |
| note | text |  |  |
| album_item_id | uuid |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## bills.periods

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| utility_id | uuid | có |  |
| period_month | date | có |  |
| amount | bigint | có |  |
| usage | numeric |  |  |
| due_date | date |  |  |
| paid_on | date |  |  |
| transaction_id | uuid |  |  |
| receipt_file_id | uuid |  |  |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## bills.utility_accounts

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| kind | text | có |  |
| name | text | có |  |
| provider | text |  |  |
| customer_code | text |  |  |
| usage_unit | text |  |  |
| due_day | smallint |  |  |
| remind_days_before | smallint | có | 3 |
| default_account_id | uuid |  |  |
| archived | boolean | có | false |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## calendar.events

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| title | text | có |  |
| category | text | có | 'gia_dinh'::text |
| starts_at | timestamp with time zone | có |  |
| ends_at | timestamp with time zone |  |  |
| all_day | boolean | có | false |
| location | text |  |  |
| notes | text |  |  |
| person_ids | ARRAY | có | '{}'::uuid[] |
| recurrence | text | có | 'none'::text |
| recur_until | date |  |  |
| remind_minutes | ARRAY | có | '{60}'::integer[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## core.activity_log

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | bigint | có |  |
| family_id | uuid |  |  |
| actor | uuid |  |  |
| action | text | có |  |
| module | text | có |  |
| record_table | text |  |  |
| record_id | uuid |  |  |
| detail | jsonb | có | '{}'::jsonb |
| status | text | có | 'success'::text |
| user_agent | text |  |  |
| created_at | timestamp with time zone | có | clock_timestamp() |
| prev_hash | text |  |  |
| hash | text | có |  |

## core.backups

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | bigint | có |  |
| kind | text | có |  |
| started_at | timestamp with time zone | có |  |
| finished_at | timestamp with time zone | có | now() |
| status | text | có |  |
| location | text | có |  |
| size_bytes | bigint |  |  |
| checksum | text |  |  |
| verified | boolean | có | false |
| detail | jsonb | có | '{}'::jsonb |

## core.emergency_requests

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| requested_by | uuid | có |  |
| target_user | uuid | có |  |
| reason | text | có |  |
| status | text | có | 'waiting'::text |
| created_at | timestamp with time zone | có | now() |
| executable_at | timestamp with time zone | có | (now() + '48:00:00'::interval) |
| finished_at | timestamp with time zone |  |  |

## core.families

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| name | text | có |  |
| timezone | text | có | 'Asia/Ho_Chi_Minh'::text |
| storage_quota_mb | integer | có | 900 |
| auto_lock_minutes | integer | có | 15 |
| created_at | timestamp with time zone | có | now() |
| updated_at | timestamp with time zone | có | now() |

## core.file_access_rules

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| module_key | text | có |  |
| check_function | text | có |  |

## core.file_links

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| file_id | uuid | có |  |
| record_table | text | có |  |
| record_id | uuid | có |  |
| role | text | có | 'attachment'::text |
| created_at | timestamp with time zone | có | now() |

## core.file_lock_rules

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| module_key | text | có |  |
| check_function | text | có |  |

## core.files

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| bucket | text | có | 'family-files'::text |
| object_path | text | có |  |
| original_name | text | có |  |
| mime_type | text | có |  |
| size_bytes | bigint | có |  |
| sha256 | text | có |  |
| kind | text | có | 'original'::text |
| parent_file | uuid |  |  |
| status | text | có | 'pending'::text |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## core.installation

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | boolean | có | true |
| owner_email | text | có |  |
| created_at | timestamp with time zone | có | now() |

## core.known_devices

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| user_id | uuid | có |  |
| device_hash | text | có |  |
| label | text | có |  |
| first_seen | timestamp with time zone | có | now() |
| last_seen | timestamp with time zone | có | now() |

## core.memberships

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| user_id | uuid | có |  |
| role_key | text | có |  |
| status | text | có | 'invited'::text |
| display_name | text | có |  |
| invited_by | uuid |  |  |
| created_at | timestamp with time zone | có | now() |
| accepted_at | timestamp with time zone |  |  |
| updated_at | timestamp with time zone | có | now() |

## core.modules

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| key | text | có |  |
| no | smallint | có |  |
| name | text | có |  |
| phase | smallint | có |  |
| version | text | có | '0.0.0'::text |
| enabled | boolean | có | false |
| depends_on | ARRAY | có | '{}'::text[] |
| settings | jsonb | có | '{}'::jsonb |
| updated_at | timestamp with time zone | có | now() |

## core.notification_deliveries

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | bigint | có |  |
| notification_id | uuid | có |  |
| subscription_id | uuid |  |  |
| channel | text | có | 'push'::text |
| status | text | có |  |
| detail | text |  |  |
| attempted_at | timestamp with time zone | có | now() |

## core.notification_prefs

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| user_id | uuid | có |  |
| push_enabled | boolean | có | true |
| quiet_start | time without time zone |  | '22:00:00'::time without time zone |
| quiet_end | time without time zone |  | '06:30:00'::time without time zone |
| muted_kinds | ARRAY | có | '{}'::text[] |
| updated_at | timestamp with time zone | có | now() |

## core.notifications

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid |  |  |
| user_id | uuid | có |  |
| kind | text | có |  |
| title | text | có |  |
| body | text | có | ''::text |
| link | text |  |  |
| dedupe_key | text |  |  |
| created_at | timestamp with time zone | có | now() |
| read_at | timestamp with time zone |  |  |
| push_state | text | có | 'pending'::text |
| push_attempts | integer | có | 0 |

## core.owner_transfers

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| from_user | uuid | có |  |
| to_user | uuid | có |  |
| status | text | có | 'pending'::text |
| created_at | timestamp with time zone | có | now() |
| accepted_at | timestamp with time zone |  |  |
| executable_at | timestamp with time zone |  |  |
| finished_at | timestamp with time zone |  |  |

## core.push_subscriptions

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| user_id | uuid | có |  |
| endpoint | text | có |  |
| p256dh | text | có |  |
| auth_key | text | có |  |
| device_label | text | có | ''::text |
| created_at | timestamp with time zone | có | now() |
| last_success_at | timestamp with time zone |  |  |
| failures | integer | có | 0 |

## core.record_shares

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| record_table | text | có |  |
| record_id | uuid | có |  |
| grantee_user | uuid | có |  |
| actions | ARRAY | có |  |
| expires_at | timestamp with time zone |  |  |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |

## core.record_versions

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | bigint | có |  |
| family_id | uuid |  |  |
| record_table | text | có |  |
| record_id | uuid | có |  |
| version | integer | có |  |
| snapshot | jsonb | có |  |
| changed_by | uuid |  |  |
| changed_at | timestamp with time zone | có | now() |

## core.recovery_codes

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| user_id | uuid | có |  |
| code_hash | text | có |  |
| created_at | timestamp with time zone | có | now() |
| used_at | timestamp with time zone |  |  |

## core.retention_policies

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| data_kind | text | có |  |
| label | text | có |  |
| trash_days | integer | có |  |

## core.role_permissions

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| role_key | text | có |  |
| module_key | text | có |  |
| action | text | có |  |

## core.roles

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| key | text | có |  |
| name | text | có |  |
| rank | integer | có |  |
| description | text | có |  |

## core.storage_purge_queue

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| object_path | text | có |  |
| bucket | text | có |  |
| queued_at | timestamp with time zone | có | now() |

## core.trash_children

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| parent_table | text | có |  |
| child_table | text | có |  |
| fk_column | text | có |  |

## core.trash_tables

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| table_name | text | có |  |
| module_key | text | có |  |
| data_kind | text | có |  |
| title_column | text | có |  |

## documents.documents

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'private'::text |
| person_id | uuid |  |  |
| kind | text | có |  |
| title | text | có |  |
| number | text |  |  |
| number_enc | bytea |  |  |
| number_last4 | text |  |  |
| issued_on | date |  |  |
| expires_on | date |  |  |
| issuer | text |  |  |
| storage_place | text |  |  |
| notes | text |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| remind_days | ARRAY | có | '{60,30,7}'::integer[] |
| is_protected | boolean | có | true |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## family_vault.items

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| ciphertext | text | có |  |
| iv | text | có |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## family_vault.keys

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| user_id | uuid | có |  |
| family_id | uuid | có |  |
| kdf | text | có | 'PBKDF2-SHA256'::text |
| kdf_iterations | integer | có |  |
| salt | text | có |  |
| wrapped_key | text | có |  |
| wrap_iv | text | có |  |
| recovery_wrapped_key | text | có |  |
| recovery_iv | text | có |  |
| recovery_salt | text | có |  |
| auto_lock_minutes | smallint | có | 5 |
| created_at | timestamp with time zone | có | now() |
| updated_at | timestamp with time zone | có | now() |
| failed_unlocks | integer | có | 0 |
| locked_until | timestamp with time zone |  |  |

## finance.accounts

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| name | text | có |  |
| kind | text | có | 'cash'::text |
| opening_balance | bigint | có | 0 |
| sort_order | integer | có | 0 |
| archived | boolean | có | false |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.assets

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'admins'::text |
| name | text | có |  |
| kind | text | có | 'khac'::text |
| value | bigint | có |  |
| valued_on | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.bank_connections

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| account_id | uuid | có |  |
| provider | text | có |  |
| scope | text | có | 'read_only'::text |
| vault_secret_name | text |  |  |
| status | text | có | 'disabled'::text |
| consent_expires_at | timestamp with time zone |  |  |
| last_synced_at | timestamp with time zone |  |  |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |

## finance.budgets

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| category_id | uuid |  |  |
| amount | bigint | có |  |
| valid_from | date | có | (date_trunc('month'::text, now()))::date |
| valid_to | date |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.categories

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| kind | text | có |  |
| system_key | text |  |  |
| name | text | có |  |
| icon | text | có | '•'::text |
| sort_order | integer | có | 0 |
| archived | boolean | có | false |
| created_by | uuid |  |  |
| created_at | timestamp with time zone | có | now() |

## finance.debt_payments

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| debt_id | uuid | có |  |
| amount | bigint | có |  |
| paid_on | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| note | text |  |  |
| transaction_id | uuid |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.debts

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| direction | text | có |  |
| counterparty | text | có |  |
| principal | bigint | có |  |
| start_date | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| due_date | date |  |  |
| note | text |  |  |
| status | text | có | 'open'::text |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.goal_entries

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| goal_id | uuid | có |  |
| amount | bigint | có |  |
| entry_date | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.imports

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| account_id | uuid | có |  |
| file_name | text |  |  |
| rows_total | integer | có |  |
| rows_inserted | integer | có |  |
| rows_duplicate | integer | có |  |
| date_from | date |  |  |
| date_to | date |  |  |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |

## finance.recurring

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| kind | text | có |  |
| title | text | có |  |
| amount | bigint | có |  |
| category_id | uuid |  |  |
| account_id | uuid |  |  |
| frequency | text | có |  |
| every | integer | có | 1 |
| next_due | date | có |  |
| auto_create | boolean | có | false |
| active | boolean | có | true |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.savings_goals

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| name | text | có |  |
| target_amount | bigint | có |  |
| target_date | date |  |  |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## finance.transactions

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| kind | text | có |  |
| amount | bigint | có |  |
| occurred_on | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| account_id | uuid |  |  |
| to_account_id | uuid |  |  |
| category_id | uuid |  |  |
| person_id | uuid |  |  |
| paid_by | uuid |  |  |
| counterparty | text |  |  |
| note | text |  |  |
| tags | ARRAY | có | '{}'::text[] |
| receipt_file_id | uuid |  |  |
| source | text | có | 'manual'::text |
| source_ref | uuid |  |  |
| client_op_id | uuid |  |  |
| external_id | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |
| import_id | uuid |  |  |

## health.medications

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'private'::text |
| person_id | uuid | có |  |
| name | text | có |  |
| dosage_text | text | có |  |
| times | ARRAY | có | '{}'::text[] |
| start_on | date | có | ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh': |
| end_on | date |  |  |
| prescribed_by | text |  |  |
| record_id | uuid |  |  |
| notes | text |  |  |
| active | boolean | có | true |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## health.records

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'private'::text |
| person_id | uuid | có |  |
| kind | text | có |  |
| title | text | có |  |
| occurred_on | date | có |  |
| facility | text |  |  |
| doctor | text |  |  |
| notes | text |  |  |
| notes_enc | bytea |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## health.vaccinations

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'private'::text |
| person_id | uuid | có |  |
| vaccine | text | có |  |
| dose_no | smallint |  |  |
| given_on | date |  |  |
| next_due_on | date |  |  |
| place | text |  |  |
| batch_no | text |  |  |
| notes | text |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## home.items

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| name | text | có |  |
| category | text | có | 'dien_tu'::text |
| brand | text |  |  |
| model | text |  |  |
| serial_no | text |  |  |
| location | text |  |  |
| purchased_on | date |  |  |
| price | bigint |  |  |
| shop | text |  |  |
| warranty_until | date |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| notes | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## home.maintenance

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| item_id | uuid |  |  |
| title | text | có |  |
| every_months | smallint |  |  |
| next_due_on | date |  |  |
| last_done_on | date |  |  |
| notes | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## home.service_log

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| item_id | uuid |  |  |
| maintenance_id | uuid |  |  |
| done_on | date | có |  |
| title | text | có |  |
| cost | bigint |  |  |
| vendor | text |  |  |
| transaction_id | uuid |  |  |
| notes | text |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## inbox.items

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| source | text | có | 'ghi_tay'::text |
| body | text |  |  |
| url | text |  |  |
| file_ids | ARRAY | có | '{}'::uuid[] |
| status | text | có | 'moi'::text |
| assignee | uuid |  |  |
| suggested_kind | text |  |  |
| due_hint | date |  |  |
| converted_table | text |  |  |
| converted_id | uuid |  |  |
| handled_at | timestamp with time zone |  |  |
| handled_by | uuid |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## notebook.meal_plans

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| plan_date | date | có |  |
| meal | text | có |  |
| recipe_id | uuid |  |  |
| title | text |  |  |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## notebook.notes

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| title | text | có |  |
| body | text |  |  |
| pinned | boolean | có | false |
| color | text | có | 'kem'::text |
| tags | ARRAY | có | '{}'::text[] |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## notebook.recipes

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| title | text | có |  |
| ingredients | text |  |  |
| steps | text |  |  |
| servings | smallint |  |  |
| minutes | smallint |  |  |
| tags | ARRAY | có | '{}'::text[] |
| for_baby | boolean | có | false |
| photo_file_id | uuid |  |  |
| source | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## people.custom_fields

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| field_key | text | có |  |
| label | text | có |  |
| field_type | text | có |  |
| options | jsonb | có | '[]'::jsonb |
| sort_order | integer | có | 0 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| archived | boolean | có | false |

## people.person_details

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có |  |
| family_id | uuid | có |  |
| visibility | text | có | 'private'::text |
| birth_time | time without time zone |  |  |
| birth_place | text |  |  |
| phone | text |  |  |
| email | text |  |  |
| address | text |  |  |
| occupation | text |  |  |
| workplace | text |  |  |
| hobbies | text |  |  |
| notes | text |  |  |
| custom | jsonb | có | '{}'::jsonb |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## people.person_events

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| person_id | uuid | có |  |
| kind | text | có |  |
| title | text | có |  |
| is_lunar | boolean | có | false |
| solar_date | date |  |  |
| lunar_day | smallint |  |  |
| lunar_month | smallint |  |  |
| origin_year | integer |  |  |
| remind_days_before | smallint | có | 3 |
| auto_generated | boolean | có | false |
| note | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## people.persons

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| user_id | uuid |  |  |
| full_name | text | có |  |
| nickname | text |  |  |
| avatar_file_id | uuid |  |  |
| birth_date | date |  |  |
| birth_date_lunar | boolean | có | false |
| gender | text |  |  |
| hometown | text |  |  |
| relation_label | text |  |  |
| side | text |  |  |
| is_deceased | boolean | có | false |
| death_date | date |  |  |
| sort_order | integer | có | 0 |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## people.relationships

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| person_a | uuid | có |  |
| person_b | uuid | có |  |
| kind | text | có |  |
| label | text |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## shopping.items

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| list_id | uuid | có |  |
| name | text | có |  |
| quantity | numeric | có | 1 |
| unit | text |  |  |
| expected_price | bigint |  |  |
| actual_price | bigint |  |  |
| for_baby | boolean | có | false |
| proposed_by | uuid |  | auth.uid() |
| assigned_to | uuid |  |  |
| bought | boolean | có | false |
| bought_at | timestamp with time zone |  |  |
| bought_by | uuid |  |  |
| transaction_id | uuid |  |  |
| note | text |  |  |
| sort_order | integer | có | 0 |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## shopping.lists

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| name | text | có |  |
| status | text | có | 'open'::text |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## tasks.tasks

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| visibility | text | có | 'family'::text |
| title | text | có |  |
| notes | text |  |  |
| category | text | có | 'viec_nha'::text |
| assignee | uuid |  |  |
| due_on | date |  |  |
| priority | smallint | có | 2 |
| status | text | có | 'todo'::text |
| recurrence | text | có | 'none'::text |
| points | smallint | có | 0 |
| done_at | timestamp with time zone |  |  |
| done_by | uuid |  |  |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## time_capsule.capsules

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| owner_id | uuid | có | auth.uid() |
| title | text | có |  |
| for_person_id | uuid |  |  |
| recipients | ARRAY | có | '{}'::uuid[] |
| open_on | date | có |  |
| sealed_at | timestamp with time zone |  |  |
| opened_notified | boolean | có | false |
| is_protected | boolean | có | false |
| version | integer | có | 1 |
| created_by | uuid | có | auth.uid() |
| created_at | timestamp with time zone | có | now() |
| updated_by | uuid |  |  |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |

## time_capsule.entries

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| id | uuid | có | gen_random_uuid() |
| family_id | uuid | có |  |
| capsule_id | uuid | có |  |
| author_id | uuid | có | auth.uid() |
| body | text |  |  |
| file_id | uuid |  |  |
| created_at | timestamp with time zone | có | now() |
| updated_at | timestamp with time zone | có | now() |
| deleted_at | timestamp with time zone |  |  |
| deleted_by | uuid |  |  |
| delete_batch | uuid |  |  |
