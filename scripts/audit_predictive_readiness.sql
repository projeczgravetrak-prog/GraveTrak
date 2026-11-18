-- Read-only aggregate audit. No names, contacts, credentials, or documents.
-- Audit date is the user's Asia/Manila date, not the database host's clock.
\pset pager off
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'Asia/Manila';
SET LOCAL statement_timeout = '20s';

SELECT 'database_scope' AS audit, current_setting('transaction_read_only') AS read_only,
       DATE '2026-11-05' AS audit_date,
       (SELECT count(*) FROM django_migrations WHERE app='api') AS api_migrations;

SELECT 'row_counts' AS audit, 'burial_applications' AS entity, count(*) FROM api_burialapplication
UNION ALL SELECT 'row_counts','legacy_applications',count(*) FROM api_application
UNION ALL SELECT 'row_counts','graves',count(*) FROM api_grave
UNION ALL SELECT 'row_counts','ground_plots',count(*) FROM api_burialplot
UNION ALL SELECT 'row_counts','columbarium_slots',count(*) FROM api_columbariumslot
UNION ALL SELECT 'row_counts','status_events',count(*) FROM api_statusauditlog
UNION ALL SELECT 'row_counts','maintenance_reports',count(*) FROM api_maintenancereport
UNION ALL SELECT 'row_counts','interviews',count(*) FROM api_interviewschedule;

SELECT 'application_status' AS audit, status, count(*) AS records,
       min(submitted_at)::date AS first_submission, max(submitted_at)::date AS last_submission,
       count(approved_at) AS approval_dates, count(completed_at) AS completion_timestamps,
       count(burial_date) AS scheduled_burial_dates, count(burial_executed_date) AS executed_dates,
       count(assigned_plot_id) AS linked_ground_plots,
       count(*) FILTER (WHERE trim(burial_location)<>'') AS location_text
FROM api_burialapplication GROUP BY status ORDER BY status;

SELECT 'monthly_activity' AS audit, month, sum(submissions) AS submissions,
       sum(approvals) AS approvals, sum(completed_burials) AS completed_burials,
       sum(scheduled_dates) AS scheduled_dates
FROM (
  SELECT to_char(submitted_at,'YYYY-MM') AS month, count(*) AS submissions, 0 AS approvals, 0 AS completed_burials, 0 AS scheduled_dates
  FROM api_burialapplication GROUP BY 1
  UNION ALL SELECT to_char(approved_at,'YYYY-MM'),0,count(*),0,0 FROM api_burialapplication WHERE approved_at IS NOT NULL GROUP BY 1
  UNION ALL SELECT to_char(burial_executed_date,'YYYY-MM'),0,0,count(*),0 FROM api_burialapplication WHERE status='completed' AND burial_executed_date IS NOT NULL GROUP BY 1
  UNION ALL SELECT to_char(burial_date,'YYYY-MM'),0,0,0,count(*) FROM api_burialapplication WHERE burial_date IS NOT NULL GROUP BY 1
) events GROUP BY month ORDER BY month;

SELECT 'date_quality' AS audit,
 count(*) FILTER (WHERE submitted_at IS NULL) AS missing_submission,
 count(*) FILTER (WHERE status='completed' AND burial_executed_date IS NULL) AS completed_missing_execution,
 count(*) FILTER (WHERE status<>'completed' AND burial_executed_date IS NOT NULL) AS execution_on_noncompleted,
 count(*) FILTER (WHERE approved_at<submitted_at) AS approval_before_submission,
 count(*) FILTER (WHERE completed_at<submitted_at) AS completion_before_submission,
 count(*) FILTER (WHERE completed_at<approved_at) AS completion_before_approval,
 count(*) FILTER (WHERE burial_executed_date<deceased_date_of_death) AS burial_before_death,
 count(*) FILTER (WHERE burial_executed_date>DATE '2026-11-05') AS future_execution,
 count(*) FILTER (WHERE submitted_at::date>DATE '2026-11-05') AS future_submission,
 count(*) FILTER (WHERE burial_executed_date IS NOT NULL AND burial_date IS NOT NULL AND burial_executed_date<>burial_date) AS execution_differs_from_schedule,
 count(*) FILTER (WHERE burial_executed_date IS NOT NULL AND completed_at IS NOT NULL AND burial_executed_date<>completed_at::date) AS execution_differs_from_completion_local_date,
 count(DISTINCT submitted_at::date) AS distinct_submission_days,
 count(DISTINCT burial_executed_date) FILTER (WHERE status='completed') AS distinct_completed_burial_days
FROM api_burialapplication;

SELECT 'processing_time' AS audit, count(*) AS valid_approval_pairs,
 round(avg(extract(epoch FROM approved_at-submitted_at)/3600)::numeric,2) AS mean_hours,
 round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM approved_at-submitted_at)/3600))::numeric,2) AS median_hours,
 count(*) FILTER (WHERE approved_at-submitted_at<interval '1 minute') AS approvals_under_one_minute
FROM api_burialapplication WHERE approved_at>=submitted_at;

SELECT 'location_linkage' AS audit, a.status,
 coalesce(c.code,CASE WHEN a.burial_location ILIKE '%new%' THEN 'new_text_only' WHEN a.burial_location ILIKE '%old%' THEN 'old_text_only' ELSE 'unknown' END) AS cemetery_source,
 count(*) AS records
FROM api_burialapplication a LEFT JOIN api_burialplot p ON p.id=a.assigned_plot_id LEFT JOIN api_cemetery c ON c.id=p.cemetery_id
GROUP BY a.status,3 ORDER BY a.status,3;

SELECT 'ground_inventory' AS audit,coalesce(c.code,'unlinked') AS cemetery,
 p.status,s.status AS section_status,s.is_active AS section_active,c.is_active AS cemetery_active,
 count(*) AS slots,count(p.assigned_to_id) AS assigned_links,count(p.occupied_by_application_id) AS occupant_links
FROM api_burialplot p LEFT JOIN api_cemetery c ON c.id=p.cemetery_id LEFT JOIN api_cemeterysection s ON s.id=p.section_record_id
GROUP BY 2,p.status,s.status,s.is_active,c.is_active ORDER BY 2,p.status;

SELECT 'niche_inventory' AS audit,cemetery_map,status,count(*) AS slots,
 count(*) FILTER (WHERE trim(coalesce(name,''))<>'') AS with_occupant_name,
 min(created_at)::date AS first_created,max(created_at)::date AS last_created
FROM api_columbariumslot GROUP BY cemetery_map,status ORDER BY cemetery_map,status;

SELECT 'grave_inventory' AS audit,status,count(*) AS graves,
 count(*) FILTER (WHERE trim(dates)<>'') AS with_legacy_dates,
 count(*) FILTER (WHERE dates ~ '^\s*[0-9]{4}\s*[-–—]\s*[0-9]{4}\s*$') AS year_range_only,
 count(*) FILTER (WHERE trim(notes)<>'') AS with_notes,
 count(*) FILTER (WHERE location ILIKE '%old%' OR location ILIKE '%new%') AS cemetery_in_location,
 min(created_at)::date AS first_created,max(created_at)::date AS last_created
FROM api_grave GROUP BY status ORDER BY status;

SELECT 'ground_integrity' AS audit,
 count(*) FILTER (WHERE p.status='available' AND (p.assigned_to_id IS NOT NULL OR p.occupied_by_application_id IS NOT NULL OR a.id IS NOT NULL)) AS available_with_application_link,
 count(*) FILTER (WHERE p.status='occupied' AND p.occupied_by_application_id IS NULL) AS occupied_without_occupant_link,
 count(*) FILTER (WHERE p.section_record_id IS NULL OR p.cemetery_id IS NULL) AS missing_structured_location,
 count(*) FILTER (WHERE p.cemetery_id<>s.cemetery_id) AS section_cemetery_mismatch,
 count(*) FILTER (WHERE g.id IS NOT NULL) AS exact_grave_plot_id_overlap
FROM api_burialplot p LEFT JOIN api_cemeterysection s ON s.id=p.section_record_id
LEFT JOIN api_burialapplication a ON a.assigned_plot_id=p.id
LEFT JOIN api_grave g ON g.grave_id=p.plot_id;

SELECT 'status_history' AS audit,new_status,count(*) AS events,min(changed_at)::date AS first_event,max(changed_at)::date AS last_event
FROM api_statusauditlog GROUP BY new_status ORDER BY new_status;

SELECT 'section_inventory' AS audit,c.code,s.status,s.is_active,count(*) AS sections
FROM api_cemeterysection s LEFT JOIN api_cemetery c ON c.id=s.cemetery_id
GROUP BY c.code,s.status,s.is_active ORDER BY c.code,s.status;

SELECT 'application_provenance_signals' AS audit,
 count(*) FILTER (WHERE deceased_name ~* '(test|demo|sample|dummy)' OR applicant_name ~* '(test|demo|sample|dummy)') AS records_with_testlike_name,
 count(*) FILTER (WHERE application_id ~* '(test|demo|sample|seed)') AS records_with_testlike_id,
 count(DISTINCT date_trunc('minute',submitted_at)) AS distinct_submission_minutes
FROM api_burialapplication;

SELECT 'application_daily_counts' AS audit,submitted_at::date AS day,count(*) AS applications
FROM api_burialapplication GROUP BY 2 ORDER BY 2;

-- Mirror active_section_names()/active_niches() including legacy-map fallback.
WITH legacy AS (
 SELECT 'old' AS code,'section '||chr(n) AS name FROM generate_series(97,110) n
 UNION ALL SELECT 'new','section '||chr(n) FROM generate_series(97,120) n
), overrides AS (
 SELECT c.code,lower(trim(s.name)) AS name FROM api_cemeterysection s JOIN api_cemetery c ON c.id=s.cemetery_id
 UNION SELECT c.code,lower(trim(s.legacy_source_name)) FROM api_cemeterysection s JOIN api_cemetery c ON c.id=s.cemetery_id
 UNION SELECT c.code,lower(trim(s.name)) FROM api_retiredcemeterysection s JOIN api_cemetery c ON c.id=s.cemetery_id
), normalized_overrides AS (
 SELECT code, CASE WHEN name ~ '^(sec(tion)?\s*)?[a-z]$' THEN 'section '||right(name,1) ELSE name END AS name FROM overrides
), visible AS (
 SELECT code,name FROM legacy EXCEPT SELECT code,name FROM normalized_overrides
), visible_names AS (
 SELECT code,name FROM visible
 UNION SELECT c.code, CASE WHEN lower(trim(s.name)) ~ '^(sec(tion)?\s*)?[a-z]$' THEN 'section '||right(lower(trim(s.name)),1) ELSE lower(trim(s.name)) END
 FROM api_cemeterysection s JOIN api_cemetery c ON c.id=s.cemetery_id WHERE s.is_active AND c.is_active
), visibility AS (
 SELECT n.*,EXISTS (SELECT 1 FROM visible_names v WHERE v.code=n.cemetery_map AND
 (lower(trim(n.section))=v.name OR (v.name ~ '^section [a-z]$' AND lower(trim(n.section)) IN (right(v.name,1),'section'||right(v.name,1),'sec '||right(v.name,1)))))
 AND NOT EXISTS (SELECT 1 FROM api_cemetery c WHERE c.code=n.cemetery_map AND NOT c.is_active) AS active
 FROM api_columbariumslot n
)
SELECT 'niche_active_inventory' AS audit,cemetery_map,active,status,count(*) AS slots
FROM visibility GROUP BY cemetery_map,active,status ORDER BY cemetery_map,active,status;

WITH linked AS (
 SELECT a.id,a.status,a.approved_at,n.id AS niche_id,n.status AS niche_status
 FROM api_burialapplication a LEFT JOIN api_columbariumslot n ON right(a.burial_location,length(n.id)+2)='['||n.id||']'
 WHERE trim(a.burial_location)<>''
)
SELECT 'text_assignment_integrity' AS audit,count(*) AS applications_with_locations,
 count(niche_id) AS matching_niche_ids,count(*) FILTER (WHERE niche_status='occupied') AS matched_occupied_niches,
 count(DISTINCT niche_id) AS distinct_matched_niches
FROM linked;

SELECT 'occupied_niche_linkage' AS audit,count(*) AS occupied_niches,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM api_burialapplication a WHERE right(a.burial_location,length(n.id)+2)='['||n.id||']')) AS matched_application_location
FROM api_columbariumslot n WHERE n.status='occupied';

SELECT 'legacy_application_status' AS audit,status,count(*) FROM api_application GROUP BY status ORDER BY status;

COMMIT;
