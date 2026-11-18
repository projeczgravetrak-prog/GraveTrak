import { useMemo } from 'react';
import { sectionMeasurements, formatSectionMeasurement } from '../../../utils/cpdo/sectionMeasurements.js';
import './SectionMeasurements.css';

export default function SectionMeasurements({ geometry }) {
  const size = useMemo(() => sectionMeasurements(geometry), [geometry]);
  return <section className="section-measurements" aria-label="Section map measurements">
    <header><h3><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m4 16 12-12 4 4L8 20l-4-4ZM12 8l3 3m-6 0 2 2m-5 1 3 3"/></svg>Map measurements</h3><span>Estimated</span></header>
    {size ? <>
      <dl>{[['Overall length', size.length, 'm'], ['Overall width', size.width, 'm'], ['Section area', size.area, 'm\u00b2'], ['Outer perimeter', size.perimeter, 'm']].map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{formatSectionMeasurement(value, unit)}</dd></div>)}</dl>
      <p className="section-measurements-method">Length and width use the smallest rectangle surrounding the footprint. Area follows the actual section boundary.</p>
      <details><summary>Boundary side lengths <span>{size.edges.length} sides</span></summary><ol>{size.edges.map(edge => <li key={edge.side}><span>Side {edge.side}</span><strong>{formatSectionMeasurement(edge.length)}</strong></li>)}</ol><p>Sides follow the boundary's saved drawing order.</p></details>
      <p className="section-measurements-note">Calculated from saved coordinates. Confirm exact ground dimensions against a verified survey.</p>
    </> : <p className="section-measurements-note">A valid saved section boundary is needed to calculate its dimensions.</p>}
  </section>;
}
