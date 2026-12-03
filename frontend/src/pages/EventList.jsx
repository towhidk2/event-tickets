import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { DateTile, EmptyState, EventCardSkeleton, PublicFooter, PublicHeader, SeatsBadge } from '../components/ui.jsx';
import { dayOfMonth, formatDate, formatTime, monthShort } from '../format.js';

export default function EventList() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    setEvents(null);
    api('/events')
      .then(setEvents)
      .catch(() => setError(true));
  }, []);

  useEffect(load, [load]);

  return (
    <div className="page">
      <PublicHeader />
      <main className="container stack-16">
        <div className="page-title">
          <h1>Upcoming sessions</h1>
          <p className="muted">Free, hands-on, seats are limited. Register to get your QR ticket by email.</p>
        </div>

        {error && (
          <EmptyState
            icon="alert"
            title="Couldn’t load sessions"
            action={
              <button type="button" className="btn btn-secondary" onClick={load}>
                <Icon name="refresh" size={18} /> Try again
              </button>
            }
          >
            Check your connection and try again.
          </EmptyState>
        )}

        {!error && events === null && [1, 2, 3].map((n) => <EventCardSkeleton key={n} />)}

        {events?.length === 0 && (
          <EmptyState
            title="No sessions open right now"
            action={
              <button type="button" className="btn btn-secondary" onClick={load}>
                <Icon name="refresh" size={18} /> Refresh
              </button>
            }
          >
            New workshop dates are announced every month. Check back soon.
          </EmptyState>
        )}

        <div className="event-grid">
          {events?.map((event) => (
            <article key={event.id} className="card event-card">
              <div className="event-card-top">
                <DateTile month={monthShort(event.startsAt)} day={dayOfMonth(event.startsAt)} />
                <div className="stack-6">
                  <Link to={`/events/${event.id}`} className="event-card-title">
                    {event.title}
                  </Link>
                  <span className="meta">
                    <Icon name="clock" size={16} /> {formatDate(event.startsAt)} · {formatTime(event.startsAt)}
                  </span>
                  <span className="meta">
                    <Icon name="pin" size={16} /> {event.venue}
                  </span>
                </div>
              </div>
              <div className="event-card-footer">
                <SeatsBadge seatsLeft={event.seatsLeft} capacity={event.capacity} />
                {event.seatsLeft > 0 ? (
                  <Link to={`/events/${event.id}/register`} className="btn btn-primary">
                    Register
                  </Link>
                ) : (
                  <Link to={`/events/${event.id}`} className="btn btn-secondary">
                    Details
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
