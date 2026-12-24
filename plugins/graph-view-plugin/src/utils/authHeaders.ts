
import { localStorage, isScopedGraphHost } from './hostStorage';
export function authHeaders(token?: string | null): Record<string, string> {
  const current = typeof window === 'undefined' ? null : localStorage.getItem('authToken');
  const resolved = current ?? (isScopedGraphHost() ? null : token);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (resolved && resolved !== 'null' && resolved !== 'undefined') {
    headers['Authorization'] = `Bearer ${resolved}`;
  }
  return headers;
}
