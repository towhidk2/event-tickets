// Counts failed lookups per client IP in a fixed window, and refuses further
// lookups from that IP once it has used them up.
//
// Only misses count, so attendees opening their own ticket are never limited;
// someone guessing codes runs out after a handful of tries.
//
// The count is kept in memory, so each backend replica has its own: with N
// replicas a client gets at most N times the limit. That is still nowhere near
// enough to guess an 8-character code (31^8 possibilities).
const SWEEP_ABOVE = 10_000;

export function createMissLimiter({ max, windowSeconds, now = () => Date.now() }) {
  const clients = new Map(); // ip -> { misses, resetAt }

  function sweep(time) {
    for (const [ip, entry] of clients) if (entry.resetAt <= time) clients.delete(ip);
  }

  function entryFor(ip) {
    const time = now();
    let entry = clients.get(ip);
    if (!entry || entry.resetAt <= time) {
      if (clients.size >= SWEEP_ABOVE) sweep(time);
      entry = { misses: 0, resetAt: time + windowSeconds * 1000 };
      clients.set(ip, entry);
    }
    return entry;
  }

  return {
    // Express middleware: answers 429 once this client is out of misses.
    guard(req, res, next) {
      const entry = entryFor(req.ip);
      if (entry.misses < max) return next();
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now()) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      req.log?.warn({ ip: req.ip }, 'ticket lookup rate limit hit');
      res.status(429).json({ error: 'too_many_attempts', retryAfterSeconds });
    },
    miss(req) {
      entryFor(req.ip).misses += 1;
    },
    reset() {
      clients.clear();
    },
  };
}
