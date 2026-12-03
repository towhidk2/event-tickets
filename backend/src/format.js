import { config } from './config.js';

export function formatEventDate(date) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: config.displayTimezone,
  }).format(date);
}

export function formatEventTime(date) {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: config.displayTimezone,
    timeZoneName: 'short',
  }).format(date);
}

// "towhid@gmail.com" -> "to***@gmail.com". Enough for the owner to recognise
// the address, without giving it away to anyone else who has the ticket link.
export function maskEmail(email) {
  const at = String(email).lastIndexOf('@');
  if (at < 1) return '***';
  const local = email.slice(0, at);
  const visible = local.length > 3 ? 2 : 1;
  return `${local.slice(0, visible)}***${email.slice(at)}`;
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function mapsUrl(venue) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue)}`;
}

// Google Calendar "add event" link. The data model has no end time, so we assume 2 hours.
export function calendarUrl(event) {
  const start = new Date(event.starts_at);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    location: event.venue,
    details: event.description || '',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
