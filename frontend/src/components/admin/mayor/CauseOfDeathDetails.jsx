import { useEffect, useId, useRef, useState } from 'react';
import { confirmCertificateCause, fetchBurialDocumentBlob, scanCertificateCause } from '../../../api.js';
import { formatReviewDate } from '../../../utils/cmo/documentReview.js';

export default function CauseOfDeathDetails({ document: certificate, readOnly, disabled, onDocumentUpdated, onDirtyChange, onSavingChange }) {
  const id = useId();
  const review = certificate?.cause_of_death;
  const [value, setValue] = useState(review?.cause_of_death || review?.extracted_cause || '');
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState('Reading certificate…');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [readFailed, setReadFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const scan = useRef(null), mounted = useRef(false), pendingSave = useRef(false), edited = useRef(false);
  const latest = useRef({ certificate, onDocumentUpdated, onDirtyChange, onSavingChange });
  latest.current = { certificate, onDocumentUpdated, onDirtyChange, onSavingChange };

  useEffect(() => {
    if (!edited.current) setValue(review?.cause_of_death || review?.extracted_cause || '');
  }, [review?.cause_of_death, review?.extracted_cause]);

  async function read() {
    const current = latest.current.certificate;
    if (!current?.file_version || scan.current || pendingSave.current || readOnly) return;
    const controller = new AbortController();
    scan.current = controller;
    setReading(true); setProgress('Reading certificate…'); setReadFailed(false); setError('');
    try {
      let text = '', failed = false;
      try {
        const blob = await fetchBurialDocumentBlob(current.id, controller.signal);
        const { readDeathCertificate } = await import('../../../utils/cmo/deathCertificateReader.js');
        text = await readDeathCertificate(blob, { signal: controller.signal,
          onProgress: message => { if (mounted.current && !controller.signal.aborted) setProgress(message); } });
      } catch (failure) {
        if (controller.signal.aborted) return;
        failed = true;
      }
      if (controller.signal.aborted) return;
      const result = await scanCertificateCause(current.id, current.file_version, text, failed, controller.signal);
      if (mounted.current && !controller.signal.aborted) latest.current.onDocumentUpdated?.(result.document);
    } catch (failure) {
      if (mounted.current && !controller.signal.aborted) {
        setReadFailed(true);
        setError(failure.message || 'Unable to save the scan result. You can enter the cause manually.');
      }
    } finally {
      if (scan.current === controller) {
        scan.current = null;
        if (mounted.current) setReading(false);
      }
    }
  }

  useEffect(() => {
    mounted.current = true;
    const current = latest.current.certificate;
    // Recheck an old failure once when this review opens. An unreadable result
    // must not permanently prevent an improved reader from seeing the file.
    // Scan-result updates do not retrigger this effect; manual retry remains available.
    if (!readOnly && current?.file_version && !current.cause_of_death?.verified
        && (!current.cause_of_death || ['not_scanned', 'unreadable'].includes(current.cause_of_death.scan_status))) void read();
    return () => {
      mounted.current = false;
      scan.current?.abort(); scan.current = null;
      latest.current.onDirtyChange?.(false);
      if (pendingSave.current) latest.current.onSavingChange?.(false);
    };
  }, [certificate?.id, certificate?.file_version, readOnly]);

  function change(next) {
    edited.current = true; setDirty(true); setValue(next); setError('');
    latest.current.onDirtyChange?.(true);
  }

  function discard() {
    edited.current = false; setDirty(false);
    setValue(review?.cause_of_death || review?.extracted_cause || '');
    latest.current.onDirtyChange?.(false); setError('');
  }

  async function save() {
    if (pendingSave.current || readOnly || disabled || !certificate?.file_version) return;
    pendingSave.current = true;
    scan.current?.abort(); scan.current = null; setReading(false);
    setSaving(true); setError(''); latest.current.onSavingChange?.(true);
    try {
      const result = await confirmCertificateCause(certificate.id, certificate.file_version, value.trim());
      if (mounted.current) {
        edited.current = false; setDirty(false); setValue(result.document.cause_of_death?.cause_of_death || '');
        latest.current.onDirtyChange?.(false);
        latest.current.onDocumentUpdated?.(result.document);
      }
    } catch (failure) {
      if (mounted.current) setError(failure.message || 'Unable to save the cause of death. Please try again.');
    } finally {
      pendingSave.current = false;
      if (mounted.current) { setSaving(false); latest.current.onSavingChange?.(false); }
    }
  }

  const verified = Boolean(review?.verified), demo = Boolean(review?.is_demo);
  const needsManual = readFailed || review?.scan_status === 'unreadable';
  const status = reading ? progress : dirty ? 'Unsaved changes' : demo && verified ? 'Synthetic demo' : verified ? 'Verified'
    : needsManual ? 'Not detected clearly — manual entry needed' : review?.scan_status === 'extracted' ? 'For confirmation' : 'Not recorded';
  return <div className="dcr-cause" aria-labelledby={`${id}-label`}>
    <div className="dcr-cause-heading"><label id={`${id}-label`} htmlFor={`${id}-value`}>Cause of death</label>
      <span className={`dcr-cause-status${verified && !demo && !dirty ? ' is-verified' : ''}`} role="status">{status}</span></div>
    <p id={`${id}-help`}>{demo ? 'Synthetic demo cause randomly assigned to a fictional record. This value was not read from the certificate.' : 'Underlying cause, as written on the death certificate. Confirm against the original document.'}</p>
    {readOnly ? <p className="dcr-cause-saved">{review?.cause_of_death || 'Not recorded'}</p> : <>
      <textarea id={`${id}-value`} aria-describedby={`${id}-help`} rows={2} maxLength={2000}
        value={value} onChange={event => change(event.target.value)} disabled={saving || disabled || !certificate}
        placeholder={certificate ? 'Read the certificate and enter the underlying cause here.' : 'Death certificate has not been uploaded.'}/>
      {needsManual && !reading && !verified && <p className="dcr-cause-help">{review?.scan_message || 'Check the certificate and enter the cause manually.'} If it is also unreadable to staff, request a clearer copy.</p>}
      {certificate && <div className="dcr-cause-actions">
        <button type="button" className="btn btn-primary" disabled={saving || disabled || !certificate.file_version || (!value.trim() && !verified) || (verified && !dirty)} onClick={save}>
          {saving ? 'Saving cause…' : verified && dirty && !value.trim() ? 'Clear recorded cause' : 'Save & confirm cause'}</button>
        {dirty && <button type="button" className="btn btn-ghost" disabled={saving || disabled} onClick={discard}>Discard cause changes</button>}
        {!verified && !reading && <button type="button" className="btn btn-ghost" disabled={saving || disabled || !certificate.file_version} onClick={read}>Read certificate again</button>}
      </div>}
    </>}
    {verified && <p className="dcr-cause-help">{demo ? 'Synthetic demo assignment · Not staff-verified medical information' : <>{review.source === 'manual' ? 'Entered manually' : 'Read from certificate'} · Confirmed by {review.verified_by || 'Mayor’s Office'}</>}{review.verified_at ? ` · ${formatReviewDate(review.verified_at, true)}` : ''}</p>}
    {error && <p className="dcr-error" role="alert">{error}</p>}
  </div>;
}
