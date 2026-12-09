import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { initializeEditQuota, reserveEdit } from './edit-quota.mjs';

const connectionString = process.env.TEST_QUOTA_POSTGRES_URL;
const fingerprint = 'a'.repeat(64);

test('rejects invalid reservation identifiers before accessing the database', async () => {
  await assert.rejects(reserveEdit(null, 'bad', randomUUID(), fingerprint), TypeError);
  await assert.rejects(reserveEdit(null, randomUUID(), randomUUID(), 'bad'), TypeError);
});

test('persists and atomically enforces a rolling limit with retry protection',
  { skip: !connectionString && 'Set TEST_QUOTA_POSTGRES_URL to a disposable PostgreSQL database' },
  async t => {
    let pool = new pg.Pool({ connectionString, max: 40 });
    t.after(async () => pool.end());
    await initializeEditQuota(pool);
    const visitor = randomUUID();
    const otherVisitor = randomUUID();
    const operations = Array.from({ length: 31 }, () => randomUUID());
    const now = 1_000_000_000;
    const results = await Promise.all(operations.map(id => reserveEdit(pool, visitor, id, fingerprint, now)));
    assert.equal(results.filter(result => result.status === 'reserved').length, 30);
    assert.deepEqual(results.filter(result => result.status === 'limited'), [
      { status: 'limited', retryAfterSeconds: 3600 },
    ]);

    const reservedId = operations[results.findIndex(result => result.status === 'reserved')];
    assert.deepEqual(await reserveEdit(pool, visitor, reservedId, fingerprint, now), { status: 'duplicate' });
    assert.deepEqual(await reserveEdit(pool, visitor, reservedId, 'b'.repeat(64), now), { status: 'conflict' });
    assert.deepEqual(await reserveEdit(pool, otherVisitor, randomUUID(), fingerprint, now), { status: 'reserved' });

    const concurrentVisitor = randomUUID();
    const retryId = randomUUID();
    const retries = await Promise.all(Array.from({ length: 10 },
      () => reserveEdit(pool, concurrentVisitor, retryId, fingerprint, now)));
    assert.equal(retries.filter(result => result.status === 'reserved').length, 1);
    assert.equal(retries.filter(result => result.status === 'duplicate').length, 9);

    await pool.end();
    pool = new pg.Pool({ connectionString });
    assert.deepEqual(await reserveEdit(pool, visitor, randomUUID(), fingerprint, now + 3_599_999),
      { status: 'limited', retryAfterSeconds: 1 });
    assert.deepEqual(await reserveEdit(pool, visitor, randomUUID(), fingerprint, now + 3_600_000),
      { status: 'reserved' });

    const later = now + 7_200_000;
    assert.deepEqual(await reserveEdit(pool, randomUUID(), randomUUID(), fingerprint, later), { status: 'reserved' });
    await pool.query(
      `INSERT INTO demo_edit_quota (visitor_id, operation_id, fingerprint, reserved_at)
       SELECT md5('global-visitor-' || i)::uuid, md5('global-operation-' || i)::uuid, $1, $2
       FROM generate_series(1, 599) AS i`,
      [fingerprint, later],
    );
    assert.deepEqual(await reserveEdit(pool, randomUUID(), randomUUID(), fingerprint, later),
      { status: 'busy', retryAfterSeconds: 3600 });
  });
