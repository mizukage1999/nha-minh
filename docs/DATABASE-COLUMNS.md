# Cấu trúc database — chi tiết từng cột

_Tự sinh từ migration bằng scripts/gen-db-docs.sql. Không sửa tay._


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

## core.file_links

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| file_id | uuid | có |  |
| record_table | text | có |  |
| record_id | uuid | có |  |
| role | text | có | 'attachment'::text |
| created_at | timestamp with time zone | có | now() |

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

## core.trash_tables

| Cột | Kiểu | Bắt buộc | Mặc định |
| --- | --- | --- | --- |
| table_name | text | có |  |
| module_key | text | có |  |
| data_kind | text | có |  |
| title_column | text | có |  |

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
