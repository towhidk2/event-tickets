const toDate = (value) => (value instanceof Date ? value : new Date(value));

export const formatDate = (value) =>
  toDate(value).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const formatLongDate = (value) =>
  toDate(value).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const formatTime = (value) => toDate(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const formatDateTime = (value) => `${formatDate(value)} · ${formatTime(value)}`;

export const monthShort = (value) => toDate(value).toLocaleDateString('en', { month: 'short' }).toUpperCase();
export const dayOfMonth = (value) => String(toDate(value).getDate()).padStart(2, '0');

export const mapsUrl = (venue) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue)}`;

// Google Calendar link; events have no end time in the data model, so assume 2 hours.
export function calendarUrl(event) {
  const start = toDate(event.startsAt);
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

// Value for <input type="datetime-local"> in the browser's timezone.
export function toLocalInputValue(value) {
  const d = toDate(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
