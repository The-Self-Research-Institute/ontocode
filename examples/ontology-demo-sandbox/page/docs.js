const LIFETIME_MS = 30 * 60 * 1000;
const status = document.getElementById('status');
const session = document.getElementById('session');
const reset = document.getElementById('reset');
const cells = [...document.querySelectorAll('.cell[data-tab]')];
let live = null;
let startedAt = 0;
let path = '';
let guestToken;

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
window.addEventListener('message', event => {
  if (frame && event.origin === location.origin && event.source === frame.contentWindow && event.data?.type === 'demo:ready') {
    ready = true;
    status.textContent = '';
    selectTool();
  }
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
  const checkSession = () => {
    const token = localStorage.getItem('authToken');
    if (token && token !== localStorage.getItem('ontocodeDemoGuestToken')) {
      throw Error('Open the demo on its dedicated site to keep your current session.');
    }
  };
  checkSession();
  const response = await fetch(endpoint, { method: 'POST', headers: { 'X-OntoCode-Demo': '1' } });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.token) {
    throw Error(result?.error || (response.status === 429
      ? 'Too many requests. Wait a moment before trying again.'
      : 'The private copy could not start. Try again shortly.'));
  }
  checkSession();
  guestToken = result.token;
  localStorage.setItem('ontocodeDemoGuestToken', guestToken);
  localStorage.removeItem('skipWorkspaceMode');
  localStorage.removeItem('enterpriseDomainBypass');
  localStorage.setItem('deploymentType', 'cloud');
  localStorage.setItem('authToken', result.token);
  discardFrame();
  path = result.path;
  startedAt = Date.now();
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
  }
  document.querySelectorAll('.cell[data-tab] button').forEach(button => { button.disabled = false; });
  reset.disabled = !path;
}

for (const cell of cells) cell.querySelector('button').onclick = () => open(cell, '/try/start');
reset.onclick = () => open(live || cells[1], '/try/reset');

setInterval(() => {
  if (!path) return;
  const left = Math.max(0, LIFETIME_MS - (Date.now() - startedAt));
  if (left === 0) {
    if (localStorage.getItem('authToken') === guestToken) localStorage.removeItem('authToken');
    if (localStorage.getItem('ontocodeDemoGuestToken') === guestToken) localStorage.removeItem('ontocodeDemoGuestToken');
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
