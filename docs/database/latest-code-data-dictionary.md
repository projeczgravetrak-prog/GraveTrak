# Latest local code data dictionary (NOT yet deployed to Supabase)

Types and nullable columns use PostgreSQL semantics. PK = primary key; UQ = single-column unique;
FK = foreign key. Composite and conditional uniqueness appears beneath each table.

Django `choices` are application validation, not PostgreSQL enum types. ORM defaults and
`on_delete` are application behavior; SQL defaults and foreign-key actions are documented separately.

This projection uses the latest migration state after confirming that model definitions match it.
Implicit key/check/index names below are descriptive labels; Django determines their physical names.

## `api_application`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `character varying(32)` | No | PK | — |
| `name` | `character varying(128)` | No | — | — |
| `applicant` | `character varying(128)` | No | — | — |
| `submitted` | `character varying(64)` | No | — | — |
| `status` | `character varying(32)` | No | — | ORM: `"Review"` |

Constraints:

- `api_application_id_pk`: p (id)

## `api_burialapplication`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `deceased_name` | `character varying(255)` | No | — | — |
| `applicant_name` | `character varying(255)` | No | — | — |
| `status` | `character varying(20)` | No | — | ORM: `"pending_review"`; Choices: `pending_review`, `action_required`, `documents_complete`, `slot_assigned`, `approved`, `for_interview`, `scheduled`, `completed`, `rejected`, `cancelled` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `submitted_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `action_required_reason` | `text` | No | — | — |
| `applicant_address` | `text` | No | — | — |
| `applicant_contact_email` | `character varying(254)` | No | — | — |
| `applicant_contact_phone` | `character varying(20)` | No | — | — |
| `applicant_relationship` | `character varying(50)` | No | — | Choices: `spouse`, `child`, `parent`, `sibling`, `grandchild`, `relative`, `other` |
| `application_id` | `character varying(50)` | No | UQ | — |
| `approved_at` | `timestamp with time zone` | Yes | — | — |
| `burial_date` | `date` | Yes | — | — |
| `burial_executed_date` | `date` | Yes | — | — |
| `burial_location` | `character varying(255)` | No | — | — |
| `burial_notes` | `text` | No | — | — |
| `burial_time` | `time without time zone` | Yes | — | — |
| `completed_at` | `timestamp with time zone` | Yes | — | — |
| `deceased_age` | `integer` | Yes | — | — |
| `deceased_date_of_death` | `date` | No | — | — |
| `deceased_gender` | `character varying(10)` | Yes | — | Choices: `M`, `F`, `O` |
| `rejected_at` | `timestamp with time zone` | Yes | — | — |
| `rejection_reason` | `text` | No | — | — |
| `reviewed_at` | `timestamp with time zone` | Yes | — | — |
| `reviewed_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `submitted_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `assigned_plot_id` | `bigint` | Yes | UQ; FK → `api_burialplot.id` | ORM on_delete: SET_NULL |
| `deceased_date_of_birth` | `date` | Yes | — | — |
| `place_of_birth` | `character varying(255)` | Yes | — | — |
| `funeral_home` | `character varying(255)` | Yes | — | — |
| `client_age` | `smallint` | Yes | — | — |
| `client_gender` | `character varying(10)` | Yes | — | Choices: `M`, `F`, `O` |
| `client_civil_status` | `character varying(20)` | No | — | — |
| `client_educational_attainment` | `character varying(120)` | No | — | — |
| `client_occupation` | `character varying(120)` | No | — | — |
| `client_income` | `character varying(120)` | No | — | — |
| `client_address` | `text` | No | — | — |
| `cancellation_reason` | `text` | No | — | — |
| `cancelled_at` | `timestamp with time zone` | Yes | — | — |

Constraints:

- `api_burialapplication_id_pk`: p (id)
- `api_burialapplication_submitted_by_id_fk`: f (submitted_by_id)
- `api_burialapplication_application_id_unique`: u (application_id)
- `api_burialapplication_reviewed_by_id_fk`: f (reviewed_by_id)
- `api_burialapplication_assigned_plot_id_unique`: u (assigned_plot_id)
- `api_burialapplication_assigned_plot_id_fk`: f (assigned_plot_id)
- `client_age_type_check`: "client_age" >= 0

Indexes:

- `status (implicit Django index)`: status
- `submitted_by_id (implicit Django index)`: submitted_by_id
- `reviewed_by_id (implicit Django index)`: reviewed_by_id
- `api_buriala_status_eff709_idx`: status
- `api_buriala_submitt_9939bb_idx`: submitted_by
- `api_buriala_created_750afd_idx`: created_at

## `api_burialdocument`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `document_type` | `character varying(30)` | No | — | Choices: `death_certificate`, `citizenship_proof`, `family_relationship`, `burial_permit`, `list_permit`, `valid_id`, `funeral_contract`, `deceased_valid_id`, `indigency`, `other` |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | ORM on_delete: CASCADE |
| `verified` | `boolean` | No | — | ORM: `false` |
| `document_file` | `character varying(100)` | No | — | — |
| `file_name` | `character varying(255)` | No | — | — |
| `file_size` | `integer` | No | — | ORM: `0` |
| `mime_type` | `character varying(100)` | No | — | — |
| `uploaded_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `uploaded_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `verification_note` | `text` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `verified_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `verification_status` | `character varying(24)` | No | — | ORM: `"pending_review"`; Choices: `pending_review`, `complete`, `needs_correction` |
| `file_version` | `uuid` | No | — | ORM: `"uuid4()"` |

Constraints:

- `api_burialdocument_id_pk`: p (id)
- `api_burialdocument_application_id_fk`: f (application_id)
- `api_burialdocument_uploaded_by_id_fk`: f (uploaded_by_id)
- `api_burialdocument_verified_by_id_fk`: f (verified_by_id)
- `application_document_type_unique`: u (application_id, document_type)

Indexes:

- `application_id (implicit Django index)`: application_id
- `uploaded_by_id (implicit Django index)`: uploaded_by_id
- `verified_by_id (implicit Django index)`: verified_by_id
- `verification_status (implicit Django index)`: verification_status
- `api_buriald_applica_a16803_idx`: application
- `api_buriald_documen_f48b2a_idx`: document_type

## `api_burialplot`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `plot_id` | `character varying(50)` | No | UQ | — |
| `section` | `character varying(10)` | No | — | — |
| `plot_number` | `integer` | No | — | — |
| `location_description` | `character varying(255)` | No | — | — |
| `latitude` | `double precision` | Yes | — | — |
| `longitude` | `double precision` | Yes | — | — |
| `status` | `character varying(20)` | No | — | ORM: `"available"`; Choices: `available`, `reserved`, `occupied`, `maintenance` |
| `notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `assigned_to_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | ORM on_delete: SET_NULL |
| `occupied_by_application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | ORM on_delete: SET_NULL |
| `cemetery_id` | `bigint` | Yes | FK → `api_cemetery.id` | ORM on_delete: PROTECT |
| `section_record_id` | `bigint` | Yes | FK → `api_cemeterysection.id` | ORM on_delete: PROTECT |
| `maintenance_previous_status` | `character varying(20)` | No | — | ORM: `""` |
| `maintenance_notes` | `text` | No | — | ORM: `""` |
| `legacy_plot_id` | `character varying(50)` | No | — | ORM: `""` |

Constraints:

- `api_burialplot_id_pk`: p (id)
- `api_burialplot_plot_id_unique`: u (plot_id)
- `api_burialplot_assigned_to_id_unique`: u (assigned_to_id)
- `api_burialplot_assigned_to_id_fk`: f (assigned_to_id)
- `api_burialplot_occupied_by_application_id_unique`: u (occupied_by_application_id)
- `api_burialplot_occupied_by_application_id_fk`: f (occupied_by_application_id)
- `api_burialplot_cemetery_id_fk`: f (cemetery_id)
- `api_burialplot_section_record_id_fk`: f (section_record_id)

Indexes:

- `section (implicit Django index)`: section
- `status (implicit Django index)`: status
- `cemetery_id (implicit Django index)`: cemetery_id
- `section_record_id (implicit Django index)`: section_record_id
- `legacy_plot_id (implicit Django index)`: legacy_plot_id
- `api_burialp_section_fdc4d3_idx`: section, plot_number
- `api_burialp_status_338cca_idx`: status

## `api_burialrecord`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `verification` | `character varying(16)` | No | — | ORM: `"pending"`; Choices: `pending`, `reserved`, `confirmed` |
| `actual_burial_date` | `date` | Yes | — | — |
| `burial_cemetery` | `character varying(32)` | No | — | — |
| `burial_location` | `character varying(255)` | No | — | — |
| `is_legacy` | `boolean` | No | — | ORM: `false` |
| `notes` | `text` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | ORM on_delete: PROTECT |
| `grave_id` | `bigint` | Yes | UQ; FK → `api_grave.id` | ORM on_delete: PROTECT |
| `niche_id` | `character varying(50)` | Yes | UQ; FK → `api_columbariumslot.id` | ORM on_delete: PROTECT |
| `plot_id` | `bigint` | Yes | UQ; FK → `api_burialplot.id` | ORM on_delete: PROTECT |
| `verified_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `deceased_gender` | `character varying(10)` | No | — | ORM: `""`; Choices: `M`, `F`, `O` |

Constraints:

- `api_burialrecord_id_pk`: p (id)
- `api_burialrecord_application_id_unique`: u (application_id)
- `api_burialrecord_application_id_fk`: f (application_id)
- `api_burialrecord_grave_id_unique`: u (grave_id)
- `api_burialrecord_grave_id_fk`: f (grave_id)
- `api_burialrecord_niche_id_unique`: u (niche_id)
- `api_burialrecord_niche_id_fk`: f (niche_id)
- `api_burialrecord_plot_id_unique`: u (plot_id)
- `api_burialrecord_plot_id_fk`: f (plot_id)
- `api_burialrecord_verified_by_id_fk`: f (verified_by_id)
- `burial_record_one_location`: (OR: (AND: ('grave__isnull', True), ('niche__isnull', False), ('plot__isnull', True)), (AND: ('grave__isnull', False), ('niche__isnull', True), ('plot__isnull', True)), (AND: ('grave__isnull', True), ('niche__isnull', True), ('plot__isnull', False)))
- `burial_date_requires_confirmation`: (OR: ('actual_burial_date__isnull', True), ('verification', 'confirmed'))

Indexes:

- `verified_by_id (implicit Django index)`: verified_by_id

## `api_burialverificationevent`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `action` | `character varying(20)` | No | — | — |
| `previous_state` | `jsonb` | No | — | ORM: `"dict()"` |
| `new_state` | `jsonb` | No | — | ORM: `"dict()"` |
| `notes` | `text` | No | — | — |
| `recorded_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `actor_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `record_id` | `bigint` | No | FK → `api_burialrecord.id` | ORM on_delete: PROTECT |

Constraints:

- `api_burialverificationevent_id_pk`: p (id)
- `api_burialverificationevent_actor_id_fk`: f (actor_id)
- `api_burialverificationevent_record_id_fk`: f (record_id)

Indexes:

- `actor_id (implicit Django index)`: actor_id
- `record_id (implicit Django index)`: record_id

## `api_cemetery`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `code` | `character varying(32)` | No | UQ | — |
| `name` | `character varying(128)` | No | — | — |
| `is_active` | `boolean` | No | — | ORM: `true` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `boundary_geometry` | `jsonb` | No | — | ORM: `"dict()"` |

Constraints:

- `api_cemetery_id_pk`: p (id)
- `api_cemetery_code_unique`: u (code)

## `api_cemeterypathway`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(128)` | No | — | — |
| `pathway_type` | `character varying(24)` | No | — | ORM: `"walkway"`; Choices: `walkway`, `road`, `access` |
| `width_meters` | `numeric(5,2)` | No | — | ORM: `2` |
| `description` | `text` | No | — | — |
| `is_active` | `boolean` | No | — | ORM: `true` |
| `geometry` | `jsonb` | No | — | ORM: `"dict()"` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `cemetery_id` | `bigint` | No | FK → `api_cemetery.id` | ORM on_delete: PROTECT |

Constraints:

- `api_cemeterypathway_id_pk`: p (id)
- `api_cemeterypathway_cemetery_id_fk`: f (cemetery_id)
- `unique_pathway_name_per_cemetery`: u (cemetery_id, name)

Indexes:

- `is_active (implicit Django index)`: is_active
- `cemetery_id (implicit Django index)`: cemetery_id

## `api_cemeterysection`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(128)` | No | — | — |
| `status` | `character varying(24)` | No | — | ORM: `"planned"`; Choices: `planned`, `active`, `maintenance` |
| `estimated_stack_height` | `integer` | No | — | ORM: `1` |
| `geometry` | `jsonb` | No | — | ORM: `"dict()"` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `cemetery_id` | `bigint` | Yes | FK → `api_cemetery.id` | ORM on_delete: PROTECT |
| `description` | `text` | No | — | — |
| `display_order` | `integer` | No | — | ORM: `0` |
| `is_active` | `boolean` | No | — | ORM: `true` |
| `zone_code` | `character varying(32)` | No | — | — |
| `layout_orientation` | `character varying(16)` | No | — | ORM: `"horizontal"`; Choices: `horizontal`, `vertical` |
| `legacy_source_name` | `character varying(128)` | No | — | ORM: `""` |
| `layout_rows` | `integer` | Yes | — | — |
| `layout_columns` | `integer` | Yes | — | — |

Constraints:

- `api_cemeterysection_id_pk`: p (id)
- `estimated_stack_height_type_check`: "estimated_stack_height" >= 0
- `api_cemeterysection_cemetery_id_fk`: f (cemetery_id)
- `display_order_type_check`: "display_order" >= 0
- `layout_rows_type_check`: "layout_rows" >= 0
- `layout_columns_type_check`: "layout_columns" >= 0
- `unique_zone_code_per_cemetery`: u (cemetery_id, zone_code); condition: (NOT (AND: ('zone_code', '')))
- `unique_section_name_per_cemetery`: u (cemetery_id, name)

Indexes:

- `cemetery_id (implicit Django index)`: cemetery_id
- `is_active (implicit Django index)`: is_active
- `zone_code (implicit Django index)`: zone_code

## `api_citizenrequest`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `kind` | `character varying(16)` | No | — | Choices: `support`, `transfer` |
| `message` | `text` | No | — | — |
| `status` | `character varying(16)` | No | — | ORM: `"open"`; Choices: `open`, `resolved`, `cancelled` |
| `cancellation_reason` | `text` | No | — | — |
| `reply` | `text` | No | — | — |
| `responded_at` | `timestamp with time zone` | Yes | — | — |
| `reply_dismissed` | `boolean` | No | — | ORM: `false` |
| `office_read` | `boolean` | No | — | ORM: `false` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `application_id` | `integer` | Yes | FK → `api_burialapplication.id` | ORM on_delete: PROTECT |
| `responded_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `submitted_by_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: PROTECT |

Constraints:

- `api_citizenrequest_id_pk`: p (id)
- `api_citizenrequest_application_id_fk`: f (application_id)
- `api_citizenrequest_responded_by_id_fk`: f (responded_by_id)
- `api_citizenrequest_submitted_by_id_fk`: f (submitted_by_id)

Indexes:

- `application_id (implicit Django index)`: application_id
- `responded_by_id (implicit Django index)`: responded_by_id
- `submitted_by_id (implicit Django index)`: submitted_by_id

## `api_columbariumslot`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `character varying(50)` | No | PK | — |
| `section` | `character varying(50)` | No | — | — |
| `floor` | `integer` | No | — | — |
| `col` | `integer` | No | — | — |
| `status` | `character varying(16)` | No | — | ORM: `"available"`; Choices: `available`, `reserved`, `occupied`, `maintenance` |
| `name` | `character varying(255)` | Yes | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `cemetery_map` | `character varying(16)` | No | — | ORM: `"old"`; Choices: `old`, `new` |
| `maintenance_previous_status` | `character varying(20)` | No | — | ORM: `""` |
| `maintenance_notes` | `text` | No | — | ORM: `""` |
| `custom_layout` | `boolean` | No | — | ORM: `false` |
| `slot_index` | `smallint` | No | — | ORM: `1` |

Constraints:

- `api_columbariumslot_id_pk`: p (id)
- `slot_index_type_check`: "slot_index" >= 0
- `section_floor_col_cemetery_map_slot_index_unique`: u (section, floor, col, cemetery_map, slot_index)

## `api_deathcertificatereview`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `document_version` | `uuid` | No | — | — |
| `extracted_cause` | `text` | No | — | ORM: `""` |
| `cause_of_death` | `text` | No | — | ORM: `""` |
| `scan_status` | `character varying(24)` | No | — | ORM: `"not_scanned"`; Choices: `not_scanned`, `extracted`, `unreadable` |
| `scan_message` | `character varying(255)` | No | — | ORM: `""` |
| `source` | `character varying(16)` | No | — | ORM: `""`; Choices: `ocr`, `manual` |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `scanned_at` | `timestamp with time zone` | Yes | — | — |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `document_id` | `bigint` | No | UQ; FK → `api_burialdocument.id` | ORM on_delete: CASCADE |
| `verified_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_deathcertificatereview_id_pk`: p (id)
- `api_deathcertificatereview_document_id_unique`: u (document_id)
- `api_deathcertificatereview_document_id_fk`: f (document_id)
- `api_deathcertificatereview_verified_by_id_fk`: f (verified_by_id)

Indexes:

- `verified_by_id (implicit Django index)`: verified_by_id

## `api_emailoutbox`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `recipient_email` | `character varying(254)` | No | — | — |
| `subject` | `character varying(255)` | No | — | — |
| `body` | `text` | No | — | — |
| `status` | `character varying(32)` | No | — | ORM: `"pending"`; Choices: `pending`, `processing`, `accepted`, `failed`, `unknown`, `provider_not_configured`, `invalid_recipient`, `opted_out`, `unverified_recipient` |
| `provider_message_id` | `character varying(255)` | No | — | — |
| `error_message` | `character varying(255)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `attempted_at` | `timestamp with time zone` | Yes | — | — |
| `notification_id` | `bigint` | No | UQ; FK → `api_notification.id` | ORM on_delete: CASCADE |

Constraints:

- `api_emailoutbox_id_pk`: p (id)
- `api_emailoutbox_notification_id_unique`: u (notification_id)
- `api_emailoutbox_notification_id_fk`: f (notification_id)

Indexes:

- `status (implicit Django index)`: status

## `api_emailverification`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `verified_email` | `character varying(254)` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `pending_email` | `character varying(254)` | No | — | — |
| `code_hash` | `character varying(128)` | No | — | — |
| `expires_at` | `timestamp with time zone` | Yes | — | — |
| `attempts` | `smallint` | No | — | ORM: `0` |
| `requested_at` | `timestamp with time zone` | Yes | — | — |
| `window_started_at` | `timestamp with time zone` | Yes | — | — |
| `send_count` | `smallint` | No | — | ORM: `0` |
| `delivery_status` | `character varying(32)` | No | — | — |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | ORM on_delete: CASCADE |

Constraints:

- `api_emailverification_id_pk`: p (id)
- `attempts_type_check`: "attempts" >= 0
- `send_count_type_check`: "send_count" >= 0
- `api_emailverification_user_id_unique`: u (user_id)
- `api_emailverification_user_id_fk`: f (user_id)

## `api_familycompositionmember`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(255)` | No | — | — |
| `age` | `smallint` | Yes | — | — |
| `sex` | `character varying(10)` | No | — | Choices: `M`, `F`, `O` |
| `civil_status` | `character varying(20)` | No | — | — |
| `educational_attainment` | `character varying(120)` | No | — | — |
| `occupation` | `character varying(120)` | No | — | — |
| `income` | `character varying(120)` | No | — | — |
| `relationship` | `character varying(80)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | ORM on_delete: CASCADE |

Constraints:

- `api_familycompositionmember_id_pk`: p (id)
- `age_type_check`: "age" >= 0
- `api_familycompositionmember_application_id_fk`: f (application_id)

Indexes:

- `application_id (implicit Django index)`: application_id

## `api_grave`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `grave_id` | `character varying(32)` | No | UQ | — |
| `name` | `character varying(128)` | No | — | — |
| `dates` | `character varying(64)` | No | — | — |
| `location` | `character varying(128)` | No | — | — |
| `status` | `character varying(16)` | No | — | ORM: `"available"`; Choices: `available`, `reserved`, `occupied`, `maintenance` |
| `latitude` | `double precision` | Yes | — | — |
| `longitude` | `double precision` | Yes | — | — |
| `notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `created_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_grave_id_pk`: p (id)
- `api_grave_grave_id_unique`: u (grave_id)
- `api_grave_created_by_id_fk`: f (created_by_id)

Indexes:

- `created_by_id (implicit Django index)`: created_by_id

## `api_interviewschedule`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `scheduled_date` | `date` | No | — | — |
| `scheduled_time` | `time without time zone` | No | — | — |
| `location` | `character varying(255)` | No | — | — |
| `notes` | `text` | No | — | — |
| `required_documents` | `text` | No | — | — |
| `status` | `character varying(20)` | No | — | ORM: `"scheduled"`; Choices: `scheduled`, `completed`, `cancelled`, `no_show` |
| `completed` | `boolean` | No | — | ORM: `false` |
| `completed_at` | `timestamp with time zone` | Yes | — | — |
| `completion_notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `application_id` | `integer` | No | UQ; FK → `api_burialapplication.id` | ORM on_delete: CASCADE |
| `created_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `duration_minutes` | `integer` | Yes | — | — |
| `cancelled_at` | `timestamp with time zone` | Yes | — | — |
| `cancellation_reason` | `text` | No | — | — |
| `notification_version` | `integer` | No | — | ORM: `0` |

Constraints:

- `api_interviewschedule_id_pk`: p (id)
- `api_interviewschedule_application_id_unique`: u (application_id)
- `api_interviewschedule_application_id_fk`: f (application_id)
- `api_interviewschedule_created_by_id_fk`: f (created_by_id)
- `duration_minutes_type_check`: "duration_minutes" >= 0
- `notification_version_type_check`: "notification_version" >= 0

Indexes:

- `created_by_id (implicit Django index)`: created_by_id

## `api_maintenancereport`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `target_key` | `character varying(180)` | No | — | — |
| `cemetery_code` | `character varying(32)` | No | — | — |
| `section_name` | `character varying(128)` | No | — | — |
| `floor` | `integer` | Yes | — | — |
| `column` | `integer` | Yes | — | — |
| `issue_type` | `character varying(32)` | No | — | — |
| `description` | `text` | No | — | — |
| `urgency` | `character varying(16)` | No | — | ORM: `"normal"` |
| `status` | `character varying(24)` | No | — | ORM: `"pending_review"`; Choices: `pending_review`, `needs_information`, `scheduled`, `in_progress`, `for_verification`, `closed`, `declined` |
| `scheduled_date` | `date` | Yes | — | — |
| `assigned_team` | `character varying(160)` | No | — | — |
| `photo` | `bytea` | Yes | — | — |
| `photo_type` | `character varying(32)` | No | — | — |
| `history` | `jsonb` | No | — | ORM: `"list()"` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `niche_id` | `character varying(50)` | Yes | FK → `api_columbariumslot.id` | ORM on_delete: PROTECT |
| `reported_by_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `section_record_id` | `bigint` | Yes | FK → `api_cemeterysection.id` | ORM on_delete: PROTECT |

Constraints:

- `api_maintenancereport_id_pk`: p (id)
- `floor_type_check`: "floor" >= 0
- `column_type_check`: "column" >= 0
- `api_maintenancereport_niche_id_fk`: f (niche_id)
- `api_maintenancereport_reported_by_id_fk`: f (reported_by_id)
- `api_maintenancereport_section_record_id_fk`: f (section_record_id)
- `one_active_maintenance_report_per_target`: u (target_key); condition: (NOT (AND: ('status__in', ['closed', 'declined'])))

Indexes:

- `niche_id (implicit Django index)`: niche_id
- `reported_by_id (implicit Django index)`: reported_by_id
- `section_record_id (implicit Django index)`: section_record_id

## `api_mayorrecordarchive`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `archived_at` | `timestamp with time zone` | No | — | ORM: `"now()"` |
| `archived_by_name` | `character varying(255)` | No | — | — |
| `reason` | `character varying(500)` | No | — | — |
| `restored_at` | `timestamp with time zone` | Yes | — | — |
| `application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | ORM on_delete: PROTECT |
| `transfer_request_id` | `bigint` | Yes | UQ; FK → `api_citizenrequest.id` | ORM on_delete: PROTECT |
| `archived_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |
| `restored_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_mayorrecordarchive_id_pk`: p (id)
- `api_mayorrecordarchive_application_id_unique`: u (application_id)
- `api_mayorrecordarchive_application_id_fk`: f (application_id)
- `api_mayorrecordarchive_transfer_request_id_unique`: u (transfer_request_id)
- `api_mayorrecordarchive_transfer_request_id_fk`: f (transfer_request_id)
- `api_mayorrecordarchive_archived_by_id_fk`: f (archived_by_id)
- `api_mayorrecordarchive_restored_by_id_fk`: f (restored_by_id)
- `mayor_archive_one_target`: (OR: (AND: ('application__isnull', False), ('transfer_request__isnull', True)), (AND: ('application__isnull', True), ('transfer_request__isnull', False)))

Indexes:

- `archived_by_id (implicit Django index)`: archived_by_id
- `restored_by_id (implicit Django index)`: restored_by_id

## `api_nichelayoutevent`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `cemetery_map` | `character varying(16)` | No | — | — |
| `section` | `character varying(50)` | No | — | — |
| `column` | `integer` | No | — | — |
| `previous_layout` | `jsonb` | No | — | ORM: `"dict()"` |
| `new_layout` | `jsonb` | No | — | ORM: `"dict()"` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `actor_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_nichelayoutevent_id_pk`: p (id)
- `column_type_check`: "column" >= 0
- `api_nichelayoutevent_actor_id_fk`: f (actor_id)

Indexes:

- `actor_id (implicit Django index)`: actor_id

## `api_notification`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `notification_type` | `character varying(30)` | No | — | Choices: `application_received`, `action_required`, `approved`, `rejected`, `interview_scheduled`, `burial_scheduled`, `burial_completed`, `system_alert`, `documents_correction`, `interview_rescheduled`, `manual_notification` |
| `title` | `character varying(255)` | No | — | — |
| `message` | `text` | No | — | — |
| `read` | `boolean` | No | — | ORM: `false` |
| `read_at` | `timestamp with time zone` | Yes | — | — |
| `sent` | `boolean` | No | — | ORM: `false` |
| `sent_at` | `timestamp with time zone` | Yes | — | — |
| `send_via_email` | `boolean` | No | — | ORM: `true` |
| `send_via_sms` | `boolean` | No | — | ORM: `false` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `application_id` | `integer` | Yes | FK → `api_burialapplication.id` | ORM on_delete: CASCADE |
| `recipient_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: CASCADE |
| `event_key` | `character varying(160)` | Yes | UQ | — |

Constraints:

- `api_notification_id_pk`: p (id)
- `api_notification_application_id_fk`: f (application_id)
- `api_notification_recipient_id_fk`: f (recipient_id)
- `api_notification_event_key_unique`: u (event_key)

Indexes:

- `application_id (implicit Django index)`: application_id
- `recipient_id (implicit Django index)`: recipient_id
- `api_notific_recipie_5c719b_idx`: recipient, -created_at
- `api_notific_read_210757_idx`: read

## `api_officeauditevent`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `office` | `character varying(16)` | No | — | Choices: `mayor`, `planning`, `staff` |
| `actor_name` | `character varying(255)` | No | — | — |
| `action` | `character varying(160)` | No | — | — |
| `resource` | `character varying(64)` | No | — | — |
| `target_id` | `character varying(128)` | No | — | — |
| `details` | `character varying(500)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `actor_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_officeauditevent_id_pk`: p (id)
- `api_officeauditevent_actor_id_fk`: f (actor_id)

Indexes:

- `actor_id (implicit Django index)`: actor_id
- `office_audit_recent_idx`: office, -created_at, -id

## `api_operationsreport`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `title` | `character varying(200)` | No | — | — |
| `notes` | `text` | No | — | — |
| `period_from` | `date` | No | — | — |
| `period_to` | `date` | No | — | — |
| `snapshot` | `jsonb` | No | — | ORM: `"dict()"` |
| `submitted_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `acknowledged_at` | `timestamp with time zone` | Yes | — | — |
| `acknowledged_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `submitted_by_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `archived_at` | `timestamp with time zone` | Yes | — | — |
| `archived_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: PROTECT |
| `archive_reason` | `character varying(500)` | No | — | ORM: `""` |
| `restored_at` | `timestamp with time zone` | Yes | — | — |
| `restored_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: PROTECT |

Constraints:

- `api_operationsreport_id_pk`: p (id)
- `api_operationsreport_acknowledged_by_id_fk`: f (acknowledged_by_id)
- `api_operationsreport_submitted_by_id_fk`: f (submitted_by_id)
- `api_operationsreport_archived_by_id_fk`: f (archived_by_id)
- `api_operationsreport_restored_by_id_fk`: f (restored_by_id)

Indexes:

- `acknowledged_by_id (implicit Django index)`: acknowledged_by_id
- `submitted_by_id (implicit Django index)`: submitted_by_id
- `archived_by_id (implicit Django index)`: archived_by_id
- `restored_by_id (implicit Django index)`: restored_by_id

## `api_retiredcemeterysection`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(128)` | No | — | — |
| `cemetery_id` | `bigint` | No | FK → `api_cemetery.id` | ORM on_delete: PROTECT |

Constraints:

- `api_retiredcemeterysection_id_pk`: p (id)
- `api_retiredcemeterysection_cemetery_id_fk`: f (cemetery_id)
- `unique_retired_section_name`: u (cemetery_id, name)

Indexes:

- `cemetery_id (implicit Django index)`: cemetery_id

## `api_savedgrave`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `grave_id` | `character varying(200)` | No | — | — |
| `cemetery` | `character varying(3)` | No | — | Choices: `old`, `new` |
| `details` | `jsonb` | No | — | ORM: `"dict()"` |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `user_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: CASCADE |

Constraints:

- `api_savedgrave_id_pk`: p (id)
- `api_savedgrave_user_id_fk`: f (user_id)
- `unique_user_saved_grave`: u (user_id, cemetery, grave_id)

Indexes:

- `user_id (implicit Django index)`: user_id

## `api_smsoutbox`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `event_key` | `character varying(160)` | No | UQ | — |
| `notification_type` | `character varying(30)` | No | — | — |
| `recipient_number` | `character varying(20)` | No | — | — |
| `message` | `text` | No | — | — |
| `status` | `character varying(32)` | No | — | ORM: `"provider_not_configured"`; Choices: `provider_not_configured`, `invalid_recipient`, `pending`, `sent`, `failed`, `processing`, `accepted`, `unknown`, `opted_out` |
| `eligible_for_delivery` | `boolean` | No | — | ORM: `false` |
| `provider` | `character varying(100)` | No | — | — |
| `provider_message_id` | `character varying(255)` | No | — | — |
| `error_message` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `sent_at` | `timestamp with time zone` | Yes | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | ORM on_delete: CASCADE |
| `notification_id` | `bigint` | Yes | UQ; FK → `api_notification.id` | ORM on_delete: SET_NULL |
| `recipient_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_smsoutbox_id_pk`: p (id)
- `api_smsoutbox_event_key_unique`: u (event_key)
- `api_smsoutbox_application_id_fk`: f (application_id)
- `api_smsoutbox_notification_id_unique`: u (notification_id)
- `api_smsoutbox_notification_id_fk`: f (notification_id)
- `api_smsoutbox_recipient_id_fk`: f (recipient_id)

Indexes:

- `application_id (implicit Django index)`: application_id
- `recipient_id (implicit Django index)`: recipient_id

## `api_statusauditlog`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `old_status` | `character varying(20)` | No | — | — |
| `new_status` | `character varying(20)` | No | — | — |
| `changed_at` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `reason` | `text` | No | — | — |
| `ip_address` | `inet` | Yes | — | — |
| `user_agent` | `text` | No | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | ORM on_delete: CASCADE |
| `changed_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_statusauditlog_id_pk`: p (id)
- `api_statusauditlog_application_id_fk`: f (application_id)
- `api_statusauditlog_changed_by_id_fk`: f (changed_by_id)

Indexes:

- `application_id (implicit Django index)`: application_id
- `changed_by_id (implicit Django index)`: changed_by_id
- `api_statusa_applica_69aff2_idx`: application
- `api_statusa_changed_89084e_idx`: changed_at

## `api_systemsettings`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `setting_key` | `character varying(100)` | No | PK | — |
| `setting_value` | `text` | No | — | — |
| `description` | `text` | No | — | — |
| `value_type` | `character varying(20)` | No | — | ORM: `"string"`; Choices: `string`, `integer`, `boolean`, `json` |
| `updated_at` | `timestamp with time zone` | No | — | ORM: `"auto_now (Django)"` |
| `updated_by_id` | `integer` | Yes | FK → `auth_user.id` | ORM on_delete: SET_NULL |

Constraints:

- `api_systemsettings_setting_key_pk`: p (setting_key)
- `api_systemsettings_updated_by_id_fk`: f (updated_by_id)

Indexes:

- `updated_by_id (implicit Django index)`: updated_by_id

## `api_userprofile`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `role` | `character varying(16)` | No | — | ORM: `"user"`; Choices: `user`, `staff`, `mayor`, `planning` |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | ORM on_delete: CASCADE |
| `contact_number` | `character varying(20)` | No | — | — |
| `permissions` | `jsonb` | No | — | ORM: `"list()"` |
| `preferences` | `jsonb` | No | — | ORM: `"dict()"` |

Constraints:

- `api_userprofile_id_pk`: p (id)
- `api_userprofile_user_id_unique`: u (user_id)
- `api_userprofile_user_id_fk`: f (user_id)

## `auth_group`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(150)` | No | UQ | — |

Constraints:

- `auth_group_id_pk`: p (id)
- `auth_group_name_unique`: u (name)

## `auth_group_permissions`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `group_id` | `integer` | No | FK → `auth_group.id` | ORM on_delete: CASCADE |
| `permission_id` | `integer` | No | FK → `auth_permission.id` | ORM on_delete: CASCADE |

Constraints:

- `auth_group_permissions_id_pk`: p (id)
- `auth_group_permissions_group_id_fk`: f (group_id)
- `auth_group_permissions_permission_id_fk`: f (permission_id)
- `group_permission_unique`: u (group_id, permission_id)

Indexes:

- `group_id (implicit Django index)`: group_id
- `permission_id (implicit Django index)`: permission_id

## `auth_permission`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity; ORM: `"automatic identity"` |
| `name` | `character varying(255)` | No | — | — |
| `content_type_id` | `integer` | No | FK → `django_content_type.id` | ORM on_delete: CASCADE |
| `codename` | `character varying(100)` | No | — | — |

Constraints:

- `auth_permission_id_pk`: p (id)
- `auth_permission_content_type_id_fk`: f (content_type_id)
- `content_type_codename_unique`: u (content_type_id, codename)

Indexes:

- `content_type_id (implicit Django index)`: content_type_id

## `auth_user`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity; ORM: `"automatic identity"` |
| `password` | `character varying(128)` | No | — | — |
| `last_login` | `timestamp with time zone` | Yes | — | — |
| `is_superuser` | `boolean` | No | — | ORM: `false` |
| `username` | `character varying(150)` | No | UQ | — |
| `first_name` | `character varying(150)` | No | — | — |
| `last_name` | `character varying(150)` | No | — | — |
| `email` | `character varying(254)` | No | — | — |
| `is_staff` | `boolean` | No | — | ORM: `false` |
| `is_active` | `boolean` | No | — | ORM: `true` |
| `date_joined` | `timestamp with time zone` | No | — | ORM: `"now()"` |

Constraints:

- `auth_user_id_pk`: p (id)
- `auth_user_username_unique`: u (username)

## `auth_user_groups`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `user_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: CASCADE |
| `group_id` | `integer` | No | FK → `auth_group.id` | ORM on_delete: CASCADE |

Constraints:

- `auth_user_groups_id_pk`: p (id)
- `auth_user_groups_user_id_fk`: f (user_id)
- `auth_user_groups_group_id_fk`: f (group_id)
- `user_group_unique`: u (user_id, group_id)

Indexes:

- `user_id (implicit Django index)`: user_id
- `group_id (implicit Django index)`: group_id

## `auth_user_user_permissions`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `user_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: CASCADE |
| `permission_id` | `integer` | No | FK → `auth_permission.id` | ORM on_delete: CASCADE |

Constraints:

- `auth_user_user_permissions_id_pk`: p (id)
- `auth_user_user_permissions_user_id_fk`: f (user_id)
- `auth_user_user_permissions_permission_id_fk`: f (permission_id)
- `user_permission_unique`: u (user_id, permission_id)

Indexes:

- `user_id (implicit Django index)`: user_id
- `permission_id (implicit Django index)`: permission_id

## `authtoken_token`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `key` | `character varying(40)` | No | PK | — |
| `created` | `timestamp with time zone` | No | — | ORM: `"auto_now_add (Django)"` |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | ORM on_delete: CASCADE |

Constraints:

- `authtoken_token_key_pk`: p (key)
- `authtoken_token_user_id_unique`: u (user_id)
- `authtoken_token_user_id_fk`: f (user_id)

## `django_admin_log`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity; ORM: `"automatic identity"` |
| `action_time` | `timestamp with time zone` | No | — | ORM: `"now()"` |
| `object_id` | `text` | Yes | — | — |
| `object_repr` | `character varying(200)` | No | — | — |
| `action_flag` | `smallint` | No | — | Choices: `1`, `2`, `3` |
| `change_message` | `text` | No | — | — |
| `content_type_id` | `integer` | Yes | FK → `django_content_type.id` | ORM on_delete: SET_NULL |
| `user_id` | `integer` | No | FK → `auth_user.id` | ORM on_delete: CASCADE |

Constraints:

- `django_admin_log_id_pk`: p (id)
- `action_flag_type_check`: "action_flag" >= 0
- `django_admin_log_content_type_id_fk`: f (content_type_id)
- `django_admin_log_user_id_fk`: f (user_id)

Indexes:

- `content_type_id (implicit Django index)`: content_type_id
- `user_id (implicit Django index)`: user_id

## `django_content_type`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity; ORM: `"automatic identity"` |
| `app_label` | `character varying(100)` | No | — | — |
| `model` | `character varying(100)` | No | — | — |

Constraints:

- `django_content_type_id_pk`: p (id)
- `app_label_model_unique`: u (app_label, model)

## `django_migrations`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity; ORM: `"automatic identity"` |
| `app` | `character varying(255)` | No | — | — |
| `name` | `character varying(255)` | No | — | — |
| `applied` | `timestamp with time zone` | No | — | ORM: `"now()"` |

Constraints:

- `django_migrations_id_pk`: p (id)

## `django_session`

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `session_key` | `character varying(40)` | No | PK | — |
| `session_data` | `text` | No | — | — |
| `expire_date` | `timestamp with time zone` | No | — | — |

Constraints:

- `django_session_session_key_pk`: p (session_key)

Indexes:

- `expire_date (implicit Django index)`: expire_date
