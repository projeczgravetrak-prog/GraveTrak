# Cause of death in Mayor document review

Implemented locally on 15 November 2026, with replacement/resubmission checks
extended on 17 November 2026. In **Applications → Review Documents →
Applicant & burial information → Deceased / burial**, the existing details view
now contains **Cause of death**. There is no new applicant form field.

Opening the review automatically reads the current death certificate. Text-based
PDFs are read directly; image files and scanned PDFs use a local Tesseract worker.
The engine, worker, English language data and PDF worker are served by this app.
Uploaded certificates are not sent to an external OCR service. The full extracted
text is used transiently by the authenticated API to locate an explicitly labelled
underlying cause; it is not stored in the database or audit log.

The 16 November table-reading refinement locates the underlying-cause row and
interval column from OCR word coordinates. For a detected table it reads the
value area separately at native image resolution, removes background/form rules
in memory, and accepts a suggestion only when at least two sufficiently confident
readings agree. The full-page reading of the explicitly labelled value can now
corroborate a focused reading. Its score uses every value word, excluding only
surrounding form rules and duration columns; a low-confidence word is retained
and lowers the score rather than disappearing from the phrase. Outer rule marks
such as `~`, underscores and dashes are normalized without correcting medical
wording. Conflicting, clipped, single or low-confidence readings are not accepted.
The labelled-entry parser also removes the printed lower-case `c.` row marker
when OCR duplicates it as `c¢.` or `c©.`. Medical initials such as `C. difficile`,
numbers, non-ASCII letters and parentheses in the actual value are preserved.
An unreliable row is omitted from automatic extraction and remains for manual
review. This does not borrow an immediate/contributing cause or infer a diagnosis.
Page layout now keeps the upload's native pixels instead of enlarging the entire
image before locating the row. The English model uses its own versioned browser
cache key. Previously saved failed scans are automatically retried once when the
review opens; scan-result updates do not create a retry loop. **Read certificate
again** remains available. Confirmed values are never automatically rescanned.

Every OCR page now explicitly starts in automatic whole-page segmentation (PSM
3). If it cannot obtain an agreed table value, it tries single-block segmentation
(PSM 6) as a bounded fallback, with the same labelled-row and agreement guards.
This avoids relying on the engine default or parameters left after a focused
line read. The [Tesseract.js API reference](https://github.com/naptha/tesseract.js/blob/master/docs/api.md)
documents its single-block default. Some certificate layouts need automatic
segmentation; others retain clearer row coordinates in block mode.

## Staff workflow

1. Select the death certificate in the checklist and expand the existing details.
2. Compare the suggested underlying cause with the original certificate.
3. Correct the value or enter it manually if the system cannot read it.
4. Select **Save & confirm cause**. The value, source, reviewer and date are saved.
5. Continue the existing document completeness, interview and burial workflow.

**Open full document** enlarges the current PDF/image inside the application.
Images have zoom and Fit controls; PDFs retain their browser viewer controls.
Use **Back to preview**, the close button, or Escape to return to the same review.
The enlarged view reuses the authenticated file and creates no browser tab.
Other file types offer an explicit Download action. The review and any unsaved
cause/correction edits remain open underneath the viewer.

Unclear, handwritten, unusual-layout, neonatal and missing entries may need manual
transcription. The reader never chooses a disease from another field or invents a
diagnosis. If staff also cannot read the document, use **Needs correction** to
request a clearer copy. Automatic reading is a transcription aid, not proof of
document authenticity.

An unrecorded cause does not block document finalization or burial processing.
Confirmed text can be corrected later by an authorized Mayor reviewer. Unsaved
staff edits block finalization until saved or discarded. Cancelled/rejected
applications show saved values without editing or rescanning.

## Data and access

- Migration: `0048_death_certificate_cause_review`.
- `BurialDocument.file_version` identifies the particular uploaded file.
- `DeathCertificateReview` stores the extracted suggestion separately from the
  confirmed value, scan status/message, source, reviewer and timestamps.
- Both scan and confirmation require the current file version, Mayor role and
  `review_documents` capability. Other application/document responses do not
  expose the cause transcription.
- Replacing the file resets the cause review and changes its version. Late scan
  or confirmation requests for the old file receive HTTP 409. A late scan cannot
  overwrite an already-confirmed manual entry.
- The existing office audit records the action and document reference, without
  copying medical text into the audit log.
- Confirmed transcriptions feed the Mayor dashboard's
  [Cause of Death Analytics](cause-of-death-analytics.md). These are burial-assistance
  record counts, not citywide mortality statistics.

The browser reader processes files up to 10 MB, examines up to four PDF pages,
limits rendering resolution, and stops after two minutes. Manual entry remains
available during reading and after a reader/download failure. Closing the review
or saving a manual entry cancels its reader.

## Validation and rollout

- Full backend suite: 540 tests passed on a disposable PostgreSQL 17 instance.
- Final workflow/upload/cloud-storage checks after lock-order review: 131 passed.
- Full frontend suite after the cross-reading follow-up: 441 tests passed.
- Row-marker cleanup follow-up: 60 certificate, analytics and demographic tests
  passed on disposable PostgreSQL, including preservation of medical wording.
- Production build passed; existing large-chunk notices remain.
- Browser integration uses synthetic PDF and raster certificates with the actual
  reader engines, including image-only scanned PDFs: automatic extraction, manual fallback/correction, reopening,
  and mobile layout. No real applicant certificates are used in these tests.
- Local migration applied after a validated `pg_dump`. Checksums of all original
  business-table columns matched before/after; no application, occupancy or
  notification rows were changed and no cause values were invented/backfilled.
- PDF/image replacement now persists the new filename, size and MIME type, and
  the preview reloads on file-version changes. Delayed old-file downloads cannot
  overwrite the new picture.
- Follow-up reader validation used the current uploaded image and the earlier
  blank-underlying example locally. The current image also passed through the
  actual review UI and disposable API as an unverified suggestion. The newer
  differently worded certificate is also checked as a fresh application, while
  the older working image is checked against a previous failure and the blank
  underlying field remains a negative control. Original application/review
  records are not modified by these diagnostics.
- Resubmission validation replaces a readable, staff-confirmed certificate on
  the same disposable application, then uploads the replacement bytes/filename
  again. Both operations change file version, clear old cause data, reject a
  delayed old-version scan with HTTP 409, and re-extract the replacement cause.

Run backend checks normally with the dependencies in `backend/requirements-test.txt`.
`node scripts/test_cause_of_death_browser.cjs` builds a same-origin test bundle,
starts a disposable API and headless Chrome, and writes screenshots/results under
`.tmp/cause-of-death-review`. Run `npm run build` in `frontend` afterward to restore
the build for the normal configured API URL. The browser fixture script currently
uses the existing portable Python at `.tmp/burial-workflow-python/python.exe`.
For an optional local JPEG diagnostic, set `GRAVETRAK_CERTIFICATE_DIAGNOSTIC` to
the file path and `GRAVETRAK_CERTIFICATE_EXPECTED` to its literal expected
underlying-cause text before running that script. This copies the image into the
disposable fixture only; ordinary browser tests remain entirely synthetic.
For multiple local regression cases, `GRAVETRAK_CERTIFICATE_CASES` accepts a JSON
array of `{ "file": "absolute path", "expected": "literal transcription" }`.
An empty expected string checks manual fallback. Set `previous_failure: true`
to test rescanning a stored failure; otherwise the fixture is a fresh application.
Set `resubmit_to_first: true` on a later readable case to replace the first
diagnostic application's confirmed certificate twice with that case, including
a repeated same-filename upload. These mutations affect only disposable fixtures.

For other deployments, install frontend dependencies with `npm ci`, run the
normal frontend build, and apply `python manage.py migrate` before serving the new
backend. The local migration does not update hosted Render/Supabase environments.

The PDF reader is pinned to `pdfjs-dist` 6.5.438, with scripting/eval disabled.
This version includes the fix in the [Mozilla advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j).
The final dependency audit did not flag the added PDF/OCR packages. It also
reported existing advisories in other project libraries (including Vite,
ExcelJS, PostCSS and build-tool dependencies); those broader upgrades are outside
this feature change (10 remaining advisories: 1 low, 4 moderate, 5 high).
