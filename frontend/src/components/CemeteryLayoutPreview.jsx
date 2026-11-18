import { useId, useRef, useState } from 'react';
import maps from '../data/landingCemeteryMaps.json';
import './CemeteryLayoutPreview.css';

// Frame the mapped sections for small selector tiles, rather than the entire
// illustration sheet and surrounding undeveloped grounds.
const thumbnailViewBoxes = Object.fromEntries(Object.entries(maps).map(([cemetery, map]) => {
  const coordinates = map.sections.flatMap(section => (section.d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number));
  const xs = coordinates.filter((_, index) => index % 2 === 0);
  const ys = coordinates.filter((_, index) => index % 2 === 1);
  const padding = 28;
  const left = Math.min(...xs) - padding, top = Math.min(...ys) - padding;
  return [cemetery, [left, top, Math.max(...xs) - left + padding, Math.max(...ys) - top + padding]
    .map(value => value.toFixed(2)).join(' ')];
}));

// Shared illustration exported from the existing map's saved geometry.
// It deliberately carries no live availability or personal burial information.
export function CemeteryLayoutIllustration({ cemetery = 'old', compact = false }) {
  const id = useId();
  const map = maps[cemetery];
  const labelHeight = cemetery === 'new' ? 12 : 18;
  const labelFont = cemetery === 'new' ? 10 : 12;
  return <svg className={`cemetery-layout-preview${compact ? ' is-thumbnail' : ''}`}
    viewBox={compact ? thumbnailViewBoxes[cemetery] : '0 0 800 800'} preserveAspectRatio={compact ? 'xMidYMid slice' : 'xMidYMid meet'}
    role="img" aria-labelledby={`${id}-title ${id}-description`}>
    <title id={`${id}-title`}>{`${map.name} illustrated layout`}</title>
    <desc id={`${id}-description`}>North-up site plan showing mapped sections, niche rows, pathways, and the entrance. Section letters and C-prefixed cluster numbers match the saved layout. This illustration does not show current availability.</desc>
    <defs>
      <pattern id={`${id}-paper`} width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#b7bca6" opacity=".28" /></pattern>
      <pattern id={`${id}-grounds`} width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#d9e3c6" strokeWidth=".6" /></pattern>
      {map.sections.map((section, i) => <clipPath key={i} id={`${id}-section-${i}`}><path d={section.d} fillRule="evenodd" /></clipPath>)}
    </defs>
    <rect width="800" height="800" rx="20" fill="#faf9f3" />
    <rect width="800" height="800" rx="20" fill={`url(#${id}-paper)`} />
    <text className="layout-kicker" x="30" y="38">LUCENA CITY · CEMETERY GUIDE</text>
    <g className="layout-compass" transform="translate(745 49)" aria-hidden="true">
      <text className="layout-north" y="-20" textAnchor="middle">N</text>
      <path d="M0 -10L-9 21L0 16Z" fill="#344f3d" /><path d="M0 -10L9 21L0 16Z" fill="#b6c6ab" />
    </g>
    <path d={map.boundary} className="layout-boundary-shadow" transform="translate(0 5)" />
    <path d={map.boundary} className="layout-boundary" fillRule="evenodd" />
    <path d={map.boundary} fill={`url(#${id}-grounds)`} />
    <path d={map.paths} className="layout-pathway-edge" />
    <path d={map.paths} className="layout-pathway" />
    {map.sections.map((section, i) => <g key={i} className="layout-section-group">
      <title>{section.name}</title>
      <path d={section.d} className="layout-section" fillRule="evenodd" />
      <path d={section.cells} className="layout-cells" clipPath={`url(#${id}-section-${i})`} />
    </g>)}
    {map.sections.map((section, i) => <g key={i} transform={`translate(${section.label.join(' ')})`} className="layout-section-label">
      <rect x={-Math.max(9, section.shortName.length * labelFont * .32 + 4)} y={-labelHeight / 2} width={Math.max(18, section.shortName.length * labelFont * .64 + 8)} height={labelHeight} rx="5" />
      <text textAnchor="middle" dy=".35em" fontSize={labelFont}>{section.shortName}</text>
    </g>)}
    <g transform={`translate(${map.entrance.join(' ')})`} className="layout-entrance">
      <circle r="7" /><path d="M0 -10V-33" /><path d="M-4 -16L0 -10L4 -16" />
      <rect x="-34" y="-53" width="68" height="21" rx="5" />
      <text y="-39" textAnchor="middle">ENTRANCE</text>
    </g>
    <g transform="translate(32 752)" className="layout-scale" aria-hidden="true">
      <path d={`M0 -5V0H${map.scaleBar.width}V-5`} /><text x={map.scaleBar.width / 2} y="19" textAnchor="middle">{map.scaleBar.meters} m</text>
    </g>
    <text className="layout-footnote" x="768" y="771" textAnchor="end">NORTH-UP · SITE OVERVIEW</text>
  </svg>;
}

function LayoutLegend() {
  return <div className="layout-legend" aria-label="Map legend">
    <span><i className="legend-section" />Sections &amp; niches</span>
    <span><i className="legend-path" />Pathways</span>
    <span><i className="legend-entrance" />Entrance</span>
  </div>;
}

export default function CemeteryLayoutPreview({ cemetery = 'old' }) {
  const dialog = useRef(null);
  const [zoom, setZoom] = useState(1);
  const name = maps[cemetery].name;
  const open = () => { setZoom(1); dialog.current.showModal(); };
  return <div className="landing-layout">
    <div className="layout-sheet">
      <CemeteryLayoutIllustration cemetery={cemetery} />
      <button type="button" className="layout-expand" onClick={open} aria-label={`Enlarge ${name} layout`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6" /></svg>
        Enlarge layout
      </button>
    </div>
    <LayoutLegend />
    <dialog ref={dialog} className="layout-dialog" aria-label={`${name} layout`} onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div className="layout-dialog-content">
        <header><div><p>EXPLORE THE GROUNDS</p><h2>{name}</h2></div><button type="button" className="layout-close" autoFocus onClick={() => dialog.current.close()} aria-label="Close enlarged layout">×</button></header>
        <div className="layout-dialog-toolbar"><span>Scroll to explore when zoomed in.</span><div><button type="button" aria-label="Zoom out" disabled={zoom === 1} onClick={() => setZoom(value => Math.max(1, value - .5))}>−</button><output aria-live="polite">{Math.round(zoom * 100)}%</output><button type="button" aria-label="Zoom in" disabled={zoom === 3} onClick={() => setZoom(value => Math.min(3, value + .5))}>+</button><button type="button" onClick={() => setZoom(1)}>Reset</button></div></div>
        <div className="layout-dialog-viewport" tabIndex="0" role="region" aria-label="Scrollable cemetery illustration"><div style={{ width: `${zoom * 100}%` }}><CemeteryLayoutIllustration cemetery={cemetery} /></div></div>
        <footer><LayoutLegend /><p>Illustrated site plan · Open the map for current records.</p></footer>
      </div>
    </dialog>
  </div>;
}
