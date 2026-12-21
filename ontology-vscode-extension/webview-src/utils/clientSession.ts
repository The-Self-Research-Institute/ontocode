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

export function sessionHeaders(config: any, desktop: boolean) {
  if (desktop || !/^\/api\/auth\/(login|verify-email|verify|refresh|logout|signup)$/.test(config.url || '')) return;
  config.headers['X-Session-Client'] = 'web';
  config.withCredentials = true;
  const sub = config.headers['X-Session-Subject'] || subject(localStorage.getItem('authToken') || '') || window.sessionStorage.getItem('ontocode.session');
  if (sub && (config.url === '/api/auth/refresh' || config.url === '/api/auth/logout')) config.headers['X-Session-Subject'] = sub;
}
