import graveTrakLogo from '../assets/gravetrak-logo.svg';
import { useEffect, useRef, useState } from 'react';
import { login as apiLogin, register as apiRegister } from '../api.js';
import { toTitleCase, titleCaseOnBlur } from '../utils/shared/titleCase.js';
import PasswordResetForm from './PasswordResetForm.jsx';

export default function AuthScreen({ active, onBack, onAuthenticated, onPasswordReset, theme, onToggleTheme }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleInitial, setMiddleInitial] = useState('');
  const [suffix, setSuffix] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [localError, setLocalError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [resetFeedback, setResetFeedback] = useState('');
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const screen = document.getElementById('screen-auth');
    const viewport = window.visualViewport;
    if (!screen || !viewport) return undefined;
    const scrollFocusedField = () => {
      const focused = screen.contains(document.activeElement) ? document.activeElement : null;
      if (!focused || !window.matchMedia('(max-width: 820px)').matches) return;
      focused.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    };
    const syncVisualViewport = () => {
      screen.style.setProperty('--auth-visual-height', `${viewport.height}px`);
      screen.style.setProperty('--auth-visual-top', `${viewport.offsetTop}px`);
      window.setTimeout(scrollFocusedField, 80);
      window.setTimeout(scrollFocusedField, 320);
    };
    viewport.addEventListener('resize', syncVisualViewport);
    viewport.addEventListener('scroll', syncVisualViewport);
    syncVisualViewport();
    return () => {
      viewport.removeEventListener('resize', syncVisualViewport);
      viewport.removeEventListener('scroll', syncVisualViewport);
      screen.style.removeProperty('--auth-visual-height');
      screen.style.removeProperty('--auth-visual-top');
    };
  }, []);

  const keepFocusedFieldVisible = event => {
    if (!window.matchMedia('(max-width: 820px)').matches) return;
    const field = event.target;
    if (!field.matches('input, button')) return;
    window.setTimeout(() => field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }), 120);
    window.setTimeout(() => field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }), 420);
  };

  const toggleRegister = () => {
    setIsRegister((current) => !current);
    setLocalError('');
    setResetFeedback('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLocalError('');
    setResetFeedback('');
    setIsAuthenticating(true);
    try {
      const data = await apiLogin(email, password);
      if (!data || !data.token) {
        throw new Error('Login failed. Please check your credentials.');
      }
      if (mounted.current) onAuthenticated(data, keepSignedIn);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleRegister = async () => {
    setLocalError('');
    setIsAuthenticating(true);
    try {
      const finalFirstName = toTitleCase(`${firstName.trim()} ${middleInitial.trim()}`.trim());
      const finalLastName = toTitleCase(`${lastName.trim()} ${suffix.trim()}`.trim());

      const data = await apiRegister({ email: signupEmail, password: signupPassword, first_name: finalFirstName, last_name: finalLastName, contact_number: contactNumber });
      if (!data || !data.token) {
        throw new Error('Registration failed. Please check your details.');
      }
      if (mounted.current) onAuthenticated(data, false);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const passwordChecks = [
    { label: 'At least 8 characters', valid: signupPassword.length >= 8 },
    { label: 'Uppercase and lowercase letters', valid: /[a-z]/.test(signupPassword) && /[A-Z]/.test(signupPassword) },
    { label: 'At least one number', valid: /\d/.test(signupPassword) },
    { label: 'At least one symbol', valid: /[^A-Za-z0-9]/.test(signupPassword) },
  ];
  const passwordStrength = passwordChecks.filter(check => check.valid).length;
  const passwordStrengthLabel = !signupPassword ? 'Enter a password' : ['Weak', 'Weak', 'Fair', 'Good', 'Strong'][passwordStrength];

  return (
    <div className={`screen ${active ? 'active' : ''}`} id="screen-auth" onFocusCapture={keepFocusedFieldVisible}>
      <style>{`
        .auth-splash-overlay {
          position: absolute;
          top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(18, 51, 93, 0.92);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          z-index: 99999;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          opacity: 0;
          visibility: hidden;
          transition: opacity 0.4s ease, visibility 0.4s ease;
        }
        .auth-splash-overlay.visible {
          opacity: 1;
          visibility: visible;
        }
        @keyframes authSpin { 100% { transform: rotate(360deg); } }
        .auth-spinner-anim { animation: authSpin 1s linear infinite; }
      `}</style>
      <div className={`auth-splash-overlay ${isAuthenticating ? 'visible' : ''}`}>
        <div className="auth-spinner-anim" style={{ width: 50, height: 50, border: '4px solid rgba(22, 135, 201, 0.15)', borderLeftColor: 'var(--accent)', borderRadius: '50%' }}></div>
        <div style={{ marginTop: 24, fontSize: 18, fontWeight: 700, color: '#ffffff', letterSpacing: '1px' }}>Authenticating...</div>
        <div style={{ marginTop: 8, fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>Securing your connection to GraveTrak</div>
      </div>
      <div className="auth-bg" />
      <div className="auth-grid" />
      <div className="auth-card-wrap">
        <div className="auth-card" id="auth-card">
          <div className="auth-brand">
            <button type="button" className="auth-brand-icon" onClick={onBack} aria-label="GraveTrak homepage" title="Visit homepage" style={{ border: 0, padding: 0, cursor: 'pointer' }}>
              <img src={graveTrakLogo} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
            </button>
            <div style={{ textAlign: 'center' }}>
              <button type="button" className="brand-name" onClick={onBack} aria-label="GraveTrak homepage" title="Visit homepage" style={{ background: 'transparent', border: 0, padding: 0, fontFamily: 'inherit', textAlign: 'center', cursor: 'pointer' }}>GraveTrak</button>
              <div className="brand-sub">Gov. Cemetery GIS · v2.0</div>
            </div>
            <button 
              className="btn btn-ghost btn-sm theme-toggle" 
              onClick={onToggleTheme}
              type="button" 
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>

          {localError && <div className="auth-error" role="alert">{localError}</div>}

          {resetFeedback && <p className="auth-feedback" role="status">{resetFeedback}</p>}

          {showReset ? (
            <PasswordResetForm initialEmail={email} onBack={() => setShowReset(false)}
              onComplete={(recoveredEmail, message) => {
                onPasswordReset();
                setEmail(recoveredEmail);
                setResetFeedback(message);
                setShowReset(false);
              }} />
          ) : !isRegister ? (
            <form onSubmit={handleSubmit}>
              <button className="btn btn-ghost btn-sm auth-back-btn" onClick={onBack} type="button" aria-label="Back to home">
                ←
              </button>
              <div className="auth-heading">Sign in to your account</div>
              <div className="auth-sub">Access the cemetery management system</div>
              <div className="field">
                <label className="field-label" htmlFor="login-username">Username / Email</label>
                <input
                  id="login-username"
                  className="field-input"
                  type="text"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter your username or email"
                  autoComplete="username"
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="login-password">Password</label>
                <div className="auth-password-input-wrap">
                <input
                  id="login-password"
                  className="field-input"
                  type={showLoginPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  required
                />
                <button className="auth-password-toggle" type="button" onClick={() => setShowLoginPassword(visible => !visible)} aria-label={showLoginPassword ? 'Hide password' : 'Show password'} aria-pressed={showLoginPassword}>
                  {showLoginPassword ? (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.3 9.5 6-.4.7-1.3 1.9-2.7 3" /><path d="M6.2 6.2C3.9 7.5 2.7 9.4 2.5 11c.7 1.4 4.1 7 9.5 7 1 0 1.9-.2 2.7-.5" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></svg>
                  )}
                </button>
                </div>
              </div>
              <div className="field-row">
                <label className="field-check">
                  <input type="checkbox" checked={keepSignedIn} onChange={event => setKeepSignedIn(event.target.checked)} /> Keep me signed in
                </label>
                <button className="link auth-text-button" type="button" onClick={() => {
                  setPassword('');
                  setShowLoginPassword(false);
                  setLocalError('');
                  setResetFeedback('');
                  setShowReset(true);
                }}>Forgot password?</button>
              </div>
              <button className="btn-auth" type="submit" disabled={isAuthenticating}>
                Sign In
              </button>
              <div className="auth-switch">
                New user? <span className="link" onClick={toggleRegister}>Create account</span>
              </div>
            </form>
          ) : (
            <div>
              <button className="btn btn-ghost btn-sm auth-back-btn" onClick={onBack} type="button" aria-label="Back to home">
                ←
              </button>
              <div className="auth-heading">Create Account</div>
              <div className="auth-sub">Register for public access</div>
              <form className="auth-register-form" onSubmit={event => { event.preventDefault(); handleRegister(); }}>
              <div className="grid-2">
                <div className="field">
                  <label className="field-label">First Name</label>
                  <input
                    className="field-input"
                    value={firstName}
                    autoCapitalize="words" onBlur={titleCaseOnBlur(setFirstName)}
                    onChange={(event) => setFirstName(event.target.value)}
                    placeholder="Juan"
                  />
                </div>
                <div className="field">
                  <label className="field-label">Last Name</label>
                  <input
                    className="field-input"
                    value={lastName}
                    autoCapitalize="words" onBlur={titleCaseOnBlur(setLastName)}
                    onChange={(event) => setLastName(event.target.value)}
                    placeholder="Dela Cruz"
                  />
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label className="field-label">Middle Initial (Optional)</label>
                  <input
                    className="field-input"
                    maxLength="5"
                    value={middleInitial}
                    autoCapitalize="characters" onBlur={titleCaseOnBlur(setMiddleInitial)}
                    onChange={(event) => setMiddleInitial(event.target.value)}
                    placeholder="M.I."
                  />
                </div>
                <div className="field">
                  <label className="field-label">Suffix (Optional)</label>
                  <input
                    className="field-input"
                    value={suffix}
                    autoCapitalize="words" onBlur={titleCaseOnBlur(setSuffix, 'suffix')}
                    onChange={(event) => setSuffix(event.target.value)}
                    placeholder="e.g. Jr., Sr."
                  />
                </div>
              </div>
              <div className="field">
                <label className="field-label">Contact Number</label>
                <input
                  className="field-input"
                  type="tel"
                  value={contactNumber}
                  onChange={(event) => setContactNumber(event.target.value)}
                  placeholder="09XX XXX XXXX"
                />
              </div>
              <div className="field">
                <label className="field-label">Email</label>
                <input
                  className="field-input"
                  type="email"
                  value={signupEmail}
                  onChange={(event) => setSignupEmail(event.target.value)}
                  placeholder="juan@email.com"
                />
              </div>
              <div className="field">
                <label className="field-label">Password</label>
                <div className="auth-password-input-wrap">
                <input
                  className="field-input"
                  type={showSignupPassword ? 'text' : 'password'}
                  value={signupPassword}
                  onChange={(event) => setSignupPassword(event.target.value)}
                    placeholder="Create a strong password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    aria-describedby="signup-password-strength signup-password-guidance"
                />
                <button className="auth-password-toggle" type="button" onClick={() => setShowSignupPassword(visible => !visible)} aria-label={showSignupPassword ? 'Hide password' : 'Show password'} aria-pressed={showSignupPassword}>
                  {showSignupPassword ? (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.3 9.5 6-.4.7-1.3 1.9-2.7 3" /><path d="M6.2 6.2C3.9 7.5 2.7 9.4 2.5 11c.7 1.4 4.1 7 9.5 7 1 0 1.9-.2 2.7-.5" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></svg>
                  )}
                </button>
                </div>
                  <div className={`password-strength strength-${passwordStrength}`} id="signup-password-strength" aria-live="polite">
                    <div className="password-strength-heading"><span>Password strength</span><strong>{passwordStrengthLabel}</strong></div>
                    <div className="password-strength-meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={passwordStrength} aria-valuetext={passwordStrengthLabel}>
                      {[0, 1, 2, 3].map(segment => <span key={segment} className={segment < passwordStrength ? 'filled' : ''} />)}
                    </div>
                    <p className="password-strength-guidance" id="signup-password-guidance">For a stronger password, include:</p>
                    <ul className="password-strength-checks">
                      {passwordChecks.map(check => <li key={check.label} className={check.valid ? 'satisfied' : ''}><span aria-hidden="true">{check.valid ? '✓' : '○'}</span>{check.label}</li>)}
                    </ul>
                  </div>
              </div>
          <button className="btn-auth" type="submit" disabled={isAuthenticating}>
                Create Account
              </button>
              <div className="auth-switch">
                Already have an account? <span className="link" onClick={toggleRegister}>Sign in</span>
              </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
