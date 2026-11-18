import { useEffect, useState } from 'react';
import { fetchBurialDocumentBlob } from '../../api.js';
import FullDocumentViewer from './FullDocumentViewer.jsx';

export default function SecureDocumentPreview({ document, variant = 'default' }) {
  const [objectUrl, setObjectUrl] = useState('');
  const [mimeType, setMimeType] = useState(document.mime_type || '');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    setObjectUrl('');
    setError('');
    setZoom(0);
    setExpanded(false);
    fetchBurialDocumentBlob(document.id)
      .then(blob => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setMimeType(blob.type || document.mime_type || '');
        setObjectUrl(createdUrl);
      })
      .catch(err => {
        if (active) setError(err.message || 'Document preview is unavailable.');
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [document.id, document.mime_type, document.file_version, retry]);

  const isImage = mimeType.startsWith('image/');
  const fullViewer = expanded && objectUrl && <FullDocumentViewer url={objectUrl} mimeType={mimeType}
    title={document.document_type_display || 'Document'} fileName={document.file_name} onClose={() => setExpanded(false)}/>;

  if (variant === 'review') return <><div className="dcr-preview">
    <div className="dcr-preview-toolbar"><div className="dcr-preview-tools">{objectUrl && isImage ? <>
      <button type="button" aria-label="Zoom out document" disabled={!zoom || zoom <= 100} onClick={() => setZoom(current => Math.max(100, current - 25))}>−</button>
      <span aria-live="polite">{zoom ? `${zoom}%` : 'Fit'}</span>
      <button type="button" aria-label="Zoom in document" disabled={zoom >= 200} onClick={() => setZoom(current => current ? Math.min(200, current + 25) : 100)}>+</button>
      <button type="button" onClick={() => setZoom(0)} disabled={!zoom}>Fit</button>
    </> : <span>Document preview</span>}</div><button type="button" className="dcr-preview-open" disabled={!objectUrl} onClick={() => setExpanded(true)}>Open full document</button></div>
    <div className="dcr-preview-canvas">
      {!objectUrl && !error && <div className="dcr-preview-state" role="status">Loading document preview…</div>}
      {error && <div className="dcr-preview-state" role="alert"><p>{error}</p><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRetry(value => value + 1)}>Retry preview</button></div>}
      {objectUrl && isImage && <img src={objectUrl} alt={document.document_type_display || 'Uploaded document'} className={!zoom ? 'is-fit' : ''} style={zoom ? { width: `${zoom}%`, maxWidth: 'none' } : undefined}/>}
      {objectUrl && mimeType === 'application/pdf' && <iframe tabIndex={0} title={`${document.document_type_display || 'Document'} PDF preview`} src={`${objectUrl}#navpanes=0`}/>}
      {objectUrl && !isImage && mimeType !== 'application/pdf' && <div className="dcr-preview-state"><p>Open the full document to view this file type.</p></div>}
    </div>
  </div>{fullViewer}</>;

  return (
    <>
      <div style={{ textAlign: 'center', marginBottom: 12 }}>
        {!objectUrl && !error && (
          <div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 12 }}>Loading protected preview…</div>
        )}
        {error && (
          <div style={{ padding: 40, color: 'var(--red)', fontSize: 12 }}>{error}</div>
        )}
        {objectUrl && isImage && (
          <img
            src={objectUrl}
            alt={document.document_type_display}
            style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 'var(--radius)', border: '1px solid var(--border)', objectFit: 'contain' }}
          />
        )}
        {objectUrl && !isImage && (
          <div style={{ padding: 40, background: 'rgba(255,255,255,.05)', borderRadius: 'var(--radius)', color: 'var(--text-muted)', fontSize: 12 }}>
            Inline preview is not available for this file type. Use View Document.
          </div>
        )}
      </div>
      <button
        type="button"
        className="btn btn-sm btn-ghost"
        disabled={!objectUrl}
        onClick={() => setExpanded(true)}
        style={{ padding: '4px 8px', fontSize: 11 }}
      >
        View Document
      </button>
      {fullViewer}
    </>
  );
}
