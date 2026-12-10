const GUARD = { 'X-Ontocode-Playground': '1' };

const MESSAGES = {
  invalid_email: 'That email does not look right. Check it and try again.',
  invalid_note: 'Your note is too long. Please keep it under 280 characters.',
  consent_required: 'Please tick the box to continue.',
  rate_limited: 'Too many tries from your network today. Please try again tomorrow.',
  list_full: 'The list is full right now. Please try again later.',
  unavailable: 'We could not save that. Please try again in a moment.',
  forbidden: 'This page could not be verified. Reload the page and try again.',
};

const ADD_EMAIL = ' You can still add an email below if you want us to write to you.';

export function buildRequestBody({ email = '', note = '', consent = false, website = '' }) {
  const body = { consent: consent === true, website };
  if (email.trim()) body.email = email.trim();
  if (note.trim()) body.note = note.trim();
  return body;
}

export function describeResult(status, body = {}) {
  if (status === 201 && body.status === 'saved') {
    return {
      kind: 'ok',
      text: 'Thanks, you are on the list.' + (body.canAddEmail ? ADD_EMAIL : ''),
      canAddEmail: body.canAddEmail === true,
    };
  }
  if (status === 200 && body.status === 'already') {
    return {
      kind: 'info',
      text: 'You already submitted. Thanks, there is nothing more to do.' + (body.canAddEmail ? ADD_EMAIL : ''),
      canAddEmail: body.canAddEmail === true,
    };
  }
  const known = MESSAGES[body.error];
  if (known) {
    return { kind: status === 429 || body.error === 'list_full' ? 'warn' : 'error', text: known, canAddEmail: true };
  }
  return { kind: 'error', text: MESSAGES.unavailable, canAddEmail: true };
}

async function post(path, payload) {
  const headers = { ...GUARD };
  if (payload) headers['Content-Type'] = 'application/json';
  return fetch(path, {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: payload ? JSON.stringify(payload) : undefined,
    keepalive: !payload,
  });
}

export function init(doc) {
  const form = doc.getElementById('interest');
  const status = doc.getElementById('status');
  const submit = doc.getElementById('submit');
  const email = doc.getElementById('email');
  const consent = doc.getElementById('consent');

  post('/api/playground/visit').catch(() => {});

  function show(kind, text) {
    status.className = kind;
    status.textContent = text;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!consent.checked) {
      show('error', MESSAGES.consent_required);
      consent.focus();
      return;
    }
    if (email.value.trim() && !email.checkValidity()) {
      show('error', MESSAGES.invalid_email);
      email.focus();
      return;
    }
    submit.disabled = true;
    show('info', 'Saving…');
    let result;
    try {
      const response = await post('/api/playground/interest', buildRequestBody({
        email: email.value,
        note: doc.getElementById('note').value,
        consent: consent.checked,
        website: doc.getElementById('website').value,
      }));
      const body = await response.json().catch(() => ({}));
      result = describeResult(response.status, body);
    } catch {
      result = describeResult(0, {});
    }
    show(result.kind, result.text);
    if (result.kind === 'ok' || result.kind === 'info') {
      doc.getElementById('note-field').hidden = true;
      email.value = '';
      doc.getElementById('email-field').hidden = !result.canAddEmail;
      submit.textContent = 'Add my email';
      submit.hidden = !result.canAddEmail;
      consent.closest('label').hidden = true;
      doc.getElementById('consent-text').hidden = !result.canAddEmail;
      consent.checked = true;
    }
    submit.disabled = false;
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => init(document));
  } else {
    init(document);
  }
}
