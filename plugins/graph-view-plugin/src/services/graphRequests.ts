import { authHeaders } from '../utils/authHeaders';
import { fetchGraphBody, fetchGraphJson } from './graphLoad';

export class GraphTooLargeError extends Error {}

export class GraphRequests {
  constructor(
    private readonly apiBaseUrl: string,
    private readonly projectId: string,
    private readonly token: string | null,
    private readonly draft: boolean,
    private readonly signal?: AbortSignal
  ) {}

  private url(path: string, params: Record<string, string>): string {
    const query = new URLSearchParams({ ...params, ...(this.draft ? { draft: 'true' } : {}) }).toString();
    return `${this.apiBaseUrl}/api/ontology/${path}${query ? `?${query}` : ''}`;
  }

  private async ask<T>(part: string, init: RequestInit, params: Record<string, string>, signal = this.signal): Promise<T> {
    const body = await fetchGraphBody(this.url(`graph/${encodeURIComponent(this.projectId)}/${part}`, params), init, signal);
    if (body.tooLarge === true) throw new GraphTooLargeError('This ontology is too large to open class by class.');
    return body as T;
  }

  get<T>(part: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<T> {
    return this.ask(part, { headers: authHeaders(this.token) }, params, signal);
  }

  post<T>(part: string, body: unknown, signal?: AbortSignal): Promise<T> {
    return this.ask(part, { method: 'POST', headers: authHeaders(this.token), body: JSON.stringify(body) }, {}, signal);
  }

  search(params: Record<string, string>): Promise<any> {
    return fetchGraphJson(this.url(`search/${encodeURIComponent(this.projectId)}`, params), authHeaders(this.token), this.signal);
  }
}
