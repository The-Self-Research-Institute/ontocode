import { authHeaders } from '../utils/authHeaders';

export const SHARE_PROJECT_PARAM = 'graphProject';
export const SHARE_CODE_PARAM = 'graphCode';

const graphViewsUrl = (apiBaseUrl: string, projectId: string) =>
  `${apiBaseUrl}/api/ontology/${encodeURIComponent(projectId)}/graph-views`;

export function buildShareLink(baseUrl: string, projectId: string, shareCode: string): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set(SHARE_PROJECT_PARAM, projectId);
  url.searchParams.set(SHARE_CODE_PARAM, shareCode);
  return url.toString();
}

export type SavedShareLink = { shareCode: string; link: string | null };

export async function saveSharedView(apiBaseUrl: string, projectId: string, authToken: string | null, state: unknown): Promise<SavedShareLink> {
  const response = await fetch(graphViewsUrl(apiBaseUrl, projectId), {
    method: 'POST',
    headers: authHeaders(authToken),
    body: JSON.stringify({ state })
  });
  if (!response.ok) throw new Error(`Saving shared graph view failed: ${response.status}`);
  const data = await response.json();
  if (typeof data?.shareCode !== 'string' || !data.shareCode) throw new Error('Saving shared graph view returned no code');
  return { shareCode: data.shareCode, link: typeof data.link === 'string' && /^https?:\/\//i.test(data.link) ? data.link : null };
}

export async function loadSharedView<T = unknown>(apiBaseUrl: string, projectId: string, authToken: string | null, shareCode: string): Promise<T | null> {
  try {
    const response = await fetch(`${graphViewsUrl(apiBaseUrl, projectId)}/${encodeURIComponent(shareCode)}`, {
      headers: authHeaders(authToken)
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.state && typeof data.state === 'object' ? (data.state as T) : null;
  } catch {
    return null;
  }
}
