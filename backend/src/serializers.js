// Map database rows (snake_case) to API responses (camelCase).

export function toEvent(row) {
  const registered = row.registered ?? 0;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    venue: row.venue,
    startsAt: row.starts_at,
    capacity: row.capacity,
    registered,
    seatsLeft: Math.max(row.capacity - registered, 0),
  };
}

export function toAdminEvent(row) {
  return {
    ...toEvent(row),
    checkedIn: row.checked_in ?? 0,
    emailsFailed: row.emails_failed ?? 0,
    emailsPending: row.emails_pending ?? 0,
  };
}

export function toAttendee(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    ticketCode: row.ticket_code,
    registeredAt: row.created_at,
    checkedInAt: row.checked_in_at,
    emailStatus: row.email_status,
    emailError: row.email_error,
  };
}
