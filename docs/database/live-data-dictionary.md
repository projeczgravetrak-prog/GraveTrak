# Verified live Supabase data dictionary

Types and nullable columns use PostgreSQL semantics. PK = primary key; UQ = single-column unique;
FK = foreign key. Composite and conditional uniqueness appears beneath each table.

Django `choices` are application validation, not PostgreSQL enum types. ORM defaults and
`on_delete` are application behavior; SQL defaults and foreign-key actions are documented separately.

## `api_application`

Rows at audit: **4**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `character varying(32)` | No | PK | — |
| `name` | `character varying(128)` | No | — | — |
| `applicant` | `character varying(128)` | No | — | — |
| `submitted` | `character varying(64)` | No | — | — |
| `status` | `character varying(32)` | No | — | — |

Constraints:

- `api_application_pkey`: PRIMARY KEY (id)

Indexes:

- `api_application_id_613986d0_like`: CREATE INDEX api_application_id_613986d0_like ON public.api_application USING btree (id varchar_pattern_ops)
- `api_application_pkey`: CREATE UNIQUE INDEX api_application_pkey ON public.api_application USING btree (id)

## `api_burialapplication`

Rows at audit: **42**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `deceased_name` | `character varying(255)` | No | — | — |
| `applicant_name` | `character varying(255)` | No | — | — |
| `status` | `character varying(20)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `submitted_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `action_required_reason` | `text` | No | — | — |
| `applicant_address` | `text` | No | — | — |
| `applicant_contact_email` | `character varying(254)` | No | — | — |
| `applicant_contact_phone` | `character varying(20)` | No | — | — |
| `applicant_relationship` | `character varying(50)` | No | — | — |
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
| `deceased_gender` | `character varying(10)` | Yes | — | — |
| `rejected_at` | `timestamp with time zone` | Yes | — | — |
| `rejection_reason` | `text` | No | — | — |
| `reviewed_at` | `timestamp with time zone` | Yes | — | — |
| `reviewed_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `submitted_at` | `timestamp with time zone` | No | — | — |
| `assigned_plot_id` | `bigint` | Yes | UQ; FK → `api_burialplot.id` | — |
| `deceased_date_of_birth` | `date` | Yes | — | — |
| `place_of_birth` | `character varying(255)` | Yes | — | — |
| `funeral_home` | `character varying(255)` | Yes | — | — |
| `client_age` | `smallint` | Yes | — | — |
| `client_gender` | `character varying(10)` | Yes | — | — |
| `client_civil_status` | `character varying(20)` | No | — | — |
| `client_educational_attainment` | `character varying(120)` | No | — | — |
| `client_occupation` | `character varying(120)` | No | — | — |
| `client_income` | `character varying(120)` | No | — | — |
| `client_address` | `text` | No | — | — |
| `cancellation_reason` | `text` | No | — | — |
| `cancelled_at` | `timestamp with time zone` | Yes | — | — |

Constraints:

- `api_burialapplicatio_assigned_plot_id_fdb954b6_fk_api_buria`: FOREIGN KEY (assigned_plot_id) REFERENCES api_burialplot(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialapplication_application_id_key`: UNIQUE (application_id)
- `api_burialapplication_assigned_plot_id_key`: UNIQUE (assigned_plot_id)
- `api_burialapplication_client_age_check`: CHECK ((client_age >= 0))
- `api_burialapplication_pkey`: PRIMARY KEY (id)
- `api_burialapplication_reviewed_by_id_038a6ef3_fk_auth_user_id`: FOREIGN KEY (reviewed_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialapplication_submitted_by_id_e27b8c0f_fk_auth_user_id`: FOREIGN KEY (submitted_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_buriala_created_750afd_idx`: CREATE INDEX api_buriala_created_750afd_idx ON public.api_burialapplication USING btree (created_at)
- `api_buriala_status_eff709_idx`: CREATE INDEX api_buriala_status_eff709_idx ON public.api_burialapplication USING btree (status)
- `api_buriala_submitt_9939bb_idx`: CREATE INDEX api_buriala_submitt_9939bb_idx ON public.api_burialapplication USING btree (submitted_by_id)
- `api_burialapplication_application_id_938911ae_like`: CREATE INDEX api_burialapplication_application_id_938911ae_like ON public.api_burialapplication USING btree (application_id varchar_pattern_ops)
- `api_burialapplication_application_id_key`: CREATE UNIQUE INDEX api_burialapplication_application_id_key ON public.api_burialapplication USING btree (application_id)
- `api_burialapplication_assigned_plot_id_key`: CREATE UNIQUE INDEX api_burialapplication_assigned_plot_id_key ON public.api_burialapplication USING btree (assigned_plot_id)
- `api_burialapplication_pkey`: CREATE UNIQUE INDEX api_burialapplication_pkey ON public.api_burialapplication USING btree (id)
- `api_burialapplication_reviewed_by_id_038a6ef3`: CREATE INDEX api_burialapplication_reviewed_by_id_038a6ef3 ON public.api_burialapplication USING btree (reviewed_by_id)
- `api_burialapplication_status_5f8d8761`: CREATE INDEX api_burialapplication_status_5f8d8761 ON public.api_burialapplication USING btree (status)
- `api_burialapplication_status_5f8d8761_like`: CREATE INDEX api_burialapplication_status_5f8d8761_like ON public.api_burialapplication USING btree (status varchar_pattern_ops)
- `api_burialapplication_submitted_by_id_e27b8c0f`: CREATE INDEX api_burialapplication_submitted_by_id_e27b8c0f ON public.api_burialapplication USING btree (submitted_by_id)

## `api_burialdocument`

Rows at audit: **221**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `document_type` | `character varying(30)` | No | — | — |
| `verified` | `boolean` | No | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | — |
| `document_file` | `character varying(100)` | No | — | — |
| `file_name` | `character varying(255)` | No | — | — |
| `file_size` | `integer` | No | — | — |
| `mime_type` | `character varying(100)` | No | — | — |
| `uploaded_at` | `timestamp with time zone` | No | — | — |
| `uploaded_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `verification_note` | `text` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `verified_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `verification_status` | `character varying(24)` | No | — | — |

Constraints:

- `api_burialdocument_application_id_4acbd4b4_fk`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialdocument_application_id_document_type_fd101210_uniq`: UNIQUE (application_id, document_type)
- `api_burialdocument_pkey`: PRIMARY KEY (id)
- `api_burialdocument_uploaded_by_id_79f8bd7c_fk_auth_user_id`: FOREIGN KEY (uploaded_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialdocument_verified_by_id_77144179_fk_auth_user_id`: FOREIGN KEY (verified_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_buriald_applica_a16803_idx`: CREATE INDEX api_buriald_applica_a16803_idx ON public.api_burialdocument USING btree (application_id)
- `api_buriald_documen_f48b2a_idx`: CREATE INDEX api_buriald_documen_f48b2a_idx ON public.api_burialdocument USING btree (document_type)
- `api_burialdocument_application_id_4acbd4b4`: CREATE INDEX api_burialdocument_application_id_4acbd4b4 ON public.api_burialdocument USING btree (application_id)
- `api_burialdocument_application_id_document_type_fd101210_uniq`: CREATE UNIQUE INDEX api_burialdocument_application_id_document_type_fd101210_uniq ON public.api_burialdocument USING btree (application_id, document_type)
- `api_burialdocument_pkey`: CREATE UNIQUE INDEX api_burialdocument_pkey ON public.api_burialdocument USING btree (id)
- `api_burialdocument_uploaded_by_id_79f8bd7c`: CREATE INDEX api_burialdocument_uploaded_by_id_79f8bd7c ON public.api_burialdocument USING btree (uploaded_by_id)
- `api_burialdocument_verification_status_3c7b1300`: CREATE INDEX api_burialdocument_verification_status_3c7b1300 ON public.api_burialdocument USING btree (verification_status)
- `api_burialdocument_verification_status_3c7b1300_like`: CREATE INDEX api_burialdocument_verification_status_3c7b1300_like ON public.api_burialdocument USING btree (verification_status varchar_pattern_ops)
- `api_burialdocument_verified_by_id_77144179`: CREATE INDEX api_burialdocument_verified_by_id_77144179 ON public.api_burialdocument USING btree (verified_by_id)

## `api_burialplot`

Rows at audit: **3,559**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `plot_id` | `character varying(50)` | No | UQ | — |
| `section` | `character varying(10)` | No | — | — |
| `plot_number` | `integer` | No | — | — |
| `location_description` | `character varying(255)` | No | — | — |
| `latitude` | `double precision` | Yes | — | — |
| `longitude` | `double precision` | Yes | — | — |
| `status` | `character varying(20)` | No | — | — |
| `notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `assigned_to_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | — |
| `occupied_by_application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | — |
| `cemetery_id` | `bigint` | Yes | FK → `api_cemetery.id` | — |
| `section_record_id` | `bigint` | Yes | FK → `api_cemeterysection.id` | — |
| `maintenance_previous_status` | `character varying(20)` | No | — | — |
| `maintenance_notes` | `text` | No | — | — |
| `legacy_plot_id` | `character varying(50)` | No | — | — |

Constraints:

- `api_burialplot_assigned_to_id_d7341673_fk_api_buria`: FOREIGN KEY (assigned_to_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialplot_assigned_to_id_key`: UNIQUE (assigned_to_id)
- `api_burialplot_cemetery_id_d4dd4a84_fk_api_cemetery_id`: FOREIGN KEY (cemetery_id) REFERENCES api_cemetery(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialplot_occupied_by_applicat_0c36ce79_fk_api_buria`: FOREIGN KEY (occupied_by_application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialplot_occupied_by_application_id_key`: UNIQUE (occupied_by_application_id)
- `api_burialplot_pkey`: PRIMARY KEY (id)
- `api_burialplot_plot_id_key`: UNIQUE (plot_id)
- `api_burialplot_section_record_id_00db542e_fk_api_cemet`: FOREIGN KEY (section_record_id) REFERENCES api_cemeterysection(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_burialp_section_fdc4d3_idx`: CREATE INDEX api_burialp_section_fdc4d3_idx ON public.api_burialplot USING btree (section, plot_number)
- `api_burialp_status_338cca_idx`: CREATE INDEX api_burialp_status_338cca_idx ON public.api_burialplot USING btree (status)
- `api_burialplot_assigned_to_id_key`: CREATE UNIQUE INDEX api_burialplot_assigned_to_id_key ON public.api_burialplot USING btree (assigned_to_id)
- `api_burialplot_cemetery_id_d4dd4a84`: CREATE INDEX api_burialplot_cemetery_id_d4dd4a84 ON public.api_burialplot USING btree (cemetery_id)
- `api_burialplot_legacy_plot_id_77c4c7da`: CREATE INDEX api_burialplot_legacy_plot_id_77c4c7da ON public.api_burialplot USING btree (legacy_plot_id)
- `api_burialplot_legacy_plot_id_77c4c7da_like`: CREATE INDEX api_burialplot_legacy_plot_id_77c4c7da_like ON public.api_burialplot USING btree (legacy_plot_id varchar_pattern_ops)
- `api_burialplot_occupied_by_application_id_key`: CREATE UNIQUE INDEX api_burialplot_occupied_by_application_id_key ON public.api_burialplot USING btree (occupied_by_application_id)
- `api_burialplot_pkey`: CREATE UNIQUE INDEX api_burialplot_pkey ON public.api_burialplot USING btree (id)
- `api_burialplot_plot_id_5c4cf53d_like`: CREATE INDEX api_burialplot_plot_id_5c4cf53d_like ON public.api_burialplot USING btree (plot_id varchar_pattern_ops)
- `api_burialplot_plot_id_key`: CREATE UNIQUE INDEX api_burialplot_plot_id_key ON public.api_burialplot USING btree (plot_id)
- `api_burialplot_section_03b744e3`: CREATE INDEX api_burialplot_section_03b744e3 ON public.api_burialplot USING btree (section)
- `api_burialplot_section_03b744e3_like`: CREATE INDEX api_burialplot_section_03b744e3_like ON public.api_burialplot USING btree (section varchar_pattern_ops)
- `api_burialplot_section_record_id_00db542e`: CREATE INDEX api_burialplot_section_record_id_00db542e ON public.api_burialplot USING btree (section_record_id)
- `api_burialplot_status_fb1a9998`: CREATE INDEX api_burialplot_status_fb1a9998 ON public.api_burialplot USING btree (status)
- `api_burialplot_status_fb1a9998_like`: CREATE INDEX api_burialplot_status_fb1a9998_like ON public.api_burialplot USING btree (status varchar_pattern_ops)

## `api_burialrecord`

Rows at audit: **30**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `verification` | `character varying(16)` | No | — | — |
| `actual_burial_date` | `date` | Yes | — | — |
| `burial_cemetery` | `character varying(32)` | No | — | — |
| `burial_location` | `character varying(255)` | No | — | — |
| `is_legacy` | `boolean` | No | — | — |
| `notes` | `text` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | — |
| `grave_id` | `bigint` | Yes | UQ; FK → `api_grave.id` | — |
| `niche_id` | `character varying(50)` | Yes | UQ; FK → `api_columbariumslot.id` | — |
| `plot_id` | `bigint` | Yes | UQ; FK → `api_burialplot.id` | — |
| `verified_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `deceased_gender` | `character varying(10)` | No | — | — |

Constraints:

- `api_burialrecord_application_id_b7181385_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialrecord_application_id_key`: UNIQUE (application_id)
- `api_burialrecord_grave_id_9757e0ec_fk_api_grave_id`: FOREIGN KEY (grave_id) REFERENCES api_grave(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialrecord_grave_id_key`: UNIQUE (grave_id)
- `api_burialrecord_niche_id_f17e94b0_fk_api_columbariumslot_id`: FOREIGN KEY (niche_id) REFERENCES api_columbariumslot(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialrecord_niche_id_key`: UNIQUE (niche_id)
- `api_burialrecord_pkey`: PRIMARY KEY (id)
- `api_burialrecord_plot_id_44c0376a_fk_api_burialplot_id`: FOREIGN KEY (plot_id) REFERENCES api_burialplot(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialrecord_plot_id_key`: UNIQUE (plot_id)
- `api_burialrecord_verified_by_id_cd4e2f69_fk_auth_user_id`: FOREIGN KEY (verified_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `burial_date_requires_confirmation`: CHECK (((actual_burial_date IS NULL) OR ((verification)::text = 'confirmed'::text)))
- `burial_record_one_location`: CHECK ((((grave_id IS NULL) AND (niche_id IS NOT NULL) AND (plot_id IS NULL)) OR ((grave_id IS NOT NULL) AND (niche_id IS NULL) AND (plot_id IS NULL)) OR ((grave_id IS NULL) AND (niche_id IS NULL) AND (plot_id IS NOT NULL))))

Indexes:

- `api_burialrecord_application_id_key`: CREATE UNIQUE INDEX api_burialrecord_application_id_key ON public.api_burialrecord USING btree (application_id)
- `api_burialrecord_grave_id_key`: CREATE UNIQUE INDEX api_burialrecord_grave_id_key ON public.api_burialrecord USING btree (grave_id)
- `api_burialrecord_niche_id_f17e94b0_like`: CREATE INDEX api_burialrecord_niche_id_f17e94b0_like ON public.api_burialrecord USING btree (niche_id varchar_pattern_ops)
- `api_burialrecord_niche_id_key`: CREATE UNIQUE INDEX api_burialrecord_niche_id_key ON public.api_burialrecord USING btree (niche_id)
- `api_burialrecord_pkey`: CREATE UNIQUE INDEX api_burialrecord_pkey ON public.api_burialrecord USING btree (id)
- `api_burialrecord_plot_id_key`: CREATE UNIQUE INDEX api_burialrecord_plot_id_key ON public.api_burialrecord USING btree (plot_id)
- `api_burialrecord_verified_by_id_cd4e2f69`: CREATE INDEX api_burialrecord_verified_by_id_cd4e2f69 ON public.api_burialrecord USING btree (verified_by_id)

## `api_burialverificationevent`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `action` | `character varying(20)` | No | — | — |
| `previous_state` | `jsonb` | No | — | — |
| `new_state` | `jsonb` | No | — | — |
| `notes` | `text` | No | — | — |
| `recorded_at` | `timestamp with time zone` | No | — | — |
| `actor_id` | `integer` | No | FK → `auth_user.id` | — |
| `record_id` | `bigint` | No | FK → `api_burialrecord.id` | — |

Constraints:

- `api_burialverificati_record_id_64173cd9_fk_api_buria`: FOREIGN KEY (record_id) REFERENCES api_burialrecord(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialverificationevent_actor_id_b07edff6_fk_auth_user_id`: FOREIGN KEY (actor_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_burialverificationevent_pkey`: PRIMARY KEY (id)

Indexes:

- `api_burialverificationevent_actor_id_b07edff6`: CREATE INDEX api_burialverificationevent_actor_id_b07edff6 ON public.api_burialverificationevent USING btree (actor_id)
- `api_burialverificationevent_pkey`: CREATE UNIQUE INDEX api_burialverificationevent_pkey ON public.api_burialverificationevent USING btree (id)
- `api_burialverificationevent_record_id_64173cd9`: CREATE INDEX api_burialverificationevent_record_id_64173cd9 ON public.api_burialverificationevent USING btree (record_id)

## `api_cemetery`

Rows at audit: **2**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `code` | `character varying(32)` | No | UQ | — |
| `name` | `character varying(128)` | No | — | — |
| `is_active` | `boolean` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `boundary_geometry` | `jsonb` | No | — | — |

Constraints:

- `api_cemetery_code_key`: UNIQUE (code)
- `api_cemetery_pkey`: PRIMARY KEY (id)

Indexes:

- `api_cemetery_code_22e10bac_like`: CREATE INDEX api_cemetery_code_22e10bac_like ON public.api_cemetery USING btree (code varchar_pattern_ops)
- `api_cemetery_code_key`: CREATE UNIQUE INDEX api_cemetery_code_key ON public.api_cemetery USING btree (code)
- `api_cemetery_pkey`: CREATE UNIQUE INDEX api_cemetery_pkey ON public.api_cemetery USING btree (id)

## `api_cemeterypathway`

Rows at audit: **8**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `name` | `character varying(128)` | No | — | — |
| `pathway_type` | `character varying(24)` | No | — | — |
| `width_meters` | `numeric(5,2)` | No | — | — |
| `description` | `text` | No | — | — |
| `is_active` | `boolean` | No | — | — |
| `geometry` | `jsonb` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `cemetery_id` | `bigint` | No | FK → `api_cemetery.id` | — |

Constraints:

- `api_cemeterypathway_cemetery_id_bc22780a_fk_api_cemetery_id`: FOREIGN KEY (cemetery_id) REFERENCES api_cemetery(id) DEFERRABLE INITIALLY DEFERRED
- `api_cemeterypathway_pkey`: PRIMARY KEY (id)
- `unique_pathway_name_per_cemetery`: UNIQUE (cemetery_id, name)

Indexes:

- `api_cemeterypathway_cemetery_id_bc22780a`: CREATE INDEX api_cemeterypathway_cemetery_id_bc22780a ON public.api_cemeterypathway USING btree (cemetery_id)
- `api_cemeterypathway_is_active_ecd6ba45`: CREATE INDEX api_cemeterypathway_is_active_ecd6ba45 ON public.api_cemeterypathway USING btree (is_active)
- `api_cemeterypathway_pkey`: CREATE UNIQUE INDEX api_cemeterypathway_pkey ON public.api_cemeterypathway USING btree (id)
- `unique_pathway_name_per_cemetery`: CREATE UNIQUE INDEX unique_pathway_name_per_cemetery ON public.api_cemeterypathway USING btree (cemetery_id, name)

## `api_cemeterysection`

Rows at audit: **43**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `name` | `character varying(128)` | No | — | — |
| `status` | `character varying(24)` | No | — | — |
| `estimated_stack_height` | `integer` | No | — | — |
| `geometry` | `jsonb` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `cemetery_id` | `bigint` | Yes | FK → `api_cemetery.id` | — |
| `description` | `text` | No | — | — |
| `display_order` | `integer` | No | — | — |
| `is_active` | `boolean` | No | — | — |
| `zone_code` | `character varying(32)` | No | — | — |
| `layout_orientation` | `character varying(16)` | No | — | — |
| `legacy_source_name` | `character varying(128)` | No | — | — |
| `layout_rows` | `integer` | Yes | — | — |
| `layout_columns` | `integer` | Yes | — | — |

Constraints:

- `api_cemeterysection_cemetery_id_347d615d_fk_api_cemetery_id`: FOREIGN KEY (cemetery_id) REFERENCES api_cemetery(id) DEFERRABLE INITIALLY DEFERRED
- `api_cemeterysection_display_order_check`: CHECK ((display_order >= 0))
- `api_cemeterysection_estimated_stack_height_check`: CHECK ((estimated_stack_height >= 0))
- `api_cemeterysection_layout_columns_check`: CHECK ((layout_columns >= 0))
- `api_cemeterysection_layout_rows_check`: CHECK ((layout_rows >= 0))
- `api_cemeterysection_pkey`: PRIMARY KEY (id)
- `unique_section_name_per_cemetery`: UNIQUE (cemetery_id, name)

Indexes:

- `api_cemeterysection_cemetery_id_347d615d`: CREATE INDEX api_cemeterysection_cemetery_id_347d615d ON public.api_cemeterysection USING btree (cemetery_id)
- `api_cemeterysection_is_active_58f904ae`: CREATE INDEX api_cemeterysection_is_active_58f904ae ON public.api_cemeterysection USING btree (is_active)
- `api_cemeterysection_pkey`: CREATE UNIQUE INDEX api_cemeterysection_pkey ON public.api_cemeterysection USING btree (id)
- `api_cemeterysection_zone_code_0e961c7f`: CREATE INDEX api_cemeterysection_zone_code_0e961c7f ON public.api_cemeterysection USING btree (zone_code)
- `api_cemeterysection_zone_code_0e961c7f_like`: CREATE INDEX api_cemeterysection_zone_code_0e961c7f_like ON public.api_cemeterysection USING btree (zone_code varchar_pattern_ops)
- `unique_section_name_per_cemetery`: CREATE UNIQUE INDEX unique_section_name_per_cemetery ON public.api_cemeterysection USING btree (cemetery_id, name)
- `unique_zone_code_per_cemetery`: CREATE UNIQUE INDEX unique_zone_code_per_cemetery ON public.api_cemeterysection USING btree (cemetery_id, zone_code) WHERE (NOT ((zone_code)::text = ''::text))

## `api_citizenrequest`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `kind` | `character varying(16)` | No | — | — |
| `message` | `text` | No | — | — |
| `status` | `character varying(16)` | No | — | — |
| `cancellation_reason` | `text` | No | — | — |
| `reply` | `text` | No | — | — |
| `responded_at` | `timestamp with time zone` | Yes | — | — |
| `reply_dismissed` | `boolean` | No | — | — |
| `office_read` | `boolean` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `application_id` | `integer` | Yes | FK → `api_burialapplication.id` | — |
| `responded_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `submitted_by_id` | `integer` | No | FK → `auth_user.id` | — |

Constraints:

- `api_citizenrequest_application_id_9c7fee67_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_citizenrequest_pkey`: PRIMARY KEY (id)
- `api_citizenrequest_responded_by_id_685d0485_fk_auth_user_id`: FOREIGN KEY (responded_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_citizenrequest_submitted_by_id_3dcea97b_fk_auth_user_id`: FOREIGN KEY (submitted_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_citizenrequest_application_id_9c7fee67`: CREATE INDEX api_citizenrequest_application_id_9c7fee67 ON public.api_citizenrequest USING btree (application_id)
- `api_citizenrequest_pkey`: CREATE UNIQUE INDEX api_citizenrequest_pkey ON public.api_citizenrequest USING btree (id)
- `api_citizenrequest_responded_by_id_685d0485`: CREATE INDEX api_citizenrequest_responded_by_id_685d0485 ON public.api_citizenrequest USING btree (responded_by_id)
- `api_citizenrequest_submitted_by_id_3dcea97b`: CREATE INDEX api_citizenrequest_submitted_by_id_3dcea97b ON public.api_citizenrequest USING btree (submitted_by_id)

## `api_columbariumslot`

Rows at audit: **16,450**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `character varying(50)` | No | PK | — |
| `section` | `character varying(50)` | No | — | — |
| `floor` | `integer` | No | — | — |
| `col` | `integer` | No | — | — |
| `status` | `character varying(16)` | No | — | — |
| `name` | `character varying(255)` | Yes | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `cemetery_map` | `character varying(16)` | No | — | — |
| `maintenance_previous_status` | `character varying(20)` | No | — | — |
| `maintenance_notes` | `text` | No | — | — |
| `custom_layout` | `boolean` | No | — | — |
| `slot_index` | `smallint` | No | — | — |

Constraints:

- `api_columbariumslot_pkey`: PRIMARY KEY (id)
- `api_columbariumslot_section_floor_col_cemete_5a2b546e_uniq`: UNIQUE (section, floor, col, cemetery_map, slot_index)
- `api_columbariumslot_slot_index_check`: CHECK ((slot_index >= 0))

Indexes:

- `api_columbariumslot_id_44f22f58_like`: CREATE INDEX api_columbariumslot_id_44f22f58_like ON public.api_columbariumslot USING btree (id varchar_pattern_ops)
- `api_columbariumslot_pkey`: CREATE UNIQUE INDEX api_columbariumslot_pkey ON public.api_columbariumslot USING btree (id)
- `api_columbariumslot_section_floor_col_cemete_5a2b546e_uniq`: CREATE UNIQUE INDEX api_columbariumslot_section_floor_col_cemete_5a2b546e_uniq ON public.api_columbariumslot USING btree (section, floor, col, cemetery_map, slot_index)

## `api_emailoutbox`

Rows at audit: **29**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `recipient_email` | `character varying(254)` | No | — | — |
| `subject` | `character varying(255)` | No | — | — |
| `body` | `text` | No | — | — |
| `status` | `character varying(32)` | No | — | — |
| `provider_message_id` | `character varying(255)` | No | — | — |
| `error_message` | `character varying(255)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `attempted_at` | `timestamp with time zone` | Yes | — | — |
| `notification_id` | `bigint` | No | UQ; FK → `api_notification.id` | — |

Constraints:

- `api_emailoutbox_notification_id_7cdadd18_fk_api_notification_id`: FOREIGN KEY (notification_id) REFERENCES api_notification(id) DEFERRABLE INITIALLY DEFERRED
- `api_emailoutbox_notification_id_key`: UNIQUE (notification_id)
- `api_emailoutbox_pkey`: PRIMARY KEY (id)

Indexes:

- `api_emailoutbox_notification_id_key`: CREATE UNIQUE INDEX api_emailoutbox_notification_id_key ON public.api_emailoutbox USING btree (notification_id)
- `api_emailoutbox_pkey`: CREATE UNIQUE INDEX api_emailoutbox_pkey ON public.api_emailoutbox USING btree (id)
- `api_emailoutbox_status_88efaff3`: CREATE INDEX api_emailoutbox_status_88efaff3 ON public.api_emailoutbox USING btree (status)
- `api_emailoutbox_status_88efaff3_like`: CREATE INDEX api_emailoutbox_status_88efaff3_like ON public.api_emailoutbox USING btree (status varchar_pattern_ops)

## `api_emailverification`

Rows at audit: **2**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `verified_email` | `character varying(254)` | No | — | — |
| `verified_at` | `timestamp with time zone` | Yes | — | — |
| `pending_email` | `character varying(254)` | No | — | — |
| `code_hash` | `character varying(128)` | No | — | — |
| `expires_at` | `timestamp with time zone` | Yes | — | — |
| `attempts` | `smallint` | No | — | — |
| `requested_at` | `timestamp with time zone` | Yes | — | — |
| `window_started_at` | `timestamp with time zone` | Yes | — | — |
| `send_count` | `smallint` | No | — | — |
| `delivery_status` | `character varying(32)` | No | — | — |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | — |

Constraints:

- `api_emailverification_attempts_check`: CHECK ((attempts >= 0))
- `api_emailverification_pkey`: PRIMARY KEY (id)
- `api_emailverification_send_count_check`: CHECK ((send_count >= 0))
- `api_emailverification_user_id_0be8a555_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_emailverification_user_id_key`: UNIQUE (user_id)

Indexes:

- `api_emailverification_pkey`: CREATE UNIQUE INDEX api_emailverification_pkey ON public.api_emailverification USING btree (id)
- `api_emailverification_user_id_key`: CREATE UNIQUE INDEX api_emailverification_user_id_key ON public.api_emailverification USING btree (user_id)

## `api_familycompositionmember`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `name` | `character varying(255)` | No | — | — |
| `age` | `smallint` | Yes | — | — |
| `sex` | `character varying(10)` | No | — | — |
| `civil_status` | `character varying(20)` | No | — | — |
| `educational_attainment` | `character varying(120)` | No | — | — |
| `occupation` | `character varying(120)` | No | — | — |
| `income` | `character varying(120)` | No | — | — |
| `relationship` | `character varying(80)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | — |

Constraints:

- `api_familycompositio_application_id_b09d5da9_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_familycompositionmember_age_check`: CHECK ((age >= 0))
- `api_familycompositionmember_pkey`: PRIMARY KEY (id)

Indexes:

- `api_familycompositionmember_application_id_b09d5da9`: CREATE INDEX api_familycompositionmember_application_id_b09d5da9 ON public.api_familycompositionmember USING btree (application_id)
- `api_familycompositionmember_pkey`: CREATE UNIQUE INDEX api_familycompositionmember_pkey ON public.api_familycompositionmember USING btree (id)

## `api_grave`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `grave_id` | `character varying(32)` | No | UQ | — |
| `name` | `character varying(128)` | No | — | — |
| `dates` | `character varying(64)` | No | — | — |
| `location` | `character varying(128)` | No | — | — |
| `status` | `character varying(16)` | No | — | — |
| `latitude` | `double precision` | Yes | — | — |
| `longitude` | `double precision` | Yes | — | — |
| `notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `created_by_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_grave_created_by_id_8768dadd_fk_auth_user_id`: FOREIGN KEY (created_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_grave_grave_id_key`: UNIQUE (grave_id)
- `api_grave_pkey`: PRIMARY KEY (id)

Indexes:

- `api_grave_created_by_id_8768dadd`: CREATE INDEX api_grave_created_by_id_8768dadd ON public.api_grave USING btree (created_by_id)
- `api_grave_grave_id_1e99bc55_like`: CREATE INDEX api_grave_grave_id_1e99bc55_like ON public.api_grave USING btree (grave_id varchar_pattern_ops)
- `api_grave_grave_id_key`: CREATE UNIQUE INDEX api_grave_grave_id_key ON public.api_grave USING btree (grave_id)
- `api_grave_pkey`: CREATE UNIQUE INDEX api_grave_pkey ON public.api_grave USING btree (id)

## `api_interviewschedule`

Rows at audit: **17**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `scheduled_date` | `date` | No | — | — |
| `scheduled_time` | `time without time zone` | No | — | — |
| `location` | `character varying(255)` | No | — | — |
| `notes` | `text` | No | — | — |
| `required_documents` | `text` | No | — | — |
| `status` | `character varying(20)` | No | — | — |
| `completed` | `boolean` | No | — | — |
| `completed_at` | `timestamp with time zone` | Yes | — | — |
| `completion_notes` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `application_id` | `integer` | No | UQ; FK → `api_burialapplication.id` | — |
| `created_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `duration_minutes` | `integer` | Yes | — | — |
| `cancelled_at` | `timestamp with time zone` | Yes | — | — |
| `cancellation_reason` | `text` | No | — | — |
| `notification_version` | `integer` | No | — | — |

Constraints:

- `api_interviewschedul_application_id_cfc3ea8b_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_interviewschedule_application_id_key`: UNIQUE (application_id)
- `api_interviewschedule_created_by_id_c31b4912_fk_auth_user_id`: FOREIGN KEY (created_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_interviewschedule_duration_minutes_check`: CHECK ((duration_minutes >= 0))
- `api_interviewschedule_notification_version_check`: CHECK ((notification_version >= 0))
- `api_interviewschedule_pkey`: PRIMARY KEY (id)

Indexes:

- `api_interviewschedule_application_id_key`: CREATE UNIQUE INDEX api_interviewschedule_application_id_key ON public.api_interviewschedule USING btree (application_id)
- `api_interviewschedule_created_by_id_c31b4912`: CREATE INDEX api_interviewschedule_created_by_id_c31b4912 ON public.api_interviewschedule USING btree (created_by_id)
- `api_interviewschedule_pkey`: CREATE UNIQUE INDEX api_interviewschedule_pkey ON public.api_interviewschedule USING btree (id)

## `api_maintenancereport`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `target_key` | `character varying(180)` | No | — | — |
| `cemetery_code` | `character varying(32)` | No | — | — |
| `section_name` | `character varying(128)` | No | — | — |
| `floor` | `integer` | Yes | — | — |
| `column` | `integer` | Yes | — | — |
| `issue_type` | `character varying(32)` | No | — | — |
| `description` | `text` | No | — | — |
| `urgency` | `character varying(16)` | No | — | — |
| `status` | `character varying(24)` | No | — | — |
| `scheduled_date` | `date` | Yes | — | — |
| `assigned_team` | `character varying(160)` | No | — | — |
| `photo` | `bytea` | Yes | — | — |
| `photo_type` | `character varying(32)` | No | — | — |
| `history` | `jsonb` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `niche_id` | `character varying(50)` | Yes | FK → `api_columbariumslot.id` | — |
| `reported_by_id` | `integer` | No | FK → `auth_user.id` | — |
| `section_record_id` | `bigint` | Yes | FK → `api_cemeterysection.id` | — |

Constraints:

- `api_maintenancerepor_niche_id_045f016e_fk_api_colum`: FOREIGN KEY (niche_id) REFERENCES api_columbariumslot(id) DEFERRABLE INITIALLY DEFERRED
- `api_maintenancerepor_section_record_id_40f7fe31_fk_api_cemet`: FOREIGN KEY (section_record_id) REFERENCES api_cemeterysection(id) DEFERRABLE INITIALLY DEFERRED
- `api_maintenancereport_column_check`: CHECK (("column" >= 0))
- `api_maintenancereport_floor_check`: CHECK ((floor >= 0))
- `api_maintenancereport_pkey`: PRIMARY KEY (id)
- `api_maintenancereport_reported_by_id_4397d931_fk_auth_user_id`: FOREIGN KEY (reported_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_maintenancereport_niche_id_045f016e`: CREATE INDEX api_maintenancereport_niche_id_045f016e ON public.api_maintenancereport USING btree (niche_id)
- `api_maintenancereport_niche_id_045f016e_like`: CREATE INDEX api_maintenancereport_niche_id_045f016e_like ON public.api_maintenancereport USING btree (niche_id varchar_pattern_ops)
- `api_maintenancereport_pkey`: CREATE UNIQUE INDEX api_maintenancereport_pkey ON public.api_maintenancereport USING btree (id)
- `api_maintenancereport_reported_by_id_4397d931`: CREATE INDEX api_maintenancereport_reported_by_id_4397d931 ON public.api_maintenancereport USING btree (reported_by_id)
- `api_maintenancereport_section_record_id_40f7fe31`: CREATE INDEX api_maintenancereport_section_record_id_40f7fe31 ON public.api_maintenancereport USING btree (section_record_id)
- `one_active_maintenance_report_per_target`: CREATE UNIQUE INDEX one_active_maintenance_report_per_target ON public.api_maintenancereport USING btree (target_key) WHERE (NOT ((status)::text = ANY ((ARRAY['closed'::character varying, 'declined'::character varying])::text[])))

## `api_mayorrecordarchive`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `archived_at` | `timestamp with time zone` | No | — | — |
| `archived_by_name` | `character varying(255)` | No | — | — |
| `reason` | `character varying(500)` | No | — | — |
| `restored_at` | `timestamp with time zone` | Yes | — | — |
| `application_id` | `integer` | Yes | UQ; FK → `api_burialapplication.id` | — |
| `transfer_request_id` | `bigint` | Yes | UQ; FK → `api_citizenrequest.id` | — |
| `archived_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `restored_by_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_mayorrecordarchi_application_id_9e9c776e_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_mayorrecordarchi_transfer_request_id_4dea196a_fk_api_citiz`: FOREIGN KEY (transfer_request_id) REFERENCES api_citizenrequest(id) DEFERRABLE INITIALLY DEFERRED
- `api_mayorrecordarchive_application_id_key`: UNIQUE (application_id)
- `api_mayorrecordarchive_archived_by_id_571a1549_fk_auth_user_id`: FOREIGN KEY (archived_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_mayorrecordarchive_pkey`: PRIMARY KEY (id)
- `api_mayorrecordarchive_restored_by_id_55aa4d55_fk_auth_user_id`: FOREIGN KEY (restored_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_mayorrecordarchive_transfer_request_id_key`: UNIQUE (transfer_request_id)
- `mayor_archive_one_target`: CHECK ((((application_id IS NOT NULL) AND (transfer_request_id IS NULL)) OR ((application_id IS NULL) AND (transfer_request_id IS NOT NULL))))

Indexes:

- `api_mayorrecordarchive_application_id_key`: CREATE UNIQUE INDEX api_mayorrecordarchive_application_id_key ON public.api_mayorrecordarchive USING btree (application_id)
- `api_mayorrecordarchive_archived_by_id_571a1549`: CREATE INDEX api_mayorrecordarchive_archived_by_id_571a1549 ON public.api_mayorrecordarchive USING btree (archived_by_id)
- `api_mayorrecordarchive_pkey`: CREATE UNIQUE INDEX api_mayorrecordarchive_pkey ON public.api_mayorrecordarchive USING btree (id)
- `api_mayorrecordarchive_restored_by_id_55aa4d55`: CREATE INDEX api_mayorrecordarchive_restored_by_id_55aa4d55 ON public.api_mayorrecordarchive USING btree (restored_by_id)
- `api_mayorrecordarchive_transfer_request_id_key`: CREATE UNIQUE INDEX api_mayorrecordarchive_transfer_request_id_key ON public.api_mayorrecordarchive USING btree (transfer_request_id)

## `api_nichelayoutevent`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `cemetery_map` | `character varying(16)` | No | — | — |
| `section` | `character varying(50)` | No | — | — |
| `column` | `integer` | No | — | — |
| `previous_layout` | `jsonb` | No | — | — |
| `new_layout` | `jsonb` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `actor_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_nichelayoutevent_actor_id_3b589f00_fk_auth_user_id`: FOREIGN KEY (actor_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_nichelayoutevent_column_check`: CHECK (("column" >= 0))
- `api_nichelayoutevent_pkey`: PRIMARY KEY (id)

Indexes:

- `api_nichelayoutevent_actor_id_3b589f00`: CREATE INDEX api_nichelayoutevent_actor_id_3b589f00 ON public.api_nichelayoutevent USING btree (actor_id)
- `api_nichelayoutevent_pkey`: CREATE UNIQUE INDEX api_nichelayoutevent_pkey ON public.api_nichelayoutevent USING btree (id)

## `api_notification`

Rows at audit: **39**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `notification_type` | `character varying(30)` | No | — | — |
| `title` | `character varying(255)` | No | — | — |
| `message` | `text` | No | — | — |
| `read` | `boolean` | No | — | — |
| `read_at` | `timestamp with time zone` | Yes | — | — |
| `sent` | `boolean` | No | — | — |
| `sent_at` | `timestamp with time zone` | Yes | — | — |
| `send_via_email` | `boolean` | No | — | — |
| `send_via_sms` | `boolean` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `application_id` | `integer` | Yes | FK → `api_burialapplication.id` | — |
| `recipient_id` | `integer` | No | FK → `auth_user.id` | — |
| `event_key` | `character varying(160)` | Yes | UQ | — |

Constraints:

- `api_notification_application_id_bba617e1_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_notification_event_key_key`: UNIQUE (event_key)
- `api_notification_pkey`: PRIMARY KEY (id)
- `api_notification_recipient_id_ad4ce955_fk_auth_user_id`: FOREIGN KEY (recipient_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_notific_read_210757_idx`: CREATE INDEX api_notific_read_210757_idx ON public.api_notification USING btree (read)
- `api_notific_recipie_5c719b_idx`: CREATE INDEX api_notific_recipie_5c719b_idx ON public.api_notification USING btree (recipient_id, created_at DESC)
- `api_notification_application_id_bba617e1`: CREATE INDEX api_notification_application_id_bba617e1 ON public.api_notification USING btree (application_id)
- `api_notification_event_key_79e0559f_like`: CREATE INDEX api_notification_event_key_79e0559f_like ON public.api_notification USING btree (event_key varchar_pattern_ops)
- `api_notification_event_key_key`: CREATE UNIQUE INDEX api_notification_event_key_key ON public.api_notification USING btree (event_key)
- `api_notification_pkey`: CREATE UNIQUE INDEX api_notification_pkey ON public.api_notification USING btree (id)
- `api_notification_recipient_id_ad4ce955`: CREATE INDEX api_notification_recipient_id_ad4ce955 ON public.api_notification USING btree (recipient_id)

## `api_officeauditevent`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `office` | `character varying(16)` | No | — | — |
| `actor_name` | `character varying(255)` | No | — | — |
| `action` | `character varying(160)` | No | — | — |
| `resource` | `character varying(64)` | No | — | — |
| `target_id` | `character varying(128)` | No | — | — |
| `details` | `character varying(500)` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `actor_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_officeauditevent_actor_id_5d879d8c_fk_auth_user_id`: FOREIGN KEY (actor_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_officeauditevent_pkey`: PRIMARY KEY (id)

Indexes:

- `api_officeauditevent_actor_id_5d879d8c`: CREATE INDEX api_officeauditevent_actor_id_5d879d8c ON public.api_officeauditevent USING btree (actor_id)
- `api_officeauditevent_pkey`: CREATE UNIQUE INDEX api_officeauditevent_pkey ON public.api_officeauditevent USING btree (id)
- `office_audit_recent_idx`: CREATE INDEX office_audit_recent_idx ON public.api_officeauditevent USING btree (office, created_at DESC, id DESC)

## `api_operationsreport`

Rows at audit: **1**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `title` | `character varying(200)` | No | — | — |
| `notes` | `text` | No | — | — |
| `period_from` | `date` | No | — | — |
| `period_to` | `date` | No | — | — |
| `snapshot` | `jsonb` | No | — | — |
| `submitted_at` | `timestamp with time zone` | No | — | — |
| `acknowledged_at` | `timestamp with time zone` | Yes | — | — |
| `acknowledged_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `submitted_by_id` | `integer` | No | FK → `auth_user.id` | — |
| `archived_at` | `timestamp with time zone` | Yes | — | — |
| `archived_by_id` | `integer` | Yes | FK → `auth_user.id` | — |
| `archive_reason` | `character varying(500)` | No | — | — |
| `restored_at` | `timestamp with time zone` | Yes | — | — |
| `restored_by_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_operationsreport_acknowledged_by_id_83a3beb1_fk_auth_user`: FOREIGN KEY (acknowledged_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_operationsreport_archived_by_id_ff67ffaf_fk_auth_user_id`: FOREIGN KEY (archived_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_operationsreport_pkey`: PRIMARY KEY (id)
- `api_operationsreport_restored_by_id_3af744e1_fk_auth_user_id`: FOREIGN KEY (restored_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_operationsreport_submitted_by_id_47d2a412_fk_auth_user_id`: FOREIGN KEY (submitted_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_operationsreport_acknowledged_by_id_83a3beb1`: CREATE INDEX api_operationsreport_acknowledged_by_id_83a3beb1 ON public.api_operationsreport USING btree (acknowledged_by_id)
- `api_operationsreport_archived_by_id_ff67ffaf`: CREATE INDEX api_operationsreport_archived_by_id_ff67ffaf ON public.api_operationsreport USING btree (archived_by_id)
- `api_operationsreport_pkey`: CREATE UNIQUE INDEX api_operationsreport_pkey ON public.api_operationsreport USING btree (id)
- `api_operationsreport_restored_by_id_3af744e1`: CREATE INDEX api_operationsreport_restored_by_id_3af744e1 ON public.api_operationsreport USING btree (restored_by_id)
- `api_operationsreport_submitted_by_id_47d2a412`: CREATE INDEX api_operationsreport_submitted_by_id_47d2a412 ON public.api_operationsreport USING btree (submitted_by_id)

## `api_retiredcemeterysection`

Rows at audit: **1**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `name` | `character varying(128)` | No | — | — |
| `cemetery_id` | `bigint` | No | FK → `api_cemetery.id` | — |

Constraints:

- `api_retiredcemeterys_cemetery_id_faef41e1_fk_api_cemet`: FOREIGN KEY (cemetery_id) REFERENCES api_cemetery(id) DEFERRABLE INITIALLY DEFERRED
- `api_retiredcemeterysection_pkey`: PRIMARY KEY (id)
- `unique_retired_section_name`: UNIQUE (cemetery_id, name)

Indexes:

- `api_retiredcemeterysection_cemetery_id_faef41e1`: CREATE INDEX api_retiredcemeterysection_cemetery_id_faef41e1 ON public.api_retiredcemeterysection USING btree (cemetery_id)
- `api_retiredcemeterysection_pkey`: CREATE UNIQUE INDEX api_retiredcemeterysection_pkey ON public.api_retiredcemeterysection USING btree (id)
- `unique_retired_section_name`: CREATE UNIQUE INDEX unique_retired_section_name ON public.api_retiredcemeterysection USING btree (cemetery_id, name)

## `api_savedgrave`

Rows at audit: **3**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `grave_id` | `character varying(200)` | No | — | — |
| `cemetery` | `character varying(3)` | No | — | — |
| `details` | `jsonb` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `user_id` | `integer` | No | FK → `auth_user.id` | — |

Constraints:

- `api_savedgrave_pkey`: PRIMARY KEY (id)
- `api_savedgrave_user_id_0a78146b_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `unique_user_saved_grave`: UNIQUE (user_id, cemetery, grave_id)

Indexes:

- `api_savedgrave_pkey`: CREATE UNIQUE INDEX api_savedgrave_pkey ON public.api_savedgrave USING btree (id)
- `api_savedgrave_user_id_0a78146b`: CREATE INDEX api_savedgrave_user_id_0a78146b ON public.api_savedgrave USING btree (user_id)
- `unique_user_saved_grave`: CREATE UNIQUE INDEX unique_user_saved_grave ON public.api_savedgrave USING btree (user_id, cemetery, grave_id)

## `api_smsoutbox`

Rows at audit: **23**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `event_key` | `character varying(160)` | No | UQ | — |
| `notification_type` | `character varying(30)` | No | — | — |
| `recipient_number` | `character varying(20)` | No | — | — |
| `message` | `text` | No | — | — |
| `status` | `character varying(32)` | No | — | — |
| `eligible_for_delivery` | `boolean` | No | — | — |
| `provider` | `character varying(100)` | No | — | — |
| `provider_message_id` | `character varying(255)` | No | — | — |
| `error_message` | `text` | No | — | — |
| `created_at` | `timestamp with time zone` | No | — | — |
| `sent_at` | `timestamp with time zone` | Yes | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | — |
| `notification_id` | `bigint` | Yes | UQ; FK → `api_notification.id` | — |
| `recipient_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_smsoutbox_application_id_7b5d1835_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_smsoutbox_event_key_key`: UNIQUE (event_key)
- `api_smsoutbox_notification_id_62660b07_fk_api_notification_id`: FOREIGN KEY (notification_id) REFERENCES api_notification(id) DEFERRABLE INITIALLY DEFERRED
- `api_smsoutbox_notification_id_key`: UNIQUE (notification_id)
- `api_smsoutbox_pkey`: PRIMARY KEY (id)
- `api_smsoutbox_recipient_id_e85e1d9e_fk_auth_user_id`: FOREIGN KEY (recipient_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_smsoutbox_application_id_7b5d1835`: CREATE INDEX api_smsoutbox_application_id_7b5d1835 ON public.api_smsoutbox USING btree (application_id)
- `api_smsoutbox_event_key_13d68891_like`: CREATE INDEX api_smsoutbox_event_key_13d68891_like ON public.api_smsoutbox USING btree (event_key varchar_pattern_ops)
- `api_smsoutbox_event_key_key`: CREATE UNIQUE INDEX api_smsoutbox_event_key_key ON public.api_smsoutbox USING btree (event_key)
- `api_smsoutbox_notification_id_key`: CREATE UNIQUE INDEX api_smsoutbox_notification_id_key ON public.api_smsoutbox USING btree (notification_id)
- `api_smsoutbox_pkey`: CREATE UNIQUE INDEX api_smsoutbox_pkey ON public.api_smsoutbox USING btree (id)
- `api_smsoutbox_recipient_id_e85e1d9e`: CREATE INDEX api_smsoutbox_recipient_id_e85e1d9e ON public.api_smsoutbox USING btree (recipient_id)

## `api_statusauditlog`

Rows at audit: **50**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `old_status` | `character varying(20)` | No | — | — |
| `new_status` | `character varying(20)` | No | — | — |
| `changed_at` | `timestamp with time zone` | No | — | — |
| `reason` | `text` | No | — | — |
| `ip_address` | `inet` | Yes | — | — |
| `user_agent` | `text` | No | — | — |
| `application_id` | `integer` | No | FK → `api_burialapplication.id` | — |
| `changed_by_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_statusauditlog_application_id_4a4201ba_fk_api_buria`: FOREIGN KEY (application_id) REFERENCES api_burialapplication(id) DEFERRABLE INITIALLY DEFERRED
- `api_statusauditlog_changed_by_id_9e3cd0c8_fk_auth_user_id`: FOREIGN KEY (changed_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_statusauditlog_pkey`: PRIMARY KEY (id)

Indexes:

- `api_statusa_applica_69aff2_idx`: CREATE INDEX api_statusa_applica_69aff2_idx ON public.api_statusauditlog USING btree (application_id)
- `api_statusa_changed_89084e_idx`: CREATE INDEX api_statusa_changed_89084e_idx ON public.api_statusauditlog USING btree (changed_at)
- `api_statusauditlog_application_id_4a4201ba`: CREATE INDEX api_statusauditlog_application_id_4a4201ba ON public.api_statusauditlog USING btree (application_id)
- `api_statusauditlog_changed_by_id_9e3cd0c8`: CREATE INDEX api_statusauditlog_changed_by_id_9e3cd0c8 ON public.api_statusauditlog USING btree (changed_by_id)
- `api_statusauditlog_pkey`: CREATE UNIQUE INDEX api_statusauditlog_pkey ON public.api_statusauditlog USING btree (id)

## `api_systemsettings`

Rows at audit: **1**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `setting_key` | `character varying(100)` | No | PK | — |
| `setting_value` | `text` | No | — | — |
| `description` | `text` | No | — | — |
| `value_type` | `character varying(20)` | No | — | — |
| `updated_at` | `timestamp with time zone` | No | — | — |
| `updated_by_id` | `integer` | Yes | FK → `auth_user.id` | — |

Constraints:

- `api_systemsettings_pkey`: PRIMARY KEY (setting_key)
- `api_systemsettings_updated_by_id_4982b09d_fk_auth_user_id`: FOREIGN KEY (updated_by_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `api_systemsettings_pkey`: CREATE UNIQUE INDEX api_systemsettings_pkey ON public.api_systemsettings USING btree (setting_key)
- `api_systemsettings_setting_key_ca998a83_like`: CREATE INDEX api_systemsettings_setting_key_ca998a83_like ON public.api_systemsettings USING btree (setting_key varchar_pattern_ops)
- `api_systemsettings_updated_by_id_4982b09d`: CREATE INDEX api_systemsettings_updated_by_id_4982b09d ON public.api_systemsettings USING btree (updated_by_id)

## `api_userprofile`

Rows at audit: **18**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `role` | `character varying(16)` | No | — | — |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | — |
| `contact_number` | `character varying(20)` | No | — | — |
| `permissions` | `jsonb` | No | — | — |
| `preferences` | `jsonb` | No | — | — |

Constraints:

- `api_userprofile_pkey`: PRIMARY KEY (id)
- `api_userprofile_user_id_5a1c1c92_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `api_userprofile_user_id_key`: UNIQUE (user_id)

Indexes:

- `api_userprofile_pkey`: CREATE UNIQUE INDEX api_userprofile_pkey ON public.api_userprofile USING btree (id)
- `api_userprofile_user_id_key`: CREATE UNIQUE INDEX api_userprofile_user_id_key ON public.api_userprofile USING btree (user_id)

## `auth_group`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `name` | `character varying(150)` | No | UQ | — |

Constraints:

- `auth_group_name_key`: UNIQUE (name)
- `auth_group_pkey`: PRIMARY KEY (id)

Indexes:

- `auth_group_name_a6ea08ec_like`: CREATE INDEX auth_group_name_a6ea08ec_like ON public.auth_group USING btree (name varchar_pattern_ops)
- `auth_group_name_key`: CREATE UNIQUE INDEX auth_group_name_key ON public.auth_group USING btree (name)
- `auth_group_pkey`: CREATE UNIQUE INDEX auth_group_pkey ON public.auth_group USING btree (id)

## `auth_group_permissions`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `group_id` | `integer` | No | FK → `auth_group.id` | — |
| `permission_id` | `integer` | No | FK → `auth_permission.id` | — |

Constraints:

- `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm`: FOREIGN KEY (permission_id) REFERENCES auth_permission(id) DEFERRABLE INITIALLY DEFERRED
- `auth_group_permissions_group_id_b120cbf9_fk_auth_group_id`: FOREIGN KEY (group_id) REFERENCES auth_group(id) DEFERRABLE INITIALLY DEFERRED
- `auth_group_permissions_group_id_permission_id_0cd325b0_uniq`: UNIQUE (group_id, permission_id)
- `auth_group_permissions_pkey`: PRIMARY KEY (id)

Indexes:

- `auth_group_permissions_group_id_b120cbf9`: CREATE INDEX auth_group_permissions_group_id_b120cbf9 ON public.auth_group_permissions USING btree (group_id)
- `auth_group_permissions_group_id_permission_id_0cd325b0_uniq`: CREATE UNIQUE INDEX auth_group_permissions_group_id_permission_id_0cd325b0_uniq ON public.auth_group_permissions USING btree (group_id, permission_id)
- `auth_group_permissions_permission_id_84c5c92e`: CREATE INDEX auth_group_permissions_permission_id_84c5c92e ON public.auth_group_permissions USING btree (permission_id)
- `auth_group_permissions_pkey`: CREATE UNIQUE INDEX auth_group_permissions_pkey ON public.auth_group_permissions USING btree (id)

## `auth_permission`

Rows at audit: **144**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `name` | `character varying(255)` | No | — | — |
| `content_type_id` | `integer` | No | FK → `django_content_type.id` | — |
| `codename` | `character varying(100)` | No | — | — |

Constraints:

- `auth_permission_content_type_id_2f476e4b_fk_django_co`: FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED
- `auth_permission_content_type_id_codename_01ab375a_uniq`: UNIQUE (content_type_id, codename)
- `auth_permission_pkey`: PRIMARY KEY (id)

Indexes:

- `auth_permission_content_type_id_2f476e4b`: CREATE INDEX auth_permission_content_type_id_2f476e4b ON public.auth_permission USING btree (content_type_id)
- `auth_permission_content_type_id_codename_01ab375a_uniq`: CREATE UNIQUE INDEX auth_permission_content_type_id_codename_01ab375a_uniq ON public.auth_permission USING btree (content_type_id, codename)
- `auth_permission_pkey`: CREATE UNIQUE INDEX auth_permission_pkey ON public.auth_permission USING btree (id)

## `auth_user`

Rows at audit: **20**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `password` | `character varying(128)` | No | — | — |
| `last_login` | `timestamp with time zone` | Yes | — | — |
| `is_superuser` | `boolean` | No | — | — |
| `username` | `character varying(150)` | No | UQ | — |
| `first_name` | `character varying(150)` | No | — | — |
| `last_name` | `character varying(150)` | No | — | — |
| `email` | `character varying(254)` | No | — | — |
| `is_staff` | `boolean` | No | — | — |
| `is_active` | `boolean` | No | — | — |
| `date_joined` | `timestamp with time zone` | No | — | — |

Constraints:

- `auth_user_pkey`: PRIMARY KEY (id)
- `auth_user_username_key`: UNIQUE (username)

Indexes:

- `auth_user_pkey`: CREATE UNIQUE INDEX auth_user_pkey ON public.auth_user USING btree (id)
- `auth_user_username_6821ab7c_like`: CREATE INDEX auth_user_username_6821ab7c_like ON public.auth_user USING btree (username varchar_pattern_ops)
- `auth_user_username_key`: CREATE UNIQUE INDEX auth_user_username_key ON public.auth_user USING btree (username)

## `auth_user_groups`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `user_id` | `integer` | No | FK → `auth_user.id` | — |
| `group_id` | `integer` | No | FK → `auth_group.id` | — |

Constraints:

- `auth_user_groups_group_id_97559544_fk_auth_group_id`: FOREIGN KEY (group_id) REFERENCES auth_group(id) DEFERRABLE INITIALLY DEFERRED
- `auth_user_groups_pkey`: PRIMARY KEY (id)
- `auth_user_groups_user_id_6a12ed8b_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `auth_user_groups_user_id_group_id_94350c0c_uniq`: UNIQUE (user_id, group_id)

Indexes:

- `auth_user_groups_group_id_97559544`: CREATE INDEX auth_user_groups_group_id_97559544 ON public.auth_user_groups USING btree (group_id)
- `auth_user_groups_pkey`: CREATE UNIQUE INDEX auth_user_groups_pkey ON public.auth_user_groups USING btree (id)
- `auth_user_groups_user_id_6a12ed8b`: CREATE INDEX auth_user_groups_user_id_6a12ed8b ON public.auth_user_groups USING btree (user_id)
- `auth_user_groups_user_id_group_id_94350c0c_uniq`: CREATE UNIQUE INDEX auth_user_groups_user_id_group_id_94350c0c_uniq ON public.auth_user_groups USING btree (user_id, group_id)

## `auth_user_user_permissions`

Rows at audit: **0**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `user_id` | `integer` | No | FK → `auth_user.id` | — |
| `permission_id` | `integer` | No | FK → `auth_permission.id` | — |

Constraints:

- `auth_user_user_permi_permission_id_1fbb5f2c_fk_auth_perm`: FOREIGN KEY (permission_id) REFERENCES auth_permission(id) DEFERRABLE INITIALLY DEFERRED
- `auth_user_user_permissions_pkey`: PRIMARY KEY (id)
- `auth_user_user_permissions_user_id_a95ead1b_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `auth_user_user_permissions_user_id_permission_id_14a6b632_uniq`: UNIQUE (user_id, permission_id)

Indexes:

- `auth_user_user_permissions_permission_id_1fbb5f2c`: CREATE INDEX auth_user_user_permissions_permission_id_1fbb5f2c ON public.auth_user_user_permissions USING btree (permission_id)
- `auth_user_user_permissions_pkey`: CREATE UNIQUE INDEX auth_user_user_permissions_pkey ON public.auth_user_user_permissions USING btree (id)
- `auth_user_user_permissions_user_id_a95ead1b`: CREATE INDEX auth_user_user_permissions_user_id_a95ead1b ON public.auth_user_user_permissions USING btree (user_id)
- `auth_user_user_permissions_user_id_permission_id_14a6b632_uniq`: CREATE UNIQUE INDEX auth_user_user_permissions_user_id_permission_id_14a6b632_uniq ON public.auth_user_user_permissions USING btree (user_id, permission_id)

## `authtoken_token`

Rows at audit: **6**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `key` | `character varying(40)` | No | PK | — |
| `created` | `timestamp with time zone` | No | — | — |
| `user_id` | `integer` | No | UQ; FK → `auth_user.id` | — |

Constraints:

- `authtoken_token_pkey`: PRIMARY KEY (key)
- `authtoken_token_user_id_35299eff_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED
- `authtoken_token_user_id_key`: UNIQUE (user_id)

Indexes:

- `authtoken_token_key_10f0b77e_like`: CREATE INDEX authtoken_token_key_10f0b77e_like ON public.authtoken_token USING btree (key varchar_pattern_ops)
- `authtoken_token_pkey`: CREATE UNIQUE INDEX authtoken_token_pkey ON public.authtoken_token USING btree (key)
- `authtoken_token_user_id_key`: CREATE UNIQUE INDEX authtoken_token_user_id_key ON public.authtoken_token USING btree (user_id)

## `django_admin_log`

Rows at audit: **18**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `action_time` | `timestamp with time zone` | No | — | — |
| `object_id` | `text` | Yes | — | — |
| `object_repr` | `character varying(200)` | No | — | — |
| `action_flag` | `smallint` | No | — | — |
| `change_message` | `text` | No | — | — |
| `content_type_id` | `integer` | Yes | FK → `django_content_type.id` | — |
| `user_id` | `integer` | No | FK → `auth_user.id` | — |

Constraints:

- `django_admin_log_action_flag_check`: CHECK ((action_flag >= 0))
- `django_admin_log_content_type_id_c4bce8eb_fk_django_co`: FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED
- `django_admin_log_pkey`: PRIMARY KEY (id)
- `django_admin_log_user_id_c564eba6_fk_auth_user_id`: FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED

Indexes:

- `django_admin_log_content_type_id_c4bce8eb`: CREATE INDEX django_admin_log_content_type_id_c4bce8eb ON public.django_admin_log USING btree (content_type_id)
- `django_admin_log_pkey`: CREATE UNIQUE INDEX django_admin_log_pkey ON public.django_admin_log USING btree (id)
- `django_admin_log_user_id_c564eba6`: CREATE INDEX django_admin_log_user_id_c564eba6 ON public.django_admin_log USING btree (user_id)

## `django_content_type`

Rows at audit: **36**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `integer` | No | PK | identity |
| `app_label` | `character varying(100)` | No | — | — |
| `model` | `character varying(100)` | No | — | — |

Constraints:

- `django_content_type_app_label_model_76bd3d3b_uniq`: UNIQUE (app_label, model)
- `django_content_type_pkey`: PRIMARY KEY (id)

Indexes:

- `django_content_type_app_label_model_76bd3d3b_uniq`: CREATE UNIQUE INDEX django_content_type_app_label_model_76bd3d3b_uniq ON public.django_content_type USING btree (app_label, model)
- `django_content_type_pkey`: CREATE UNIQUE INDEX django_content_type_pkey ON public.django_content_type USING btree (id)

## `django_migrations`

Rows at audit: **69**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | No | PK | identity |
| `app` | `character varying(255)` | No | — | — |
| `name` | `character varying(255)` | No | — | — |
| `applied` | `timestamp with time zone` | No | — | — |

Constraints:

- `django_migrations_pkey`: PRIMARY KEY (id)

Indexes:

- `django_migrations_pkey`: CREATE UNIQUE INDEX django_migrations_pkey ON public.django_migrations USING btree (id)

## `django_session`

Rows at audit: **5**.

| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |
| --- | --- | --- | --- | --- |
| `session_key` | `character varying(40)` | No | PK | — |
| `session_data` | `text` | No | — | — |
| `expire_date` | `timestamp with time zone` | No | — | — |

Constraints:

- `django_session_pkey`: PRIMARY KEY (session_key)

Indexes:

- `django_session_expire_date_a5c62663`: CREATE INDEX django_session_expire_date_a5c62663 ON public.django_session USING btree (expire_date)
- `django_session_pkey`: CREATE UNIQUE INDEX django_session_pkey ON public.django_session USING btree (session_key)
- `django_session_session_key_c0390e0f_like`: CREATE INDEX django_session_session_key_c0390e0f_like ON public.django_session USING btree (session_key varchar_pattern_ops)
