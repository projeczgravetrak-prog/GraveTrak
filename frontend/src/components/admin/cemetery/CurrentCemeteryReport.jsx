import { useMemo, useState } from 'react';
import { staffReportCategories, staffReportValue } from '../../../utils/shared/reports/staffReportContent.js';

export default function CurrentCemeteryReport({ report }) {
  const [tab, setTab] = useState('burials');
  const [page, setPage] = useState(0);
  const data = report.staff_operations, summary = data.summary;
  const categories = useMemo(() => staffReportCategories(data), [data]);
  const category = categories.find(item => item.key === tab) || categories[0];
  const pages = Math.max(1, Math.ceil(category.rows.length / 10)), currentPage = Math.min(page, pages - 1);
  const cemeteries = ['old', 'new'].map(cemetery => {
    const sections = data.sections.filter(row => row.cemetery === cemetery);
    const sum = key => sections.reduce((total, row) => total + row[key], 0);
    return { cemetery, total: sum('total'), available: sum('available'), occupied: sum('occupied'), confirmed: sum('confirmed_occupied'), pending: sum('pending_verification'), reserved: sum('reserved') };
  });
  const cards = [
    ['Completed burials', summary.burials, 'Actual burial date · Selected period'],
    ['Available niches', summary.available_niches, 'Current niche inventory'],
    ['Occupied niche records', summary.occupied_niches, `${summary.confirmed_occupied_niches} confirmed occupied · Current inventory`],
    ['Awaiting burial', summary.awaiting_burial_niches, 'Assigned niches · Current inventory'],
    ['Pending verification', summary.pending_verification, 'Current follow-up · All location types'],
    ['Maintenance records', summary.maintenance_records, 'Current follow-up · Type shown in details'],
  ];
  return <section className="staff-reports sr-v2">
    <div className="sr-intro"><div><span>CEMETERY STAFF REPORT</span><h2>Burials, inventory &amp; follow-up</h2><p>{report.period === 'overall' ? 'Overall completed burials' : `${report.from} to ${report.to}`} · All cemeteries</p></div><small>Snapshot captured {new Date(data.generated_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} (Manila)</small></div>
    <p className="sr-note">Completed burials and age/sex analytics use the selected actual burial dates. Inventory, pending verification, maintenance, and record checks show the state captured when this report was generated.</p>
    <div className="sr-cards">{cards.map(([label, value, note]) => <article key={label}><h3>{label}</h3><strong>{value.toLocaleString()}</strong><small>{note}</small></article>)}</div>
    {summary.confirmed_without_burial_date > 0 && <p className="sr-data-note" role="status">{summary.confirmed_without_burial_date} current confirmed burial record{summary.confirmed_without_burial_date === 1 ? ' has' : 's have'} no actual burial date and cannot be assigned to a reporting period. See Record checks.</p>}
    <div className="sr-capacity">{cemeteries.map(item => <article key={item.cemetery}><h3>{item.cemetery === 'old' ? 'Old' : 'New'} Cemetery · Current niches</h3><p><strong>{item.available.toLocaleString()}</strong> available / {item.total.toLocaleString()} recorded slots</p><div className="sr-bar" role="img" aria-label={`${item.available} available of ${item.total} slots`}><span style={{ width: `${item.total ? item.available / item.total * 100 : 0}%` }}/></div><small>{item.occupied} occupied records: {item.confirmed} confirmed, {item.pending} awaiting verification. {item.reserved} niches assigned and awaiting burial.</small></article>)}</div>
    <div className="sr-tabs" role="group" aria-label="Staff report category">{categories.map(item => <button type="button" key={item.key} aria-pressed={category.key === item.key} onClick={() => { setTab(item.key); setPage(0); }}>{item.title}<span>{(item.key === 'age_sex' ? data.age_sex.known_age : item.rows.length).toLocaleString()}</span></button>)}</div>
    <h3>{category.title}</h3><p className="sr-note">{category.note}</p>
    {category.key === 'age_sex' && <div className="sr-demographics"><div className="sr-sex-totals">{data.age_sex.by_sex.map(sex => <div key={sex.key}><span>{sex.label}</span><strong>{sex.count.toLocaleString()}</strong></div>)}</div><p className="sr-note">Sex totals cover all {data.age_sex.total} completed burials. Age groups below include {data.age_sex.known_age} with a known age; {data.age_sex.missing_age} have no valid age. {data.age_sex.missing_sex} have no recorded sex.</p></div>}
    <div className="sr-table"><table><caption className="sr-sr-only">{category.title} · {report.from} to {report.to}</caption><thead><tr>{category.columns.map(col => <th key={col.key} scope="col">{col.title}</th>)}</tr></thead><tbody>{category.rows.slice(currentPage * 10, currentPage * 10 + 10).map((row, index) => <tr key={row.reference || row.age_group || `${row.cemetery}:${row.section}:${index}`}>
      {category.columns.map(col => <td key={col.key}>{staffReportValue(row, col)}</td>)}
    </tr>)}{!category.rows.length && <tr><td colSpan={category.columns.length}>No records in this report category.</td></tr>}</tbody></table></div>
    <div className="sr-pagination"><span>{category.rows.length.toLocaleString()} {category.key === 'age_sex' ? 'age groups' : 'records'} · 10 per page</span><div><button type="button" className="btn btn-ghost btn-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage + 1} / {pages}</span><button type="button" className="btn btn-ghost btn-sm" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
  </section>;
}
