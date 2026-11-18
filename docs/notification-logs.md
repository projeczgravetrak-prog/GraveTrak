# Mayor's Office notification logs

Open **Email & SMS Logs** in the Mayor's Office sidebar. Each channel uses existing outbox records and shows recipients, application references, stored message text, timestamps, provider references and status details. Search, status and Philippine-local creation-date filters apply before pagination (10 records per page).

The read-only `/api/notification-logs/` endpoint requires an authenticated Mayor role. Other office roles and citizens are denied. Viewing or refreshing never sends a message, retries an attempt, or marks an in-app notification read. No schema migration is needed.

The screen reports recorded outcomes: provider acceptance is not confirmed delivery. Missing timestamps are displayed as “Not recorded”; none are inferred. Message details show saved plain text, not the rendered email template. This covers application notification outboxes, not verification codes or messages sent outside those outboxes. Records follow existing outbox retention and deletion behavior.

Verification: 5 Django API tests passed for access control, read-only behavior, recorded content, date boundaries, filtering, pagination and missing linked SMS recipients. Frontend production build passed. Browser visual verification was unavailable in this session.
