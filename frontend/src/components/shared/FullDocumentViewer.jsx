import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './FullDocumentViewer.css';

export default function FullDocumentViewer({ url, mimeType, title, fileName, onClose }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [zoom, setZoom] = useState(0);
  const isImage = mimeType.startsWith('image/');
  const isPdf = mimeType === 'application/pdf';

  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    // The underlying review already locks scrolling. Do not take ownership of
    // its lock, including when a route change unmounts both views together.
    const ownScrollLock = previousOverflow !== 'hidden';
    if (ownScrollLock) document.body.style.overflow = 'hidden';
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
      if (ownScrollLock) document.body.style.overflow = previousOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const downloadName = (fileName || 'document').split(/[\\/]/).pop();
  return createPortal(
    <dialog ref={dialog} className="full-document-dialog" aria-labelledby={titleId}
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
      <header className="full-document-header">
        <div><h2 id={titleId}>{title || 'Document'}</h2>{fileName && <p>{downloadName}</p>}</div>
        <button type="button" className="full-document-close" aria-label="Close full document" onClick={onClose}>×</button>
      </header>
      <div className="full-document-toolbar">
        <button type="button" onClick={onClose}>← Back to preview</button>
        {isImage && <div className="full-document-zoom" role="group" aria-label="Document zoom">
          <button type="button" aria-label="Zoom out full document" disabled={zoom <= 100} onClick={() => setZoom(current => Math.max(100, current - 25))}>−</button>
          <span aria-live="polite">{zoom ? `${zoom}%` : 'Fit'}</span>
          <button type="button" aria-label="Zoom in full document" disabled={zoom >= 300} onClick={() => setZoom(current => current ? Math.min(300, current + 25) : 100)}>+</button>
          <button type="button" disabled={!zoom} onClick={() => setZoom(0)}>Fit</button>
        </div>}
        <a href={url} download={downloadName}>Download</a>
      </div>
      <div className={`full-document-canvas${isPdf ? ' is-pdf' : ''}`}>
        {isImage && <img src={url} alt={title || 'Uploaded document'} className={!zoom ? 'is-fit' : ''}
          style={zoom ? { width: `${zoom}%`, maxWidth: 'none', maxHeight: 'none' } : undefined}/>}
        {isPdf && <iframe src={`${url}#navpanes=0&zoom=page-width`} title={`${title || 'Document'} full PDF preview`}/>}
        {!isImage && !isPdf && <div className="full-document-unavailable"><p>A preview is not available for this file type.</p><p>Use Download to save and view the document.</p></div>}
      </div>
    </dialog>,
    document.body,
  );
}
