import Modal from './shared/Modal.jsx';
import { publicRecordCemetery } from '../utils/user/publicRecordLocation.js';
import './NavigationArrivalPrompt.css';

export default function NavigationArrivalPrompt({ arrival, onConfirm, onContinue }) {
  const record = arrival.destination;
  const cemetery = publicRecordCemetery(record);
  const niche = record._isCol || Number(record.floor) > 0;
  const reference = record.grave_id || record.plot_id || record.id;
  const name = record.name && !['— Available —', 'Multi-level Plot'].includes(record.name) ? record.name : null;
  const facts = [
    ['Cemetery', cemetery === 'new' ? 'Lucena New Public Cemetery' : cemetery === 'old' ? 'Lucena Old Public Cemetery' : null],
    [niche ? 'Niche ID' : 'Plot ID', reference],
    ['Section', record.section_name || record.section],
    ['Level', Number(record.floor) > 0 ? record.floor : null],
    ['Column', record.col || record.column],
    ['Location', record.location],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');
  return <Modal className="navigation-arrival-overlay" title={arrival.source === 'gps' ? 'Malapit ka na sa destination' : 'Kumpirmahin ang destinasyon'} onClose={onContinue} showCloseButton={false}
    portalTarget={typeof document !== 'undefined' ? document.body : undefined}>
    <div className="arrival-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><path d="m8 10 3 3 5-5"/></svg></div>
    <h3>Nakita mo na ba ang tamang {niche ? 'niche' : 'plot'}?</h3>
    <p className="arrival-intro">{arrival.source === 'gps' ? 'Malapit ang GPS location mo sa napiling destination. ' : ''}Pakikumpirma ang pangalan, ID{niche ? ', at level' : ''} sa mismong lugar bago tapusin ang navigation.</p>
    <div className="arrival-record">{name && <strong>{name}</strong>}<dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl></div>
    <p className="arrival-note">GPS estimate lang ang lokasyon. Mananatiling active ang navigation hanggang kumpirmahin mong nakita mo na ang tamang {niche ? 'niche' : 'plot'}.</p>
    <div className="arrival-actions"><button type="button" className="btn btn-ghost" onClick={onContinue}>Hindi pa, ituloy</button><button type="button" className="btn btn-primary" onClick={onConfirm}>Oo, nakita ko na — Tapusin</button></div>
  </Modal>;
}
