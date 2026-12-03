import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Breadcrumbs, EmptyState, PublicHeader } from '../components/ui.jsx';
import { formatLongDate, formatTime, mapsUrl } from '../format.js';

export default function EventDetail() {
  const { id } = useParams();
  const [event, setEvent] = useState(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    api(`/events/${id}`)
      .then(setEvent)
      .catch(() => setNotFound(true));
  }, [id]);

  if (notFound) {
    return (
      <div className="page">
        <PublicHeader />
        <main className="container">
          <EmptyState title="Session not found" action={<Link to="/" className="btn btn-secondary">All sessions</Link>}>
            It may have been removed or the link is wrong.
          </EmptyState>
        </main>
      </div>
    );
  }
  if (!event) return <div className="page"><PublicHeader /></div>;

  const full = event.seatsLeft <= 0;
  const pct = Math.min(100, Math.round((event.registered / event.capacity) * 100));

  return (
    <div className="page page-with-bar">
      <PublicHeader />
      <div className="banner">
        <svg className="banner-art" viewBox="0 0 390 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
          <path d="M250 -10l70 40v80l-70 40-70-40v-80z" />
          <path d="M330 90l50 29v58l-50 29-50-29v-58z" />
          <path d="M160 120l40 23v46l-40 23-40-23v-46z" />
          <path d="M250 70L330 148M250 70L160 166" />
        </svg>
        <div className="container banner-inner">
          <Breadcrumbs items={[{ label: 'Sessions', to: '/' }, { label: event.title }]} />
          <div className="banner-tags">
            <span className="chip">Hands-on</span>
            <span className="chip">Free</span>
          </div>
        </div>
      </div>

      <main className="container detail-layout">
        <div className="detail-head stack-20">
          <h1 className="detail-title">{event.title}</h1>

          <div className="stack-14">
            <div className="info-row">
              <div className="info-icon"><Icon name="calendar" /></div>
              <div className="info-text">
                <strong>{formatLongDate(event.startsAt)}</strong>
                <span className="muted">{formatTime(event.startsAt)}</span>
              </div>
            </div>
            <div className="info-row">
              <div className="info-icon"><Icon name="pin" /></div>
              <div className="info-text">
                <strong>{event.venue}</strong>
                <a href={mapsUrl(event.venue)} target="_blank" rel="noreferrer" className="inline-link">
                  Open in Maps <Icon name="external" size={14} />
                </a>
              </div>
            </div>
          </div>
        </div>

        <aside className="detail-aside">
          <section className="capacity">
            <div className="detail-price desktop-action">
              <strong>Free</strong>
              <span className="small muted">No account needed</span>
            </div>
            <div className="capacity-row">
              <strong>
                {event.registered} of {event.capacity} registered
              </strong>
              <strong className={full ? 'text-muted' : 'text-ok'}>{full ? 'Full' : `${event.seatsLeft} seats left`}</strong>
            </div>
            <div className="progress" role="progressbar" aria-label="Seats taken" aria-valuenow={event.registered} aria-valuemin={0} aria-valuemax={event.capacity}>
              <div style={{ width: `${pct}%` }} />
            </div>
            <div className="desktop-action">
              {full ? (
                <button type="button" className="btn btn-secondary btn-lg" disabled>
                  Event full
                </button>
              ) : (
                <Link to={`/events/${event.id}/register`} className="btn btn-primary btn-lg">
                  Register
                </Link>
              )}
            </div>
          </section>
        </aside>

        {event.description && (
          <section className="detail-about stack-8">
            <h2 className="h3">About this session</h2>
            <p className="body-text">{event.description}</p>
          </section>
        )}
      </main>

      <div className="bottom-bar detail-bottom-bar">
        <div className="container bottom-bar-inner">
          <div className="stack-0">
            <strong>Free</strong>
            <span className="small muted">{full ? 'No seats left' : `${event.seatsLeft} seats left`}</span>
          </div>
          {full ? (
            <button type="button" className="btn btn-secondary btn-lg grow" disabled>
              Event full
            </button>
          ) : (
            <Link to={`/events/${event.id}/register`} className="btn btn-primary btn-lg grow">
              Register
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
