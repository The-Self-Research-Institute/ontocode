const windowMs = 60 * 60 * 1000;
const limit = 30;
const globalLimit = 600;

function isUUID(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function initializeEditQuota(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS demo_edit_quota (
      visitor_id uuid NOT NULL,
      operation_id uuid NOT NULL,
      fingerprint text NOT NULL,
      reserved_at bigint NOT NULL,
      PRIMARY KEY (visitor_id, operation_id)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS demo_edit_quota_reserved_at ON demo_edit_quota (reserved_at)');
}

export async function reserveEdit(pool, visitorId, operationId, fingerprint, now = Date.now()) {
  if (!isUUID(visitorId) || !isUUID(operationId) ||
      !/^[0-9a-f]{64}$/.test(fingerprint) || !Number.isSafeInteger(now) || now < 0) {
    throw new TypeError('Invalid edit quota reservation.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [187944676, 1]);
    await client.query('DELETE FROM demo_edit_quota WHERE reserved_at <= $1', [now - windowMs]);
    const previous = await client.query(
      'SELECT fingerprint FROM demo_edit_quota WHERE visitor_id = $1 AND operation_id = $2',
      [visitorId, operationId],
    );
    if (previous.rowCount) {
      if (previous.rows[0].fingerprint !== fingerprint) {
        await client.query('COMMIT');
        return { status: 'conflict' };
      }
      await client.query('COMMIT');
      return { status: 'duplicate' };
    }

    const usage = await client.query(
      `SELECT count(*)::int AS global_count, min(reserved_at) AS global_oldest,
              count(*) FILTER (WHERE visitor_id = $1)::int AS visitor_count,
              min(reserved_at) FILTER (WHERE visitor_id = $1) AS visitor_oldest
       FROM demo_edit_quota`,
      [visitorId],
    );
    const row = usage.rows[0];
    if (row.visitor_count >= limit || row.global_count >= globalLimit) {
      const visitorUntil = row.visitor_count >= limit ? Number(row.visitor_oldest) + windowMs : now;
      const globalUntil = row.global_count >= globalLimit ? Number(row.global_oldest) + windowMs : now;
      const retryAfterSeconds = Math.max(1, Math.ceil((Math.max(visitorUntil, globalUntil) - now) / 1000));
      await client.query('COMMIT');
      return { status: row.visitor_count >= limit ? 'limited' : 'busy', retryAfterSeconds };
    }

    await client.query(
      'INSERT INTO demo_edit_quota (visitor_id, operation_id, fingerprint, reserved_at) VALUES ($1, $2, $3, $4)',
      [visitorId, operationId, fingerprint, now],
    );
    await client.query('COMMIT');
    return { status: 'reserved' };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Edit quota transaction and rollback failed.');
    }
    throw error;
  } finally {
    client.release();
  }
}
