const status = document.getElementById('status');
const session = document.getElementById('session');
const reset = document.getElementById('reset');
const rateLimitDialog = document.getElementById('rate-limit-dialog');
const rateLimitAccount = document.getElementById('rate-limit-account');
const rateLimitTitle = document.getElementById('rate-limit-title');
const rateLimitMessage = document.getElementById('rate-limit-message');
const cells = [...document.querySelectorAll('.cell[data-tab]')];
let live = null;
let expiresAt = 0;
let path = '';
let guestToken;
let storagePrefix = '';

class StartRateLimitError extends Error {
  constructor(sameHost) {
    super('Too many requests. Wait a moment before trying again.');
    this.sameHost = sameHost;
  }
}

document.getElementById('jump').onchange = event => { location.hash = event.target.value; };

function posterOf(cell) { return cell.querySelector('.poster'); }

let frame;
let ready = false;
const pageHeader = document.querySelector('.bar');

// Keep the browsing context attached while moving its visible position between lessons.
function positionFrame() {
  if (!live || !frame) return;
  const stickyHeight = getComputedStyle(pageHeader).position === 'sticky' ? pageHeader.offsetHeight : 0;
  const lessonHeaderHeight = live.querySelector('.top').offsetHeight;
  live.style.setProperty('--lesson-chrome', (stickyHeight + lessonHeaderHeight + 16) + 'px');
  const box = live.querySelector('.editor-slot').getBoundingClientRect();
  Object.assign(frame.style, { left: box.left + scrollX + 'px', top: box.top + scrollY + 'px',
    width: box.width + 'px', height: box.height + 'px' });
}
const layout = new ResizeObserver(positionFrame);
layout.observe(document.body);
layout.observe(pageHeader);
window.addEventListener('resize', positionFrame);

function selectTool() {
  if (ready && live) frame.contentWindow.postMessage({ type: 'demo:open', tool: live.dataset.tab }, location.origin);
}
function showRateLimit(sameHost, editLimit) {
  rateLimitAccount.hidden = !sameHost;
  rateLimitTitle.textContent = editLimit ? 'Playground edit limit reached' : 'Take a short break';
  rateLimitMessage.textContent = editLimit
    ? 'You have used your 30 Playground editing requests for this hour. You can keep exploring or try editing again later.'
    : 'The Playground is busy. Please try again later.';
  if (!rateLimitDialog.open) rateLimitDialog.showModal();
}
window.addEventListener('message', event => {
  if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === 'demo:ready') {
    ready = true;
    status.textContent = '';
    selectTool();
  }
  if (event.data?.type === 'demo:edit-limit') showRateLimit(!!storagePrefix, true);
  if (event.data?.type === 'demo:rate-limit') showRateLimit(!!storagePrefix, false);
});
function unmount(cell) {
  cell.querySelector('.editor-slot')?.remove();
  posterOf(cell).hidden = false;
}
function discardFrame() {
  frame?.remove();
  frame = null;
  ready = false;
}
function mount(cell) {
  if (live) unmount(live);
  live = cell;
  posterOf(cell).hidden = true;
  const slot = document.createElement('div');
  slot.className = 'editor-slot';
  cell.append(slot);
  if (!frame) {
    frame = document.createElement('iframe');
    frame.className = 'demo-editor';
    frame.src = path;
    document.body.append(frame);
  }
  frame.title = cell.querySelector('.top span:last-child').textContent;
  positionFrame();
  selectTool();
}

async function begin(endpoint) {
  status.textContent = 'Preparing your private copy…';
  const configResponse = await fetch('/try/config');
  if (!configResponse.ok) throw Error('The private copy configuration could not be loaded.');
  const config = await configResponse.json();
  if (!((config.editorPrefix === '' && config.storagePrefix === '') ||
      (config.editorPrefix === '/try/editor' && config.storagePrefix === 'ontocode.demo.'))) {
    throw Error('The private copy configuration is invalid.');
  }
  const key = name => config.storagePrefix + name;
  const checkSession = () => {
    const token = localStorage.getItem(key('authToken'));
    if (!config.storagePrefix && token && token !== localStorage.getItem(key('ontocodeDemoGuestToken'))) {
      throw Error('Open the demo on its dedicated site to keep your current session.');
    }
  };
  checkSession();
  const previousGuestToken = localStorage.getItem(key('ontocodeDemoGuestToken'));
  const response = await fetch(endpoint, { method: 'POST', headers: { 'X-OntoCode-Demo': '1' } });
  if (response.status === 429) throw new StartRateLimitError(!!config.editorPrefix);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.token || typeof result.path !== 'string' ||
      !result.path.startsWith(config.editorPrefix + '/projects/') ||
      !Number.isFinite(result.remainingMs) || result.remainingMs <= 0 ||
      result.remainingMs > 30 * 60 * 1000) {
    throw Error(result?.error || 'The private copy could not start. Try again shortly.');
  }
  checkSession();
  if (config.storagePrefix && localStorage.getItem(key('ontocodeDemoGuestToken')) !== previousGuestToken) {
    throw Error('The private copy changed in another tab. Try again.');
  }
  if (config.storagePrefix && previousGuestToken !== result.token) {
    Object.keys(localStorage).filter(name => name.startsWith(config.storagePrefix))
      .forEach(name => localStorage.removeItem(name));
  }
  storagePrefix = config.storagePrefix;
  guestToken = result.token;
  localStorage.setItem(key('ontocodeDemoGuestToken'), guestToken);
  localStorage.removeItem(key('skipWorkspaceMode'));
  localStorage.removeItem(key('enterpriseDomainBypass'));
  localStorage.setItem(key('deploymentType'), 'cloud');
  localStorage.setItem(key('authToken'), result.token);
  discardFrame();
  path = result.path;
  expiresAt = Date.now() + result.remainingMs;
  reset.disabled = false;
  status.textContent = 'Opening your private copy…';
}

async function open(cell, endpoint) {
  const buttons = document.querySelectorAll('.cell button, #reset');
  buttons.forEach(button => { button.disabled = true; });
  try {
    if (!path || endpoint === '/try/reset') await begin(endpoint);
    mount(cell);
  } catch (error) {
    status.textContent = error.message || 'The private copy could not start. Try again shortly.';
    if (error instanceof StartRateLimitError) {
      showRateLimit(error.sameHost, false);
    }
  }
  document.querySelectorAll('.cell[data-tab] button').forEach(button => { button.disabled = false; });
  reset.disabled = !path;
}

for (const cell of cells) cell.querySelector('button').onclick = () => open(cell, '/try/start');
reset.onclick = () => open(live || cells[1], '/try/reset');

setInterval(() => {
  if (!path) return;
  const left = Math.max(0, expiresAt - Date.now());
  if (left === 0) {
    if (localStorage.getItem(storagePrefix + 'ontocodeDemoGuestToken') === guestToken) {
      if (storagePrefix || localStorage.getItem('authToken') === guestToken) localStorage.removeItem(storagePrefix + 'authToken');
      localStorage.removeItem(storagePrefix + 'ontocodeDemoGuestToken');
    }
    guestToken = undefined;
    path = '';
    discardFrame();
    if (live) unmount(live);
    live = null;
    status.textContent = '';
    session.textContent = 'Your private copy ended. Press Try it for a new one.';
    reset.disabled = true;
    return;
  }
  session.textContent = 'Private copy · ' + Math.floor(left / 60000) + ':' + String(Math.floor(left / 1000) % 60).padStart(2, '0') + ' left';
}, 1000);

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.querySelectorAll('.clip video').forEach(v => { v.removeAttribute('autoplay'); v.pause(); });
}
