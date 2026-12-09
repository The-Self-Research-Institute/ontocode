import { demoPrefix } from '../config/demoPrefix';
import { isDemoBuild } from '../config/deploymentConfig';

let installed = false;

export function installDemoQuotaNotice(): void {
  if (installed || !isDemoBuild()) { return; }
  installed = true;
  const apiPrefix = `${window.location.origin}${demoPrefix}/api/`;
  const isEditRequest = (url: string, method: string) =>
    new URL(url, window.location.href).href.startsWith(apiPrefix) &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
  const notify = (url: string, status: number, editMarker: string | null, busyMarker: string | null) => {
    if (url.startsWith(apiPrefix) && status === 429 && (editMarker === '1' || busyMarker === '1')) {
      window.parent.postMessage({ type: editMarker === '1' ? 'demo:edit-limit' : 'demo:rate-limit' }, window.location.origin);
    }
  };
  const originalFetch = window.fetch;
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = request?.url ?? String(input);
    const method = init?.method ?? request?.method ?? 'GET';
    let options = init;
    if (isEditRequest(url, method)) {
      const headers = new Headers(init?.headers ?? request?.headers);
      if (!headers.has('X-Demo-Operation-Id')) {
        headers.set('X-Demo-Operation-Id', crypto.randomUUID());
      }
      options = { ...init, headers };
    }
    const response = await originalFetch(input, options);
    notify(response.url, response.status, response.headers.get('X-OntoCode-Demo-Edit-Limit'),
      response.headers.get('X-OntoCode-Demo-Busy'));
    return response;
  };
  const requests = new WeakMap<XMLHttpRequest, { eligible: boolean; hasId: boolean }>();
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (
    method: string, url: string | URL, async = true, username?: string | null, password?: string | null,
  ) {
    requests.set(this, { eligible: isEditRequest(String(url), method), hasId: false });
    return originalOpen.call(this, method, url, async, username, password);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    const request = requests.get(this);
    if (request && name.toLowerCase() === 'x-demo-operation-id') { request.hasId = true; }
    return originalSetHeader.call(this, name, value);
  };
  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    const request = requests.get(this);
    if (request?.eligible && !request.hasId) {
      originalSetHeader.call(this, 'X-Demo-Operation-Id', crypto.randomUUID());
    }
    this.addEventListener('loadend', () => {
      notify(this.responseURL, this.status, this.getResponseHeader('X-OntoCode-Demo-Edit-Limit'),
        this.getResponseHeader('X-OntoCode-Demo-Busy'));
    }, { once: true });
    return originalSend.call(this, body);
  };
}
