import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRequestBody, describeResult } from './paused/paused.js';

test('a saved submission is confirmed and offers to add an email only when none was given', () => {
  assert.deepEqual(describeResult(201, { status: 'saved', canAddEmail: false }),
    { kind: 'ok', text: 'Thanks, you are on the list.', canAddEmail: false });
  const noEmail = describeResult(201, { status: 'saved', canAddEmail: true });
  assert.equal(noEmail.kind, 'ok');
  assert.equal(noEmail.canAddEmail, true);
  assert.match(noEmail.text, /add an email/);
});

test('a repeat submission says it was already submitted, without error styling', () => {
  const result = describeResult(200, { status: 'already', canAddEmail: false });
  assert.equal(result.kind, 'info');
  assert.match(result.text, /already submitted/);
});

test('each error code gets its own plain message', () => {
  assert.match(describeResult(400, { error: 'invalid_email' }).text, /email does not look right/);
  assert.match(describeResult(400, { error: 'invalid_note' }).text, /280/);
  assert.match(describeResult(400, { error: 'consent_required' }).text, /tick the box/);
  assert.equal(describeResult(429, { error: 'rate_limited' }).kind, 'warn');
  assert.match(describeResult(503, { error: 'list_full' }).text, /list is full/);
  assert.match(describeResult(403, { error: 'forbidden' }).text, /Reload/);
});

test('network failures and unknown answers show the generic retry message', () => {
  assert.match(describeResult(0, {}).text, /try again in a moment/);
  assert.match(describeResult(500, { error: 'surprise' }).text, /try again in a moment/);
  assert.match(describeResult(201, {}).text, /try again in a moment/);
});

test('the request omits empty fields and trims the rest', () => {
  assert.deepEqual(buildRequestBody({ email: '  ', note: '', consent: true, website: '' }),
    { consent: true, website: '' });
  assert.deepEqual(buildRequestBody({ email: ' a@x.org ', note: ' hi ', consent: true, website: '' }),
    { consent: true, website: '', email: 'a@x.org', note: 'hi' });
});

test('consent is false unless it is exactly true', () => {
  assert.equal(buildRequestBody({ consent: 'yes' }).consent, false);
  assert.equal(buildRequestBody({}).consent, false);
});
