const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{5,19}$/;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

// Returns { values, errors } where errors maps field name -> message.
export function validateRegistration(body = {}) {
  const values = {
    name: text(body.name),
    email: text(body.email).toLowerCase(),
    phone: text(body.phone),
  };
  const errors = {};
  if (values.name.length < 2 || values.name.length > 100) errors.name = 'Enter your full name';
  if (!EMAIL_RE.test(values.email) || values.email.length > 254) errors.email = 'Enter a full email address, like name@example.com';
  if (!PHONE_RE.test(values.phone)) errors.phone = 'Enter a phone number with country code';
  return { values, errors };
}

export function validateEvent(body = {}) {
  const values = {
    title: text(body.title),
    description: text(body.description),
    venue: text(body.venue),
    startsAt: new Date(body.startsAt),
    capacity: Number(body.capacity),
  };
  const errors = {};
  if (values.title.length < 3 || values.title.length > 200) errors.title = 'Title must be 3–200 characters';
  if (values.description.length > 2000) errors.description = 'Keep the description under 2000 characters';
  if (!values.venue) errors.venue = 'Venue is required';
  if (Number.isNaN(values.startsAt.getTime())) errors.startsAt = 'Pick a date and time';
  if (!Number.isInteger(values.capacity) || values.capacity < 1 || values.capacity > 100000) {
    errors.capacity = 'Capacity must be a whole number above 0';
  }
  return { values, errors };
}

export function isEmpty(obj) {
  return Object.keys(obj).length === 0;
}
