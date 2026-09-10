export class RateLimitRepository {
  constructor(db) {
    this.db = db;
  }

  consume(key, limit, windowSeconds, nowMs = Date.now()) {
    const windowMs = windowSeconds * 1000;
    const windowStart = Math.floor(nowMs / windowMs) * windowMs;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const current = this.db.prepare(
        "SELECT window_start, count FROM rate_limits WHERE key = ?"
      ).get(key);
      let count;
      if (!current || current.window_start !== windowStart) {
        count = 1;
        this.db.prepare(
          "INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) " +
          "ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1"
        ).run(key, windowStart);
      } else {
        count = current.count + 1;
        this.db.prepare("UPDATE rate_limits SET count = ? WHERE key = ?").run(count, key);
      }
      this.db.exec("COMMIT");
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetAt: windowStart + windowMs
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

