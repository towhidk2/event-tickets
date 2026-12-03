import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { AdminLayout, Breadcrumbs, EmailBadge, EmptyState, Toast, useToast } from '../components/ui.jsx';
import { formatDateTime, formatTime } from '../format.js';
import { Stat } from './AdminDashboard.jsx';

const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'in', label: 'Checked in', test: (a) => a.checkedInAt },
  { id: 'out', label: 'Not checked in', test: (a) => !a.checkedInAt },
  { id: 'failed', label: 'Email failed', test: (a) => a.emailStatus === 'failed' },
];

export default function AdminAttendees() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [toast, setToast] = useToast();
  const closeToast = useCallback(() => setToast(null), [setToast]);

  const load = useCallback(() => api(`/admin/events/${id}/attendees`, { admin: true }).then(setData), [id]);

  // Refresh every 15 s so check-ins and email status update during the event.
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  async function resend(attendee) {
    try {
      await api(`/admin/registrations/${attendee.id}/resend`, { method: 'POST', admin: true });
      setToast({ title: 'Ticket queued', message: `Sending to ${attendee.email}` });
      load();
    } catch {
      setToast({ tone: 'error', title: 'Couldn’t queue the email', message: 'Try again in a moment.' });
    }
  }

  async function exportCsv() {
    const res = await api(`/admin/events/${id}/export.csv`, { admin: true, raw: true });
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `event-${id}-attendees.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!data) return <AdminLayout><p className="muted">Loading…</p></AdminLayout>;

  const { event, attendees } = data;
  const needle = query.trim().toLowerCase();
  const activeFilter = FILTERS.find((f) => f.id === filter);
  const rows = attendees.filter(
    (a) =>
      activeFilter.test(a) &&
      (!needle || [a.name, a.email, a.phone, a.ticketCode].join(' ').toLowerCase().includes(needle)),
  );
  const count = (f) => attendees.filter(f.test).length;
  const pctIn = event.registered ? Math.round((event.checkedIn / event.registered) * 100) : 0;

  return (
    <AdminLayout>
      <div className="admin-title-row">
        <div className="stack-6">
          <Breadcrumbs items={[{ label: 'Events', to: '/admin' }, { label: event.title }]} />
          <h1>{event.title}</h1>
          <span className="muted">{formatDateTime(event.startsAt)} · {event.venue}</span>
        </div>
        <div className="row-actions">
          <Link to={`/admin/events/${id}/edit`} className="btn btn-secondary">Edit</Link>
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Icon name="download" size={18} /> Export CSV
          </button>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Registered" value={<>{event.registered} <small>/ {event.capacity}</small></>} />
        <Stat label="Checked in" value={<>{event.checkedIn} <small>· {pctIn}%</small></>} tone="ok" />
        <Stat label="Emails failed" value={event.emailsFailed} tone={event.emailsFailed ? 'danger' : undefined} />
      </div>

      <section className="card table-card">
        <div className="table-toolbar">
          <div className="search">
            <Icon name="search" size={18} strokeWidth={2.2} />
            <label htmlFor="q" className="sr-only">Search attendees</label>
            <input
              id="q"
              type="search"
              className="input"
              placeholder="Search name, email, phone or ticket code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="chips" role="group" aria-label="Filter">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`chip-btn ${filter === f.id ? 'is-active' : ''}`}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label} {count(f)}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="users" title={attendees.length ? 'No attendees match' : 'No attendees yet'}>
            {attendees.length ? 'Try a ticket code, or clear the filters.' : 'Share the event link to start getting registrations.'}
          </EmptyState>
        ) : (
          <>
            {/* Desktop: table */}
            <div className="table-wrap desktop-only">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Registered</th>
                    <th>Email status</th>
                    <th>Check-in</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.name}</strong>
                        <div className="mono small muted">{a.ticketCode}</div>
                      </td>
                      <td className="muted-strong">{a.email}</td>
                      <td className="muted-strong nowrap">{a.phone}</td>
                      <td className="muted-strong nowrap">{formatDateTime(a.registeredAt)}</td>
                      <td><EmailBadge status={a.emailStatus} error={a.emailError} /></td>
                      <td><CheckinBadge at={a.checkedInAt} /></td>
                      <td className="row-actions">
                        <ResendButton attendee={a} onClick={() => resend(a)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: cards */}
            <ul className="attendee-cards mobile-only">
              {rows.map((a) => (
                <li key={a.id} className="attendee-card">
                  <div className="attendee-card-top">
                    <div className="stack-2">
                      <strong>{a.name}</strong>
                      <span className="small muted-strong">{a.email}</span>
                      <span className="small muted">{a.phone} · <span className="mono">{a.ticketCode}</span></span>
                    </div>
                    <CheckinBadge at={a.checkedInAt} />
                  </div>
                  <div className="attendee-card-bottom">
                    <EmailBadge status={a.emailStatus} error={a.emailError} />
                    <ResendButton attendee={a} onClick={() => resend(a)} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Toast toast={toast} onClose={closeToast} />
    </AdminLayout>
  );
}

function CheckinBadge({ at }) {
  return at ? (
    <span className="badge badge-ok nowrap">Checked in · {formatTime(at)}</span>
  ) : (
    <span className="small muted">Not yet</span>
  );
}

function ResendButton({ attendee, onClick }) {
  return (
    <button
      type="button"
      className={`btn btn-sm ${attendee.emailStatus === 'failed' ? 'btn-primary' : 'btn-secondary'}`}
      onClick={onClick}
    >
      Resend ticket
    </button>
  );
}
