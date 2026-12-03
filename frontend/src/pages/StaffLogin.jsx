import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { adminSession } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Field, Spinner } from '../components/ui.jsx';

export default function StaffLogin() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    // Not using api() here: a 401 should show an error, not redirect.
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { Authorization: `Bearer ${password}` },
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      adminSession.set(password);
      navigate(params.get('next') || '/admin', { replace: true });
    } else {
      setError(res?.status === 401 ? 'That password isn’t right' : 'Can’t reach the server, try again');
    }
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-head">
          <div className="login-icon"><Icon name="lock" size={28} /></div>
          <h1>Staff sign in</h1>
          <p className="muted">Door check-in and event admin. Ask the organiser for the staff password.</p>
        </div>
        <Field id="password" label="Password" error={error}>
          <input
            id="password"
            type={show ? 'text' : 'password'}
            className={`input input-lg has-trailing ${error ? 'is-error' : ''}`}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'password-error' : undefined}
            autoFocus
          />
          <button
            type="button"
            className="icon-btn field-trailing"
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => setShow(!show)}
          >
            <Icon name="eye" size={22} />
          </button>
        </Field>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy || !password}>
          {busy && <Spinner />} Sign in
        </button>
      </form>
      <p className="small muted center">
        Attendee? <Link to="/">See upcoming sessions</Link>
      </p>
    </div>
  );
}
