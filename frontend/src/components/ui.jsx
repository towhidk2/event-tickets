import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { adminSession } from '../api.js';
import Icon from './Icon.jsx';

export function Logo({ suffix }) {
  return (
    <Link to="/" className="logo">
      <span className="logo-mark">
        <Icon name="logo" size={18} strokeWidth={2.2} />
      </span>
      <span>
        DevOps Workshop{suffix && <span className="logo-suffix"> {suffix}</span>}
      </span>
    </Link>
  );
}

// Site-wide header for attendee pages. "Sessions" stays highlighted on the
// list, a session, its registration form and tickets.
export function PublicHeader() {
  const { pathname } = useLocation();
  const inSessions = pathname === '/' || pathname.startsWith('/events') || pathname.startsWith('/tickets');
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Logo />
        <nav className="site-nav" aria-label="Main">
          <Link to="/" className={inSessions ? 'active' : undefined} aria-current={pathname === '/' ? 'page' : undefined}>
            Sessions
          </Link>
        </nav>
        <Link to="/staff/login" className="site-header-staff">
          Staff sign in
        </Link>
      </div>
    </header>
  );
}

// "Where am I" trail. The last item is the current page and is not a link.
export function Breadcrumbs({ items, className = '' }) {
  return (
    <nav aria-label="Breadcrumb" className={`breadcrumbs ${className}`}>
      <ol>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`}>
              {last || !item.to ? (
                <span aria-current={last ? 'page' : undefined} title={item.label}>{item.label}</span>
              ) : (
                <Link to={item.to} title={item.label}>{item.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function PublicFooter() {
  return (
    <footer className="public-footer">
      Staff? <Link to="/staff/login">Sign in</Link>
    </footer>
  );
}

export function AdminLayout({ children }) {
  const signOut = () => {
    adminSession.clear();
    window.location.assign('/staff/login');
  };
  return (
    <div className="admin">
      <header className="admin-header">
        <div className="admin-header-inner">
          <Logo suffix="Admin" />
          <nav className="admin-nav" aria-label="Admin">
            <NavLink to="/admin">Events</NavLink>
            <NavLink to="/staff/checkin">Check-in scanner</NavLink>
          </nav>
          <button type="button" className="btn btn-secondary btn-sm" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}

// Seats-left pill: green when plenty, amber when nearly full, grey when full.
export function SeatsBadge({ seatsLeft, capacity }) {
  if (seatsLeft <= 0) return <span className="badge badge-muted">Full</span>;
  const low = seatsLeft <= Math.max(5, capacity * 0.1);
  return (
    <span className={`badge ${low ? 'badge-warn' : 'badge-ok'}`}>
      <span className="dot" />
      {low ? `Only ${seatsLeft} left` : `${seatsLeft} seats left`}
    </span>
  );
}

const EMAIL_BADGE = {
  sent: ['badge-ok', 'Sent'],
  pending: ['badge-muted', 'Pending'],
  failed: ['badge-danger', 'Failed'],
};

export function EmailBadge({ status, error }) {
  const [cls, label] = EMAIL_BADGE[status] || ['badge-muted', 'None'];
  return (
    <span className={`badge ${cls}`} title={error || undefined}>
      <span className="dot" />
      {label}
    </span>
  );
}

export function DateTile({ month, day }) {
  return (
    <div className="date-tile" aria-hidden="true">
      <span className="date-tile-month">{month}</span>
      <span className="date-tile-day">{day}</span>
    </div>
  );
}

export function EmptyState({ icon = 'calendar', title, children, action }) {
  return (
    <section className="empty-state">
      <div className="empty-icon">
        <Icon name={icon} size={30} strokeWidth={1.8} />
      </div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </section>
  );
}

export function Alert({ tone = 'info', icon, title, children }) {
  return (
    <div className={`alert alert-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon || (tone === 'danger' ? 'ban' : tone === 'warn' ? 'mail' : 'info')} size={20} />
      <div className="alert-body">
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}

export function Field({ id, label, error, hint, valid, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {children}
        {valid && <Icon name="check" size={20} strokeWidth={2.4} className="field-valid" label="Valid" />}
      </div>
      {error ? (
        <span className="field-error" id={`${id}-error`}>
          <Icon name="alert" size={15} strokeWidth={2.2} />
          {error}
        </span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </div>
  );
}

export function Spinner() {
  return (
    <svg className="spinner" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.35" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// Toast that hides itself after a few seconds. Pass { tone, title, message } or null.
export function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.tone || 'ok'}`} role="status">
      <Icon name={toast.tone === 'error' ? 'alert' : 'check'} size={20} strokeWidth={2.4} />
      <div className="toast-body">
        <strong>{toast.title}</strong>
        {toast.message && <span>{toast.message}</span>}
      </div>
      <button type="button" className="icon-btn icon-btn-sm" aria-label="Dismiss" onClick={onClose}>
        <Icon name="close" size={16} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null);
  return [toast, setToast];
}

export function EventCardSkeleton() {
  return (
    <div className="card event-card skeleton-card" aria-hidden="true">
      <div className="event-card-top">
        <div className="skeleton" style={{ width: 56, height: 60, borderRadius: 8 }} />
        <div className="skeleton-lines">
          <div className="skeleton" style={{ width: '85%', height: 16 }} />
          <div className="skeleton" style={{ width: '55%', height: 12 }} />
          <div className="skeleton" style={{ width: '65%', height: 12 }} />
        </div>
      </div>
      <div className="event-card-footer">
        <div className="skeleton" style={{ width: 110, height: 28, borderRadius: 999 }} />
        <div className="skeleton" style={{ width: 110, height: 44 }} />
      </div>
    </div>
  );
}
