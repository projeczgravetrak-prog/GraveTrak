import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react';
import PWAInstallPrompt from './components/shared/PWAInstallPrompt.jsx';
import OfflineBanner from './components/shared/OfflineBanner.jsx';
import { normalizeAppRole, roleInfo } from './data/data.js';
import { getProfile, logout as apiLogout } from './api.js';
import useAccountPreferences from './hooks/useAccountPreferences.js';
import { invalidSession } from './utils/shared/http.js';
import { clearAuthToken, getAuthToken, isAuthStorageEvent, saveAuthToken } from './utils/shared/authSession.js';

const AuthScreen = lazy(() => import('./components/AuthScreen.jsx'));
const PublicMapPage = lazy(() => import('./pages/PublicMapPage.jsx'));
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard.jsx'));

const screenForPath = (path) => ({ '/map': 'public', '/apply': 'public', '/login': 'auth', '/admin': 'app' }[path.split('?')[0]] || 'landing');
const officeRoles = new Set(['staff', 'planning', 'mayor']);

class PublicMapErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Public map crashed:', error);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="screen active" id="screen-public-map-error" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', background: 'var(--bg-surface)', color: 'var(--text-primary)', padding: 24 }}>
          <div style={{ width: 'min(440px, 100%)', padding: 20, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-card)', boxShadow: 'var(--shadow-md)' }}>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Map temporarily unavailable</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
              The map hit a rendering error, but the rest of GraveTrak is still running.
            </div>
            <button className="btn btn-primary" onClick={() => this.setState({ hasError: false })}>Reload Map</button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState(() => screenForPath(window.location.pathname));
  const [routePath, setRoutePath] = useState(window.location.pathname);
  const [routeSearch, setRouteSearch] = useState(window.location.search);
  const [selectedGrave, setSelectedGrave] = useState(null);
  const [user, setUser] = useState(null);
  const role = user?.role || '';
  const canOpenOffice = officeRoles.has(role);
  const appearance = useAccountPreferences(user, setUser);
  const { theme, toggleTheme } = appearance;
  const [isCheckingSession, setIsCheckingSession] = useState(() => Boolean(getAuthToken()));
  const sessionToken = useRef(null);
  const [sessionError, setSessionError] = useState('');
  const [sessionAttempt, setSessionAttempt] = useState(0);

  const navigate = (path, { replace = false } = {}) => {
    const target = screenForPath(path);
    if (window.location.pathname !== path) window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    setActiveScreen(target);
    setRoutePath(path.split('?')[0]);
    setRouteSearch(new URL(path, window.location.origin).search);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    const handlePopState = () => { setActiveScreen(screenForPath(window.location.pathname)); setRoutePath(window.location.pathname); setRouteSearch(window.location.search); };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    localStorage.removeItem('user');
    const syncSession = revalidate => {
      const token = getAuthToken();
      if (!revalidate && token === sessionToken.current) return;
      sessionToken.current = token;
      setUser(null);
      setSelectedGrave(null);
      setSessionError('');
      setIsCheckingSession(Boolean(token));
      setSessionAttempt(value => value + 1);
    };
    const onStorage = event => { if (isAuthStorageEvent(event)) syncSession(false); };
    const onPageShow = event => { if (event.persisted) syncSession(true); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  useEffect(() => {
    if (isCheckingSession) return;
    if (routePath === '/apply') {
      if (!user) navigate('/login?next=apply', { replace: true });
      else if (role !== 'user') navigate(canOpenOffice ? '/admin' : '/map', { replace: true });
      return;
    }
    if (activeScreen !== 'app') return;
    if (!user) {
      navigate('/login', { replace: true });
    } else if (!canOpenOffice) {
      navigate('/map', { replace: true });
    }
  }, [activeScreen, routePath, isCheckingSession, role, user, canOpenOffice]);

  useEffect(() => {
    const token = getAuthToken();
    sessionToken.current = token;
    if (!token) {
      setIsCheckingSession(false);
      return;
    }
    const controller = new AbortController();
    setSessionError('');
    getProfile({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || getAuthToken() !== token) return;
        const nextRole = normalizeAppRole(data.role || 'user');
        setUser({ ...data, role: nextRole });
        setIsCheckingSession(false);
      })
      .catch((error) => {
        if (controller.signal.aborted || getAuthToken() !== token) return;
        if (!invalidSession(error)) {
          setSessionError('We could not reach your account. Your sign-in has been kept. Please retry when the server is available.');
          return;
        }
        clearAuthToken();
        sessionToken.current = '';
        setUser(null);
        setIsCheckingSession(false);
      });
    return () => controller.abort();
  }, [sessionAttempt]);

  const setSession = (session, remember) => {
    const nextUser = session.user || {};
    const nextRole = normalizeAppRole(nextUser.role || 'user');
    saveAuthToken(session.token, remember);
    sessionToken.current = session.token;
    setUser({ ...nextUser, role: nextRole });
    setIsCheckingSession(false);
    setSessionError('');
    setSelectedGrave(null);
    const openApplication = nextRole === 'user' && new URLSearchParams(window.location.search).get('next') === 'apply';
    navigate(officeRoles.has(nextRole) ? '/admin' : (openApplication ? '/apply' : '/map'), { replace: true });
  };

  const clearSession = () => {
    clearAuthToken();
    sessionToken.current = '';
    setUser(null);
    setSelectedGrave(null);
    setIsCheckingSession(false);
    setSessionError('');
  };

  const logout = () => {
    const token = getAuthToken();
    clearSession();
    navigate('/login', { replace: true });
    if (token) void apiLogout(token).catch(() => {});
  };

  const showAuth = () => navigate('/login');
  const showLanding = () => navigate('/');

  const baseRoleInfo = roleInfo[role] || roleInfo.user || {};
  const currentRoleInfo = { ...baseRoleInfo };

  if (user) {
    const firstName = user.first_name || '';
    const lastName = user.last_name || '';
    if (firstName || lastName) {
      currentRoleInfo.name = `${firstName} ${lastName}`.trim();
      currentRoleInfo.av = `${firstName.charAt(0) || ''}${lastName.charAt(0) || ''}`.toUpperCase() || baseRoleInfo.av;
    } else if (user.name) {
      currentRoleInfo.name = user.name;
    } else if (user.email) {
      currentRoleInfo.name = user.email.split('@')[0];
    }
    currentRoleInfo.email = user.email;
    currentRoleInfo.contact_number = user.contact_number;
    currentRoleInfo.id = user.id;
  }

  if (isCheckingSession) {
    return (
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'var(--bg-surface)', zIndex: 999999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <style>{`@keyframes appSpin { 100% { transform: rotate(360deg); } }`}</style>
        <div style={{ width: 50, height: 50, border: '4px solid rgba(25, 135, 101, 0.15)', borderLeftColor: 'var(--accent)', borderRadius: '50%', animation: 'appSpin 1s linear infinite' }}></div>
        <div style={{ marginTop: 24, fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '1px' }}>Loading GraveTrak...</div>
        <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-muted)', maxWidth: 420, padding: 16, textAlign: 'center' }} role="status">{sessionError || 'Verifying your session'}</div>
        {sessionError && <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" onClick={() => setSessionAttempt(value => value + 1)}>Retry connection</button>
          <button className="btn btn-ghost" onClick={logout}>Sign out</button>
        </div>}
      </div>
    );
  }

  return (
    <>
      <style>{`
        /* Keep native dropdown menus readable and aligned with GraveTrak's palette. */
        [data-theme='dark'] option {
          background-color: var(--bg-elevated) !important;
          color: var(--text-primary) !important;
        }
        [data-theme='light'] option {
          background-color: #ffffff !important;
          color: #173F32 !important;
        }
        [data-theme='dark'] .field-input, [data-theme='dark'] .admin-select {
          color: var(--text-primary) !important;
          color-scheme: dark !important;
        }
        [data-theme='light'] .field-input, [data-theme='light'] .admin-select {
          color: #173F32 !important;
          color-scheme: light !important;
        }
      `}</style>

      <Suspense fallback={(
        <div className="app-route-loading" role="status" aria-live="polite">
          <span className="app-route-loading-spinner" />
          <span>Opening GraveTrak…</span>
        </div>
      )}>
        {activeScreen === 'landing' && <LandingPage onNavigate={navigate} signedIn={Boolean(user)} role={role} theme={theme} onToggleTheme={toggleTheme} themeBusy={appearance.busy} themeError={appearance.error} />}

        {activeScreen === 'auth' && (
          <AuthScreen
            active
            onBack={showLanding}
            onAuthenticated={setSession}
            onPasswordReset={clearSession}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        )}

        {activeScreen === 'public' && (routePath !== '/apply' || role === 'user') && (
          <PublicMapErrorBoundary resetKey={`${activeScreen}-${role}-${selectedGrave?.id || selectedGrave?.grave_id || ''}`}>
            <PublicMapPage
              key={user?.id ?? 'guest'}
              active
              openApplication={routePath === '/apply'}
              initialCemetery={new URLSearchParams(routeSearch).get('cemetery') === 'new' ? 'new' : 'old'}
              initialSearch={new URLSearchParams(routeSearch).get('search') || ''}
              role={role}
              userInfo={currentRoleInfo}
              account={user}
              onAccountUpdate={updated => setUser(current => current?.id === updated.id ? { ...current, ...updated } : current)}
              appearance={appearance}
              signedIn={Boolean(user)}
              onShowOfficeDashboard={() => navigate('/admin')}
              onShowAuth={showAuth}
              onLogout={logout}
              selectedGrave={selectedGrave}
              onSelectGrave={setSelectedGrave}
              onShowLanding={showLanding}
              theme={theme}
              onToggleTheme={toggleTheme}
            />
          </PublicMapErrorBoundary>
        )}

        {activeScreen === 'app' && user && canOpenOffice && (
          <AdminDashboard
            key={user.id}
            accountId={user.id}
            account={user}
            onAccountUpdate={updated => setUser(current => current?.id === updated.id ? { ...current, ...updated } : current)}
            appearance={appearance}
            active
            onShowLanding={showLanding}
            role={role}
            roleInfo={currentRoleInfo}
            onLogout={logout}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        )}
      </Suspense>

      <PWAInstallPrompt />
      <OfflineBanner />
    </>
  );
}
