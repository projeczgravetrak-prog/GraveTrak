import './MayorSidebar.css';

const groups = [
  { label: 'Office overview', ids: ['mayor-dash', 'approvals', 'notification-logs', 'reports'] },
  { label: 'Cemetery records', ids: ['burial-records', 'columbarium', 'columbarium-records', 'archive'] },
  { label: 'Administration', ids: ['users', 'settings'] },
];
const descriptions = {
  'burial-records': 'View burial dates and staff verification',
  'mayor-dash': 'Insights and cemetery activity',
  approvals: 'Review burial applications',
  'notification-logs': 'Track email and SMS updates',
  reports: 'Review submitted reports',
  columbarium: 'Browse floors and niches',
  'columbarium-records': 'Search niche occupants and records',
  archive: 'View archived records',
  users: 'Manage accounts and access',
  settings: 'Profile and preferences',
};
const mobileLabels = { 'mayor-dash': 'Dashboard', 'notification-logs': 'Email & SMS', columbarium: 'Niches', 'columbarium-records': 'Niche Records' };

export default function MayorSidebar({ panels, collapsed, selectedPanel, onSelect, info, onLogout, getIcon, pendingApplications, pendingReports }) {
  const knownIds = groups.flatMap(group => group.ids);
  const menuGroups = [...groups, { label: 'Other services', ids: panels.filter(item => !knownIds.includes(item.id)).map(item => item.id) }];
  return <aside className={`sidebar mayor-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Mayor’s Office sidebar">
    <nav className="sidebar-scroll mayor-sidebar-menu" aria-label="Mayor’s Office navigation">
      {menuGroups.map(group => {
        const items = group.ids.map(id => panels.find(item => item.id === id)).filter(Boolean);
        if (!items.length) return null;
        return <div className="mayor-sidebar-group" key={group.label}>
          <div className="mayor-sidebar-group-label">{group.label}</div>
          {items.map(item => {
            const active = selectedPanel === item.panel;
            const badge = item.id === 'approvals' ? pendingApplications : item.id === 'reports' ? pendingReports : item.badge;
            return <button type="button" key={item.id} className={`mayor-sidebar-link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => onSelect(item.panel)}>
              <span className="mayor-sidebar-icon" aria-hidden="true">{getIcon(item.id, item.panel) || item.ico}</span>
              <span className="mayor-sidebar-copy"><span className="mayor-sidebar-label">{item.label}</span><span className="mayor-sidebar-mobile-label">{mobileLabels[item.id] || item.label}</span><span className="mayor-sidebar-description">{descriptions[item.id]}</span></span>
              {badge > 0 && <span className="mayor-sidebar-badge" aria-label={`${badge} pending`}>{badge > 99 ? '99+' : badge}</span>}
            </button>;
          })}
        </div>;
      })}
    </nav>
    <div className="mayor-sidebar-footer">
      <span className="mayor-sidebar-avatar" aria-hidden="true">{info.av}</span>
      <div className="mayor-sidebar-account"><strong title={info.name}>{info.name}</strong><span>{info.role}</span></div>
      <button type="button" className="mayor-sidebar-signout" onClick={onLogout} title="Sign out" aria-label="Sign out"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M9 12h12m-5-5 5 5-5 5" /></svg></button>
    </div>
  </aside>;
}
