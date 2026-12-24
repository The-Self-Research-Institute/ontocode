import axios from 'axios';
import { localStorage } from './appStorage';
let current: { jwt: string; profile: any } | undefined;
let pending: { who: string; promise: Promise<any> } | undefined;

export function remember(data: any) {
  const result = data?.data || data;
  if (result?.jwt && result.profile?.userId) current = { jwt: result.jwt, profile: result.profile };
}

export function profileFor(token: string) {
  return current?.jwt === token ? current?.profile : undefined;
}

export function sessionSubjectFor(token: string): string | undefined {
  const id = profileFor(token)?.sessionSubject;
  return typeof id === 'string' && id ? id : undefined;
}

export function forget() {
  current = undefined;
  pending = undefined;
}

function whoIsRenewing() {
  return subject(localStorage.getItem('authToken') || '') || window.sessionStorage.getItem('ontocode.session') || '';
}

export function renew(post: () => Promise<any>) {
  const who = whoIsRenewing();
  if (pending && pending.who === who) return pending.promise;
  const entry: { who: string; promise: Promise<any> } = {
    who,
    promise: post().finally(() => { if (pending === entry) pending = undefined; }),
  };
  pending = entry;
  return entry.promise;
}

export function subject(token: string) {
  try {
    const data = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return data.sid ? data.sub : undefined;
  } catch { return undefined; }
}

export function sessionResponse<T>(url: string, data: T): T {
  if (/^\/api\/(auth\/(login|verify-email|verify|refresh|update-role|signup)|workspaces\/[^/]+\/select)$/.test(url)) remember(data);
  return data;
}

const sessionPath = /^\/api\/auth\/(login|verify-email|verify|refresh|logout|signup)$/;

export function sessionHeaders(config: any, desktop: boolean) {
  if (desktop || !sessionPath.test(config.url || '')) { return; }
  config.headers['X-Session-Client'] = 'web';
  config.withCredentials = true;
  const sub = config.headers['X-Session-Subject'] || subject(localStorage.getItem('authToken') || '') || window.sessionStorage.getItem('ontocode.session');
  if (sub && (config.url === '/api/auth/refresh' || config.url === '/api/auth/logout')) config.headers['X-Session-Subject'] = sub;
}

const pendingTokens = new Map<string, Promise<string>>();

export async function protectSession(config: any, desktop: boolean) {
  sessionHeaders(config, desktop);
  if (desktop || config.method !== 'post' || !sessionPath.test(config.url)) { return; }
  const base = config.baseURL || '';
  let request = pendingTokens.get(base);
  if (!request) {
    request = axios.get('/api/auth/csrf', {
      baseURL: base, withCredentials: true, timeout: 10000, headers: { 'X-Session-Client': 'web' },
    }).then(({ data }) => {
      if (typeof data?.token !== 'string' || !data.token) { throw new Error('Could not verify this session. Try again.'); }
      return data.token as string;
    }).finally(() => pendingTokens.delete(base));
    pendingTokens.set(base, request);
  }
  config.headers['X-Ontocode-CSRF'] = await request;
}
