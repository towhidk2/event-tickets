import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Breadcrumbs, EmptyState, PublicHeader } from '../components/ui.jsx';
import { calendarUrl, formatDate, formatTime, mapsUrl } from '../format.js';

export default function Ticket() {
  const { code } = useParams();
  const { state } = useLocation();
  const [ticket, setTicket] = useState(null);
  const [loadError, setLoadError] = useState(null); // null | { status, wait }
  const [resend, setResend] = useState({ status: 'idle' }); // idle | sending | sent | limited | blocked | failed

  useEffect(() => {
    api(`/tickets/${code}`)
      .then(setTicket)
      .catch((err) => setLoadError({ status: err.status, wait: err.data?.retryAfterSeconds }));
  }, [code]);

  async function resendEmail() {
    setResend({ status: 'sending' });
    try {
      await api(`/tickets/${code}/resend`, { method: 'POST' });
      setResend({ status: 'sent' });
    } catch (err) {
      if (err.data?.error === 'rate_limited') setResend({ status: 'limited', wait: err.data.retryAfterSeconds });
      else if (err.data?.error === 'too_many_attempts') setResend({ status: 'blocked' });
      else setResend({ status: 'failed' });
    }
  }

  if (loadError) {
    const minutes = Math.max(1, Math.ceil((loadError.wait || 60) / 60));
    const message =
      loadError.status === 404
        ? { title: 'Ticket not found', body: 'Check the link in your email.' }
        : loadError.status === 429
          ? {
              title: 'Too many attempts',
              body: `Too many ticket codes were tried from this network. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}. Your QR code is also attached to your ticket email.`,
            }
          : { title: 'Couldn’t load your ticket', body: 'Check your connection and reload the page.' };
    return (
      <div className="page">
        <PublicHeader />
        <main className="container">
          <EmptyState icon="alert" title={message.title} action={<Link to="/" className="btn btn-secondary">All sessions</Link>}>
            {message.body}
          </EmptyState>
        </main>
      </div>
    );
  }
  if (!ticket) return <div className="page"><PublicHeader /></div>;

  const { event } = ticket;

  return (
    <div className="page">
      <PublicHeader />
      <main className="container narrow stack-20 ticket-page">
        <Breadcrumbs
          items={[{ label: 'Sessions', to: '/' }, { label: event.title, to: `/events/${event.id}` }, { label: 'Ticket' }]}
        />
        <div className="ticket-heading">
          {state?.justRegistered ? (
            <>
              <div className="success-icon"><Icon name="check" size={28} strokeWidth={2.6} /></div>
              <h1>You’re registered!</h1>
            </>
          ) : (
            <h1>Your ticket</h1>
          )}
          <p className="muted">Show this QR code at the door. Turn your screen brightness up for a faster scan.</p>
        </div>

        <article className="ticket" aria-label="Ticket">
          <div className="ticket-head">
            <span className="eyebrow">ADMIT ONE</span>
            <span className="ticket-title">{event.title}</span>
          </div>
          <div className="ticket-qr">
            <img src={ticket.qrDataUrl} alt={`QR code for ticket ${ticket.ticketCode}`} width="232" height="232" />
            <span className="eyebrow muted">TICKET CODE</span>
            <span className="ticket-code">{ticket.ticketCode}</span>
            {ticket.checkedInAt && (
              <span className="badge badge-ok">
                <span className="dot" /> Checked in at {formatTime(ticket.checkedInAt)}
              </span>
            )}
          </div>
          <div className="ticket-perforation" aria-hidden="true" />
          <dl className="ticket-details">
            <div className="span-2"><dt>ATTENDEE</dt><dd>{ticket.name}</dd></div>
            <div><dt>DATE</dt><dd>{formatDate(event.startsAt)}</dd></div>
            <div><dt>TIME</dt><dd>{formatTime(event.startsAt)}</dd></div>
            <div className="span-2">
              <dt>VENUE</dt>
              <dd>
                {event.venue} · <a href={mapsUrl(event.venue)} target="_blank" rel="noreferrer">Map</a>
              </dd>
            </div>
          </dl>
        </article>

        <div className="stack-10">
          <a href={ticket.qrDataUrl} download={`ticket-${ticket.ticketCode}.png`} className="btn btn-primary btn-lg">
            <Icon name="download" /> Download PNG
          </a>
          <a href={calendarUrl(event)} target="_blank" rel="noreferrer" className="btn btn-secondary btn-lg">
            <Icon name="calendar" /> Add to calendar
          </a>
        </div>

        <div className="alert alert-info">
          <Icon name="mail" size={20} />
          <div className="alert-body">
            <span>
              Your ticket has also been emailed to you at <strong>{ticket.email}</strong>.
            </span>
            {resend.status === 'sent' && <span className="small">Sent again. It can take a minute to arrive.</span>}
            {resend.status === 'limited' && (
              <span className="small">Just sent. You can resend again in {resend.wait} seconds.</span>
            )}
            {resend.status === 'blocked' && (
              <span className="small">Too many attempts from this network. Try again in a few minutes.</span>
            )}
            {(resend.status === 'idle' || resend.status === 'sending' || resend.status === 'failed') && (
              <span className="small">
                {resend.status === 'failed' ? 'Couldn’t resend just now.' : 'Didn’t get it?'}{' '}
                <button type="button" className="link-btn" onClick={resendEmail} disabled={resend.status === 'sending'}>
                  Resend email
                </button>
              </span>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
