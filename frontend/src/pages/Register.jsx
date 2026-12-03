import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Breadcrumbs, DateTile, Field, PublicHeader, Spinner } from '../components/ui.jsx';
import { dayOfMonth, formatLongDate, formatTime, monthShort } from '../format.js';

// Same rules as the backend (backend/src/validation.js) for instant feedback.
function validate(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Enter your full name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
    errors.email = 'Enter a full email address, like name@example.com';
  }
  if (!/^\+?[0-9][0-9 ()-]{5,19}$/.test(form.phone.trim())) errors.phone = 'Enter a phone number with country code';
  return errors;
}

export default function Register() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | full | duplicate | error
  const [resent, setResent] = useState(false);

  useEffect(() => {
    api(`/events/${id}`).then((e) => {
      setEvent(e);
      if (e.seatsLeft <= 0) setStatus('full');
    });
  }, [id]);

  const clientErrors = validate(form);
  const errorFor = (field) => serverErrors[field] || (touched[field] ? clientErrors[field] : undefined);

  const update = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    setServerErrors({ ...serverErrors, [field]: undefined });
    if (status === 'duplicate' && field === 'email') setStatus('idle');
  };
  const blur = (field) => () => setTouched({ ...touched, [field]: true });

  async function submit(e) {
    e.preventDefault();
    setTouched({ name: true, email: true, phone: true });
    if (Object.keys(clientErrors).length) return;

    setStatus('submitting');
    try {
      const { ticketCode } = await api(`/events/${id}/register`, { method: 'POST', body: form });
      navigate(`/tickets/${ticketCode}`, { state: { justRegistered: true } });
    } catch (err) {
      if (err.data.error === 'validation') {
        setServerErrors(err.data.fields);
        setStatus('idle');
      } else if (err.data.error === 'event_full') setStatus('full');
      else if (err.data.error === 'already_registered') setStatus('duplicate');
      else setStatus('error');
    }
  }

  async function resend() {
    await api(`/events/${id}/resend`, { method: 'POST', body: { email: form.email } }).catch(() => {});
    setResent(true);
  }

  const submitting = status === 'submitting';
  const locked = submitting || status === 'full';

  const eventPath = `/events/${id}`;
  const pct = event ? Math.min(100, Math.round((event.registered / event.capacity) * 100)) : 0;

  return (
    <div className="page page-form">
      <PublicHeader />

      <main className="container reg-layout">
        <Breadcrumbs
          className="reg-crumbs"
          items={[{ label: 'Sessions', to: '/' }, { label: event?.title ?? 'Session', to: eventPath }, { label: 'Register' }]}
        />

        <aside className="reg-event" aria-label="Session you are registering for">
          <svg className="reg-event-art" viewBox="0 0 390 200" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
            <path d="M250 -10l70 40v80l-70 40-70-40v-80z" />
            <path d="M330 90l50 29v58l-50 29-50-29v-58z" />
            <path d="M160 120l40 23v46l-40 23-40-23v-46z" />
            <path d="M250 70L330 148M250 70L160 166" />
          </svg>
          {event ? (
            <>
              <DateTile month={monthShort(event.startsAt)} day={dayOfMonth(event.startsAt)} />
              <div className="reg-event-body">
                <h1 className="reg-event-title">{event.title}</h1>
                <ul className="reg-meta">
                  <li>
                    <Icon name="calendar" size={16} />
                    <span>
                      {formatLongDate(event.startsAt)}, {formatTime(event.startsAt)}
                    </span>
                  </li>
                  <li>
                    <Icon name="pin" size={16} />
                    <span>{event.venue}</span>
                  </li>
                </ul>
                <div className="reg-seats">
                  <span className="small">
                    {event.seatsLeft > 0 ? `${event.seatsLeft} of ${event.capacity} seats left` : 'No seats left'}
                  </span>
                  <div className="progress" role="progressbar" aria-label="Seats taken" aria-valuenow={event.registered} aria-valuemin={0} aria-valuemax={event.capacity}>
                    <div style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <Link to={eventPath} className="reg-event-link">
                  View event details
                </Link>
              </div>
            </>
          ) : (
            <div className="reg-event-body">
              <div className="skeleton" style={{ height: 22, width: '70%' }} />
              <div className="skeleton" style={{ height: 14, width: '50%' }} />
            </div>
          )}
        </aside>

        <section className="reg-form-card" aria-labelledby="reg-heading">
          <div className="stack-4">
            <h2 id="reg-heading" className="reg-heading">Your details</h2>
            <p className="small muted">We’ll email you a ticket with a QR code to show at the door.</p>
          </div>

          {status === 'full' && (
            <Alert tone="danger" title="This session is full">
              All seats have been taken, so we couldn’t register you. Your details were not saved.
            </Alert>
          )}
          {status === 'error' && (
            <Alert tone="danger" icon="alert" title="Something went wrong">
              Please try again in a moment.
            </Alert>
          )}

            <form id="register-form" className="stack-18" onSubmit={submit} noValidate>
              <Field id="name" label="Full name" error={errorFor('name')} valid={touched.name && !errorFor('name')}>
                <input
                  id="name"
                  className={`input ${errorFor('name') ? 'is-error' : ''}`}
                  autoComplete="name"
                  value={form.name}
                  onChange={update('name')}
                  onBlur={blur('name')}
                  disabled={locked}
                  aria-invalid={Boolean(errorFor('name'))}
                  aria-describedby={errorFor('name') ? 'name-error' : undefined}
                />
              </Field>

              <Field id="email" label="Email" error={errorFor('email')}>
                <input
                  id="email"
                  type="email"
                  inputMode="email"
                  className={`input ${errorFor('email') ? 'is-error' : ''} ${status === 'duplicate' ? 'is-warn' : ''}`}
                  autoComplete="email"
                  value={form.email}
                  onChange={update('email')}
                  onBlur={blur('email')}
                  disabled={locked}
                  aria-invalid={Boolean(errorFor('email'))}
                  aria-describedby={errorFor('email') ? 'email-error' : undefined}
                />
              </Field>
              {status === 'duplicate' && (
                <div className="alert alert-warn" role="status">
                  <Icon name="mail" size={20} />
                  <div className="alert-body">
                    <span>
                      <strong>You’re already registered</strong> for this session with this email. One ticket per person.
                    </span>
                    {resent ? (
                      <span className="small">If that address is registered, your ticket is on its way. Check your inbox.</span>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm align-start" onClick={resend}>
                        Resend my ticket
                      </button>
                    )}
                  </div>
                </div>
              )}

              <Field id="phone" label="Phone" error={errorFor('phone')} hint="Only used to reach you about this session.">
                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="+880 1712 345678"
                  className={`input ${errorFor('phone') ? 'is-error' : ''}`}
                  autoComplete="tel"
                  value={form.phone}
                  onChange={update('phone')}
                  onBlur={blur('phone')}
                  disabled={locked}
                  aria-invalid={Boolean(errorFor('phone'))}
                  aria-describedby={errorFor('phone') ? 'phone-error' : undefined}
                />
              </Field>
            </form>

          <div className="bottom-bar">
            <div className="container stack-10">
              {status === 'full' ? (
                <Link to="/" className="btn btn-secondary btn-lg">
                  Browse other sessions
                </Link>
              ) : (
                <button type="submit" form="register-form" className="btn btn-primary btn-lg" disabled={submitting}>
                  {submitting && <Spinner />}
                  {submitting ? 'Registering…' : 'Register & get my ticket'}
                </button>
              )}
              <span className="small muted center">No account needed.</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
