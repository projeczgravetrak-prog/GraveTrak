import { useId, useRef, useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import SecureDocumentPreview from '../../shared/SecureDocumentPreview.jsx';
import CauseOfDeathDetails from './CauseOfDeathDetails.jsx';
import { DOCUMENT_REVIEW_STATUSES, documentReviewItems, documentReviewSummary, formatReviewDate, reviewAge } from '../../../utils/cmo/documentReview.js';
import './DocumentCompletenessReview.css';

const sex = value => ({ M: 'Male', F: 'Female', O: 'Other' }[value] || 'Not recorded');
const text = value => value === 0 ? '0' : value || 'Not provided';

function ReviewIcon({ name = 'file' }) {
  const paths = {
    file: 'M14 3H5v18h14V8Zm0 0v5h5M8 12h8M8 16h6',
    check: 'm5 12 4 4L19 6', clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    alert: 'M12 8v5m0 3h.01M12 3 2 21h20Z', person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
    arrow: 'M5 12h14m-6-6 6 6-6 6', chevron: 'm9 5 7 7-7 7', minus: 'M6 12h12',
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.file}/></svg>;
}

function Facts({ items }) {
  return <dl className="dcr-facts">{items.map(([label, value, wide]) => <div key={label} className={wide ? 'dcr-fact-wide' : ''}><dt>{label}</dt><dd>{text(value)}</dd></div>)}</dl>;
}

function ApplicantDetails({ application: app, causeProps }) {
  return <details className="dcr-applicant-details"><summary>Applicant &amp; burial information<span>View full details<ReviewIcon name="chevron"/></span></summary>
    <div className="dcr-details-content"><section><h3>Client / applicant</h3><Facts items={[
      ['Name', app.applicant_name], ['Age / sex', `${app.client_age ?? 'Not recorded'} / ${sex(app.client_gender)}`],
      ['Civil status', app.client_civil_status], ['Education', app.client_educational_attainment],
      ['Occupation', app.client_occupation], ['Income', app.client_income], ['Client address', app.client_address, true],
      ['Contact number', app.applicant_contact_phone], ['Email', app.applicant_contact_email], ['Applicant address', app.applicant_address, true],
    ]}/></section><section><h3>Deceased / burial</h3><Facts items={[
      ['Name', app.deceased_name], ['Age at death / sex', `${reviewAge(app)} / ${sex(app.deceased_gender)}`],
      ['Date of birth', formatReviewDate(app.deceased_date_of_birth)], ['Date of death', formatReviewDate(app.deceased_date_of_death)],
      ['Place of birth', app.place_of_birth], ['Funeral home', app.funeral_home], ['Relationship', app.applicant_relationship],
    ]}/>{causeProps.enabled && <CauseOfDeathDetails key={causeProps.certificateKey} document={app.documents?.find(document => document.document_type === 'death_certificate')} {...causeProps}/>}</section>
      {app.family_members?.length > 0 && <section className="dcr-family"><h3>Family composition <span>{app.family_members.length}</span></h3><div className="dcr-family-list">{app.family_members.map((member, index) => <article key={member.id ?? index}><strong>{member.name}</strong><p>{member.age ?? 'Age not recorded'} / {sex(member.sex)} · {member.relationship || 'Relationship not recorded'}</p><p>{[member.civil_status, member.educational_attainment, member.occupation, member.income].filter(Boolean).join(' · ') || 'Additional details not provided'}</p></article>)}</div></section>}
    </div>
  </details>;
}

export default function DocumentCompletenessReview({ application, onClose, onReview, onFinalize, onDocumentUpdated, showCauseOfDeath = true }) {
  const id = useId();
  const readOnly = ['cancelled', 'rejected'].includes(application.status);
  const items = documentReviewItems(application), summary = documentReviewSummary(application, items);
  const [selection, setSelection] = useState(() => (items.find(item => item.document && item.status !== 'complete') || items[0])?.key);
  const [correction, setCorrection] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [causeDirty, setCauseDirty] = useState(false);
  const pending = useRef(false);
  const selected = items.find(item => item.key === selection) || items[0];
  const doc = selected?.document;
  const note = doc ? drafts[doc.id] ?? doc.verification_note ?? '' : '';
  const editingCorrection = doc && (correction === doc.id || selected.status === 'needs_correction');
  const hasUnsavedNotes = application.documents?.some(item => drafts[item.id] !== undefined && drafts[item.id] !== (item.verification_note || ''));
  const hasUnsavedCorrection = correction !== null || hasUnsavedNotes || causeDirty;
  const changeSelection = item => { if (!pending.current) { setSelection(item.key); setError(''); } };

  async function review(status) {
    if (readOnly || !doc || pending.current) return;
    if (status === 'needs_correction' && !note.trim()) { setError('Enter what the applicant needs to correct before saving.'); return; }
    pending.current = true; setBusy(status); setError('');
    try {
      await onReview(doc, status, status === 'needs_correction' ? note.trim() : '');
      setCorrection(null);
      setDrafts(current => { const next = { ...current }; delete next[doc.id]; return next; });
      if (status === 'complete') {
        const nextItem = items[index + 1];
        if (nextItem) setSelection(nextItem.key);
      }
    } catch (failure) { setError(failure.message || 'Unable to save the review. Please try again.'); }
    finally { pending.current = false; setBusy(''); }
  }

  async function finalize() {
    if (readOnly || pending.current || !summary.canFinalize || hasUnsavedCorrection) return;
    pending.current = true; setBusy('finalize'); setError('');
    try { await onFinalize(); }
    catch (failure) { setError(failure.message || 'Unable to finish the document review.'); }
    finally { pending.current = false; setBusy(''); }
  }

  const index = items.findIndex(item => item.key === selected?.key);
  return <Modal className="document-review-overlay" title={<span className="dcr-heading"><span className="dcr-heading-icon"><ReviewIcon/></span><span><small>APPLICATION REQUIREMENTS</small><span>{readOnly ? 'Application Details' : 'Document Completeness Review'}</span></span></span>}
    onClose={onClose} busy={Boolean(busy)} showCloseButton={false}>
    <div className="dcr-case-summary"><div><span className="dcr-case-label">APPLICATION</span><strong>{application.application_id || `#${application.id}`}</strong><span className="dcr-case-date">Submitted {formatReviewDate(application.submitted_at || application.created_at)}</span></div><div><span className="dcr-case-label">APPLICANT</span><strong>{text(application.applicant_name)}</strong><span className="dcr-case-date">{application.applicant_contact_phone || 'Contact not recorded'}</span></div><div><span className="dcr-case-label">DECEASED</span><strong>{text(application.deceased_name)}</strong><span className="dcr-case-date">{reviewAge(application)}{typeof reviewAge(application) === 'number' ? ' years' : ''} · {sex(application.deceased_gender)}</span></div></div>
    <ApplicantDetails application={application} causeProps={{
      enabled: showCauseOfDeath,
      certificateKey: application.documents?.find(document => document.document_type === 'death_certificate')?.file_version || 'no-certificate',
      readOnly, disabled: Boolean(busy) && busy !== 'cause', onDocumentUpdated,
      onDirtyChange: setCauseDirty, onSavingChange: saving => setBusy(saving ? 'cause' : ''),
    }}/>
    {readOnly && <div className="dcr-closed-notice"><ReviewIcon name="alert"/><div><strong>{application.status_display || (application.status === 'cancelled' ? 'Cancelled application' : 'Rejected application')}</strong><p>{application.rejection_reason || application.cancellation_reason || 'This application is closed. The details and uploaded documents are available for reference.'}</p></div></div>}
    <div className="dcr-workspace">
      <aside className="dcr-checklist"><div className="dcr-checklist-head"><div><h3>Document checklist</h3><span>{items.filter(item => item.document).length} uploaded</span></div><p><strong>{summary.complete}</strong> of {summary.total} requirements complete</p><div className="dcr-progress" role="progressbar" aria-label="Document completeness" aria-valuenow={summary.complete} aria-valuemin={0} aria-valuemax={summary.total}><span style={{ width: `${summary.total ? summary.complete / summary.total * 100 : 0}%` }}/></div></div>
        <nav className="dcr-document-list" aria-label="Select a document to review">{items.map((item, position) => <button type="button" key={item.key} aria-pressed={selected?.key === item.key} disabled={Boolean(busy)} onClick={() => changeSelection(item)}>
          <span className={`dcr-item-icon dcr-${item.status}`}><ReviewIcon name={item.status === 'complete' ? 'check' : item.status === 'needs_correction' ? 'alert' : item.status === 'missing' ? 'minus' : 'file'}/></span>
          <span className="dcr-item-text"><strong>{item.title}</strong><span>{DOCUMENT_REVIEW_STATUSES[item.status]}{drafts[item.document?.id] !== undefined && drafts[item.document?.id] !== (item.document?.verification_note || '') ? ' · Unsaved note' : ''}</span></span><span className="dcr-item-number">{String(position + 1).padStart(2, '0')}</span>
        </button>)}</nav>
        <div className="dcr-checklist-foot"><ReviewIcon name="clock"/><p>{readOnly ? 'Uploaded documents and their recorded review results.' : 'Review each uploaded file before finalizing the application requirements.'}</p></div>
      </aside>
      <section className="dcr-document-panel" aria-labelledby={`${id}-document-title`}>
        <header className="dcr-document-header"><div><span className="dcr-overline">DOCUMENT {index + 1} OF {items.length}</span><h3 id={`${id}-document-title`}>{selected?.title}</h3></div><span className={`dcr-status dcr-${selected?.status}`}><i/>{DOCUMENT_REVIEW_STATUSES[selected?.status]}</span></header>
        {doc ? <>
          <div className="dcr-file-meta"><span title={doc.file_name}>{doc.file_name || 'Uploaded document'}</span><span>{doc.file_size ? `${(doc.file_size / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB` : ''}</span></div>
          <SecureDocumentPreview key={doc.id} document={doc} variant="review"/>
          <div className="dcr-review-card"><div className="dcr-review-card-title"><div><h4>{readOnly ? 'Recorded document review' : 'Review this document'}</h4><p>{readOnly ? 'Saved results are shown for reference.' : 'Check that the information is correct and clearly readable.'}</p></div><div className="dcr-document-paging"><button type="button" aria-label="Previous document" disabled={Boolean(busy) || index <= 0} onClick={() => changeSelection(items[index - 1])}>‹</button><button type="button" aria-label="Next document" disabled={Boolean(busy) || index >= items.length - 1} onClick={() => changeSelection(items[index + 1])}>›</button></div></div>
            {!readOnly && <div className="dcr-review-actions"><button type="button" className={`btn dcr-complete-action${selected.status === 'complete' ? ' is-complete' : ''}`} disabled={Boolean(busy)} onClick={() => review('complete')}><ReviewIcon name="check"/>{busy === 'complete' ? 'Saving…' : selected.status === 'complete' ? 'Marked complete' : 'Mark complete'}</button><button type="button" className="btn dcr-correction-action" aria-expanded={Boolean(editingCorrection)} disabled={Boolean(busy)} onClick={() => setCorrection(doc.id)}><ReviewIcon name="alert"/>Needs correction</button></div>}
            {!readOnly && editingCorrection && <div className="dcr-correction-form"><label htmlFor={`${id}-correction`}>Correction note <span>Required</span></label><textarea id={`${id}-correction`} rows={3} maxLength={3000} value={note} disabled={Boolean(busy)} onChange={event => setDrafts(current => ({ ...current, [doc.id]: event.target.value }))} placeholder="Describe exactly what needs to be replaced or corrected, for example: upload a clearer photo showing the full document."/><div><span>The applicant receives these instructions when you finalize.</span><button type="button" className="btn dcr-save-correction" disabled={Boolean(busy) || !note.trim()} onClick={() => review('needs_correction')}>{busy === 'needs_correction' ? 'Saving…' : 'Save correction'}</button>{(correction === doc.id || drafts[doc.id] !== undefined) && <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => { setCorrection(null); setDrafts(current => { const next = { ...current }; delete next[doc.id]; return next; }); }}>Cancel</button>}</div></div>}
            {readOnly && doc.verification_note && <p className="dcr-saved-note"><strong>Saved review note:</strong> {doc.verification_note}</p>}
            <p className="dcr-review-timestamps">Uploaded {formatReviewDate(doc.uploaded_at, true)}{doc.verified_by ? ` · Reviewed by ${doc.verified_by}` : ''}{doc.verified_at ? ` · ${formatReviewDate(doc.verified_at, true)}` : ''}</p>
          </div>
        </> : <div className="dcr-missing-document"><span><ReviewIcon name="file"/></span><h4>This requirement has not been uploaded</h4><p>{readOnly ? 'This requirement was not uploaded for this application.' : `${selected?.title} is required. Check the other documents and resolve this missing requirement before continuing.`}</p><button type="button" className="btn btn-ghost" disabled={Boolean(busy) || !items.some(item => item.document)} onClick={() => changeSelection(items.find(item => item.document))}>Review an uploaded document</button></div>}
        {error && <p className="dcr-error" role="alert">{error}</p>}
      </section>
    </div>
    {readOnly ? <footer className="dcr-footer"><div className="dcr-final-status"><div><strong>Closed application</strong><p>Details and documents are shown for reference.</p></div></div><button type="button" className="btn btn-ghost" onClick={onClose}>Close</button></footer> : <footer className="dcr-footer"><div className="dcr-final-status"><span className={`dcr-final-icon${summary.ready ? ' is-ready' : ''}`}><ReviewIcon name={summary.ready ? 'check' : 'clock'}/></span><div><strong>{summary.label}</strong><p aria-live="polite">{hasUnsavedCorrection ? 'Save or discard your changes before finalizing.' : summary.ready ? 'Requirements are complete. Interview scheduling is next.' : `${summary.pending} to review · ${summary.corrections} need correction · ${summary.missing} not uploaded`}</p></div></div><div className="dcr-final-actions"><button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={onClose}>Close</button><button type="button" className="btn btn-primary" disabled={Boolean(busy) || !summary.canFinalize || hasUnsavedCorrection} onClick={finalize}>{busy === 'finalize' ? 'Finalizing…' : summary.ready ? 'Done — Continue to Scheduling' : 'Finalize Review & Notify Corrections'}<ReviewIcon name="arrow"/></button></div></footer>}
  </Modal>;
}
