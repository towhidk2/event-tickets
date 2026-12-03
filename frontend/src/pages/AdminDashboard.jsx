import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { AdminLayout, EmptyState, SeatsBadge } from '../components/ui.jsx';
import { formatDateTime } from '../format.js';

export default function AdminDashboard() {
  const [events, setEvents] = useState(null);

  useEffect(() => {
    api('/admin/events', { admin: true }).then(setEvents);
  }, []);

  const total = (key) => (events || []).reduce((sum, e) => sum + e[key], 0);
  const upcoming = (events || []).filter((e) => new Date(e.startsAt) > Date.now() - 24 * 3600 * 1000);

  return (
    <AdminLayout>
      <div className="admin-title-row">
        <div>
          <h1>Events</h1>
          {events && (
            <p className="muted">
              {upcoming.length} upcoming · {events.length - upcoming.length} past
            </p>
          )}
        </div>
        <Link to="/admin/events/new" className="btn btn-primary">
          <Icon name="plus" size={18} strokeWidth={2.4} /> Create event
        </Link>
      </div>

      <div className="stat-grid">
        <Stat label="Registrations" value={events ? total('registered') : '—'} />
        <Stat label="Checked in" value={events ? total('checkedIn') : '—'} />
        <Stat label="Emails failed" value={events ? total('emailsFailed') : '—'} tone={total('emailsFailed') ? 'danger' : undefined} />
        <Stat label="Emails pending" value={events ? total('emailsPending') : '—'} />
      </div>

      {events?.length === 0 ? (
        <EmptyState
          title="No events yet"
          action={<Link to="/admin/events/new" className="btn btn-primary">Create the first event</Link>}
        >
          Events you create appear on the public page straight away.
        </EmptyState>
      ) : (
        <section className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th className="col-progress">Registrations</th>
                  <th>Checked in</th>
                  <th>Seats left</th>
                  <th>Emails</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(events || []).map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link to={`/admin/events/${e.id}`} className="table-title">{e.title}</Link>
                      <div className="small muted">{formatDateTime(e.startsAt)} · {e.venue}</div>
                    </td>
                    <td>
                      <strong>{e.registered}</strong> <span className="muted">/ {e.capacity}</span>
                      <div className="progress progress-sm">
                        <div style={{ width: `${Math.round((e.registered / e.capacity) * 100)}%` }} />
                      </div>
                    </td>
                    <td><strong>{e.checkedIn}</strong></td>
                    <td><SeatsBadge seatsLeft={e.seatsLeft} capacity={e.capacity} /></td>
                    <td>
                      {e.emailsFailed > 0 ? (
                        <span className="badge badge-danger"><span className="dot" />{e.emailsFailed} failed</span>
                      ) : e.emailsPending > 0 ? (
                        <span className="badge badge-muted"><span className="dot" />{e.emailsPending} pending</span>
                      ) : (
                        <span className="badge badge-ok"><span className="dot" />All sent</span>
                      )}
                    </td>
                    <td className="row-actions">
                      <Link to={`/admin/events/${e.id}`} className="btn btn-secondary btn-sm">Attendees</Link>
                      <Link to={`/admin/events/${e.id}/edit`} className="btn btn-ghost btn-sm">Edit</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AdminLayout>
  );
}

export function Stat({ label, value, sub, tone }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${tone ? `text-${tone}` : ''}`}>{value}</span>
      {sub && <span className="small muted">{sub}</span>}
    </div>
  );
}
