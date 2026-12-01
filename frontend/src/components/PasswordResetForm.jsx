import { useEffect, useRef, useState } from 'react';
import { confirmPasswordReset, requestPasswordReset } from '../api.js';

const emptyPasswords = { new_password: '', confirm_password: '' };
const messageFor = error => {
  const data = error.data;
  return data?.detail || Object.values(data || {}).flat().find(value => typeof value === 'string')
    || 'Unable to complete the request. Please try again.';
};

export default function PasswordResetForm({ initialEmail, onBack, onComplete }) {
  const [email, setEmail] = useState(initialEmail.includes('@') ? initialEmail.trim() : '');
  const [code, setCode] = useState('');
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef(false);
  const formBody = useRef(null);
  const codeSent = Boolean(resendAt);

  useEffect(() => {
    formBody.current?.querySelector('input')?.focus();
  }, [codeSent]);

  useEffect(() => {
    if (!resendAt) return undefined;
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= resendAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const send = async event => {
    event?.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const emailAddress = email.trim();
      const result = await requestPasswordReset(emailAddress);
      setEmail(emailAddress);
      setCode('');
      setFeedback(result.detail);
      const currentTime = Date.now();
      setResendAt(currentTime + 60_000);
      setNow(currentTime);
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const reset = async event => {
    event.preventDefault();
    if (inFlight.current) return;
    if (passwords.new_password !== passwords.confirm_password) {
      setError('Passwords do not match.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await confirmPasswordReset({ email, code, ...passwords });
      onComplete(email, result.detail);
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const changeEmail = () => {
    setCode('');
    setPasswords(emptyPasswords);
    setResendAt(0);
    setError('');
    setFeedback('');
  };
  const seconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  return (
    <form className="password-reset-form" onSubmit={codeSent ? reset : send}>
      <h1 className="auth-heading">Reset your password</h1>
      {!codeSent && <p className="auth-sub">Enter the verified email address on your GraveTrak account.</p>}
      {codeSent && <p className="auth-sub password-reset-address">{email} <button className="link auth-text-button" type="button" disabled={busy} onClick={changeEmail}>Change email</button></p>}
      {feedback && <p className="auth-feedback" role="status">{feedback}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div ref={formBody}>
        {!codeSent ? (
          <div className="field">
            <label className="field-label" htmlFor="reset-email">Email address</label>
            <input id="reset-email" className="field-input" type="email" autoComplete="email"
              maxLength={254} required disabled={busy} value={email} onChange={event => setEmail(event.target.value)} />
          </div>
        ) : (
          <>
            <div className="field">
              <label className="field-label" htmlFor="reset-code">8-digit reset code</label>
              <input id="reset-code" className="field-input" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{8}" maxLength={8} required disabled={busy} value={code}
                onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ''))} />
            </div>
            {Object.keys(emptyPasswords).map((field, index) => (
              <div className="field" key={field}>
                <label className="field-label" htmlFor={field}>{index === 0 ? 'New password' : 'Confirm new password'}</label>
                <input id={field} className="field-input" type="password" autoComplete="new-password"
                  minLength={8} maxLength={4096} required disabled={busy} value={passwords[field]}
                  onChange={event => setPasswords(current => ({ ...current, [field]: event.target.value }))} />
              </div>
            ))}
          </>
        )}
      </div>
      <button className="btn-auth" type="submit" disabled={busy}>{busy ? 'Please wait…' : codeSent ? 'Reset password' : 'Send reset code'}</button>
      <div className="auth-switch password-reset-actions">
        <button className="link auth-text-button" type="button" disabled={busy} onClick={onBack}>Back to sign in</button>
        {codeSent && <button className="link auth-text-button" type="button" disabled={busy || seconds > 0} onClick={send}>
          {seconds > 0 ? `Resend in ${seconds}s` : 'Resend code'}
        </button>}
      </div>
    </form>
  );
}
