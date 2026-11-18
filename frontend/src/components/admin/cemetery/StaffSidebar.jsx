import '../mayor/MayorSidebar.css';

const groups = [
  { label: 'Cemetery workspace', ids: ['admin-dash', 'cemetery-map', 'columbarium', 'columbarium-records'] },
  { label: 'Operations', ids: ['burial-records', 'maintenance', 'reports', 'archive'] },
  { label: 'Account', ids: ['settings'] },
];
const descriptions = {
  'admin-dash': 'Daily activity and overview',
  'cemetery-map': 'Locate niches and burial sites',
  columbarium: 'Browse sections, floors, and niches',
  'columbarium-records': 'Search niche occupants and records',
  'burial-records': 'Confirm burials and verify existing occupancy',
  maintenance: 'Track repairs and CPDO updates',
  reports: 'Prepare and submit reports',
  archive: 'Review archived records',
  settings: 'Profile and preferences',
};
const shortLabels = { 'admin-dash': 'Overview', 'cemetery-map': 'Map', columbarium: 'Niches', 'columbarium-records': 'Niche Records', maintenance: 'Repairs' };

function StaffIcon({ item, getIcon }) {
  const props = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (item.id === 'maintenance') return <svg {...props}><path d="m14 6 4 4m-8 4-6 6-2-2 6-6M14 3a6 6 0 0 0-7 8l6 6a6 6 0 0 0 8-7l-4 4-7-7Z" /></svg>;
  if (item.id === 'columbarium-records') return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5" /></svg>;
  return getIcon(item.id, item.panel) || item.ico;
}

export default function StaffSidebar({ panels, collapsed, selectedPanel, onSelect, info, onLogout, getIcon, unreadMaintenance = 0 }) {
  const items = panels;
  const known = groups.flatMap(group => group.ids);
  const sections = [...groups, { label: 'Other services', ids: items.filter(item => !known.includes(item.id)).map(item => item.id) }];
  return <aside className={`sidebar mayor-sidebar staff-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Cemetery Staff sidebar">
    <nav className="sidebar-scroll mayor-sidebar-menu" aria-label="Cemetery Staff navigation">
      {sections.map(group => {
        const links = group.ids.map(id => items.find(item => item.id === id)).filter(Boolean);
        if (!links.length) return null;
        return <div className="mayor-sidebar-group" key={group.label}>
          <div className="mayor-sidebar-group-label">{group.label}</div>
          {links.map(item => {
            const active = selectedPanel === item.panel;
            const count = item.id === 'maintenance' ? unreadMaintenance : item.badge;
            return <button type="button" className={`mayor-sidebar-link${active ? ' active' : ''}`} key={item.id} aria-current={active ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => onSelect(item.panel)}>
              <span className="mayor-sidebar-icon" aria-hidden="true"><StaffIcon item={item} getIcon={getIcon} /></span>
              <span className="mayor-sidebar-copy"><span className="mayor-sidebar-label">{item.label}</span><span className="mayor-sidebar-mobile-label">{shortLabels[item.id] || item.label}</span><span className="mayor-sidebar-description">{descriptions[item.id]}</span></span>
              {count > 0 && <span className="mayor-sidebar-badge" aria-label={`${count} new updates`}>{count > 99 ? '99+' : count}</span>}
            </button>;
          })}
        </div>;
      })}
    </nav>
    <div className="mayor-sidebar-footer">
      <span className="mayor-sidebar-avatar" aria-hidden="true">{info.av}</span>
      <div className="mayor-sidebar-account"><strong title={info.name}>{info.name}</strong><span>Cemetery Staff</span></div>
      <button type="button" className="mayor-sidebar-signout" onClick={onLogout} title="Sign out" aria-label="Sign out"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M9 12h12m-5-5 5 5-5 5" /></svg></button>
    </div>
  </aside>;
}
