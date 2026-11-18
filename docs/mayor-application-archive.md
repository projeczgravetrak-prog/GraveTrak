# Mayor application archive

The Mayor's Office can archive completed, cancelled or rejected burial applications and resolved or cancelled transfer requests. Active applications and open transfer requests remain in their processing tabs. The API enforces the same policy, including all-or-nothing validation of bulk archive requests.

- **Finalized:** use the record's Archive button.
- **Cancelled / Rejected:** select records, then Move to Archive.
- **Transfer Plots:** choose Closed requests, then Archive.
- **System Archive > Applications & Transfers:** search, review details, or Restore.

Archive metadata is stored in PostgreSQL by migration `0045_mayor_record_archive`. It is shared between Mayor accounts and devices. Restore preserves the original closed status; it does not reopen processing. Archive and Restore do not change applications, appointments, plot/niche assignments, burial verification, citizen request history, report totals, or notifications. Neither action sends SMS or email. Both actions appear in the Mayor's office audit log. Other offices cannot access this archive API, even with a custom application-management permission.

The existing Pending **Reject & Archive** action remains an explicit rejection followed by archiving. It now waits for each server rejection to succeed. Failed rejections remain Pending; successful rejections whose archive request fails remain in Cancelled / Rejected for retry. Rejection retains the system's existing rejection notifications. Archiving itself sends none.

Earlier browser-only archive entries are preserved as read-only reference under Previous archive entries saved on this device. They are not automatically imported, because their cached status may disagree with the saved application. Current application status comes from the server.

Before changes, source files and a verified PostgreSQL custom-format dump were saved under `data-backup/mayor-application-archive-20261109230849`. `manifest.json` identifies original source hashes; `database-verification.json` confirms that applying migration 0045 left all existing business rows unchanged and archived no existing records. Keep the dump private because it contains application data.

To roll back the feature, restore the source files listed in the manifest and remove only the newly added archive modules/tests/migration from this change. The additional database table can remain unused. Review any archive activity before reversing migration 0045, since reversing it discards archive metadata. A full database restore is only needed for disaster recovery; it would also replace unrelated later changes.
