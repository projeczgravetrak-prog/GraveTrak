# UniSMS demo setup

The backend supports UniSMS alongside the existing PhilSMS provider. Set
SMS_PROVIDER to select exactly one provider. No database migration is needed.

## Local setup

1. Open **backend/.env.sms**. This private file is ignored by Git and loaded by
   Django automatically. **.env.sms.example is a template**, not the active file.
2. Put your UniSMS **secret** API key after UNISMS_SECRET_KEY=. Do not put it in
   frontend settings, source code, chat, or screenshots.
3. Keep SMS_PROVIDER=unisms and UNISMS_SENDER_ID=Unisoft, matching your account.
4. Leave `UNISMS_TEST_RECIPIENT=` blank for normal sending to each opted-in
   application owner's saved profile number. For a demo limited to one phone,
   optionally set it to your own supported test number (09... or +639...).
   A nonblank value blocks other recipients; it never redirects their messages.
5. Set UNISMS_ENABLED=1 and restart Django. The development reloader also watches
   this file. Process/hosting environment variables take priority over the file.
6. On the **citizen/application owner's** GraveTrak account, save their valid
   mobile number and turn on **SMS Notifications** in Settings. SMS is opt-in and
   uses that owner's saved profile number. With the optional demo limit enabled,
   the profile number must match the configured test recipient.
7. Use a test application to create **one new interview schedule or approval
   update** in CMO. Check the recipient phone, UniSMS message history, and the
   CMO Email & SMS Logs. Each actual submission uses account credits.

Messages use short ASCII text, at most 160 characters, with no links. Full
application/interview details remain in the existing in-app and email notices.
Reserved space is described as awaiting actual burial confirmation.

When starting through the project launcher, use
`./START-BACKEND.ps1 -EnableNotifications`. Without that switch the launcher
explicitly disables SMS and email, overriding the private configuration files.
Restart an already-running backend after changing its startup environment. The
development reloader watches `.env.sms`; other server processes require a restart.

The default Unisoft sender supports Globe and DITO recipients, not Smart/TNT/Sun.
The carrier rejects unsupported recipients; number prefixes alone cannot reliably
identify the current carrier after mobile number portability.

## Delivery and recovery

- An accepted API response is recorded as **Accepted by Provider**, with its
  reference ID. It does not prove handset delivery. Check the phone and UniSMS
  dashboard; delivery webhooks are not configured by this integration.
- HTTP errors are recorded without raw response bodies or secrets. Unsupported
  networks, sender restrictions, or depleted credits may prevent sending.
- Each new, opted-in event is claimed once after the database transaction commits.
  A timeout or ambiguous response is marked unknown and is not automatically
  retried, since metadata is not a provider-side idempotency guarantee.
- Disabled, opted-out, failed, attempted, or historical notifications are never
  replayed when SMS is enabled. Queued records are bound to their original provider.
- The existing send_pending_sms management command recovers only unattempted,
  eligible pending records for the currently selected provider.
- Set UNISMS_ENABLED=0 to disable new UniSMS dispatch. The selected provider does
  not fall back to PhilSMS if its configuration is incomplete.
- For hosting, set SMS_PROVIDER, UNISMS_ENABLED, UNISMS_SECRET_KEY,
  UNISMS_SENDER_ID, and optionally UNISMS_TEST_RECIPIENT in the backend service's
  environment. The local private file should not be uploaded.

Official contract: https://unismsapi.com/docs/sms

Student/default-sender limits: https://unismsapi.com/docs/students
