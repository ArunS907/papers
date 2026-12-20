const { performance } = require('node:perf_hooks');
const { Types } = require('mongoose');
const { getResearchSubjectId } = require('./identityContext');

// Per-process fixed windows, starting with each user's first request. Separate
// instances keep the two routes independent. Multiple app instances require a
// shared production store with atomic counters before these are global limits.
// 30 searches/minute permits interactive searches; 10 DOI checks/minute permits
// manual entry while bounding upstream work. Failed attempts also consume quota.
function createRateLimiter({ limit, windowMs = 60000, maxEntries = 10000,
  now = () => performance.now() } = {}) {
  for (const value of [limit, windowMs, maxEntries]) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError('Invalid rate limit configuration');
  }
  const entries = new Map();
  return function rateLimit(req, res, next) {
    // Only Passport's authenticated user is authoritative, never request input
    // or raw session fields. No malformed identity gets an anonymous bucket.
    if (!req.session || typeof req.session !== 'object' || Array.isArray(req.session)) {
      return res.status(401).json({ error: 'You must be logged in to do that.' });
    }
    let id;
    try { id = getResearchSubjectId(req); }
    catch { return res.status(401).json({ error: 'You must be logged in to do that.' }); }
    const key = id instanceof Types.ObjectId ? id.toHexString() : id;
    if (typeof key !== 'string' || !/^[a-fA-F0-9]{24}$/.test(key)) {
      return res.status(401).json({ error: 'You must be logged in to do that.' });
    }
    const time = now();
    // Lazy cleanup on each authenticated request; idle state is still bounded.
    // Monotonic time and equal windows keep insertion/expiry order identical.
    for (const [storedKey, entry] of entries) {
      if (entry.expires > time) break;
      entries.delete(storedKey);
    }
    const quotaKey = key.toLowerCase();
    let entry = entries.get(quotaKey);
    const reject = expires => {
      res.set('Retry-After', String(Math.max(1, Math.ceil((expires - time) / 1000))));
      return res.status(429).json({ code: 'RATE_LIMITED', error: 'Too many requests. Please try again later.' });
    };
    if (!entry) {
      // Never evict active quotas: at capacity, new identities wait for the
      // earliest expiry rather than bypassing limits or growing memory.
      if (entries.size >= maxEntries) return reject(entries.values().next().value.expires);
      entry = { count: 0, expires: time + windowMs };
      entries.set(quotaKey, entry);
    }
    if (entry.count >= limit) return reject(entry.expires);
    entry.count++;
    return next();
  };
}

const searchRateLimit = createRateLimiter({ limit: 30 });
const doiRateLimit = createRateLimiter({ limit: 10 });
// Creation's independent 10/minute budget applies only after an unseen DOI is
// established by one read. Existing DOI reuse and DOI-free creation bypass it.
const newDoiRateLimit = createRateLimiter({ limit: 10 });
module.exports = { createRateLimiter, searchRateLimit, doiRateLimit, newDoiRateLimit };
