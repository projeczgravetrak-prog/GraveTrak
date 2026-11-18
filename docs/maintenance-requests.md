# Maintenance requests

Cemetery Staff submits from Apartment Niches: select a saved niche and choose Report Maintenance, or use Report Section Issue. Active requests replace submission with View Maintenance Request. The niche wall displays request indicators separately from occupancy.

CPDO opens Maintenance Requests to review, ask for information, decline with a reason, or schedule a repair with date and assigned team. Start Repair marks an individual niche under maintenance without altering its occupant. Completion restores occupancy and sends the request for staff verification. Staff closes the request or reopens it for further repairs. Section reports track scheduling without automatically placing every niche under maintenance.

In-app updates refresh every 30 seconds and are shown through the Maintenance topbar button. Opening a request acknowledges its notifications for that recipient. No email or SMS is sent by this workflow.

Reports retain location snapshots, author, schedule, and chronological status history. One active request per niche or section is enforced in the database. Updates require a matching timestamp and an allowed role/state transition. Photos (optional JPG/PNG, maximum 3 MB) are stored in the report and served through an authenticated staff/CPDO endpoint; no public media URL is created.

Deployment: run `python manage.py migrate` to apply `0040_maintenance_reports`. No existing occupancy data is migrated or removed.

Validation: `python manage.py test api.tests.test_maintenance_reports api.tests.test_plot_maintenance --noinput` and `npm run build` in frontend.
