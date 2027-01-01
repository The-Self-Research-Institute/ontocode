export const GRAPH_LIST_LIMIT = 10000;
const MAX_BUSY_RETRIES = 2;
const MAX_BUSY_WAIT_SECONDS = 10;
export const LONGEST_REQUEST_MS = 330_000;

export type GraphPart = 'individuals' | 'object properties' | 'data properties' | 'annotation properties' | 'datatypes';

export interface GraphLoadSummary {
  classesShown: number;
  classesTotal: number;
  cutShort: Array<{ part: GraphPart; shown: number; total: number | null }>;
  failed: GraphPart[];
  onDemand?: boolean;
}

export class GraphLoadError extends Error {}

export const isAbort = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError';

export const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const stop = () => {
    clearTimeout(timer);
    reject(new DOMException('The load was cancelled', 'AbortError'));
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', stop);
    resolve();
  }, ms);
  if (signal?.aborted) stop();
  else signal?.addEventListener('abort', stop, { once: true });
});

function failureMessage(status: number): string {
  if (status === 401) return 'Your session has ended. Sign in again to see the graph.';
  if (status === 403) return 'You do not have access to this ontology.';
  if (status === 429) return 'The server is busy. Try again in a moment.';
  return 'The graph could not be loaded.';
}

async function inTime<T>(work: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  let isLate = false;
  const timer = setTimeout(() => {
    isLate = true;
    stop();
  }, LONGEST_REQUEST_MS);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  try {
    return await work(controller.signal);
  } catch (error) {
    if (isLate && !signal?.aborted) throw new GraphLoadError('The server took too long to answer.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

export async function fetchGraphBody<T = any>(url: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const { response, body } = await inTime(async limited => {
      const answer = await fetch(url, { ...init, signal: limited }).catch(error => {
        throw isAbort(error) ? error : new GraphLoadError('No connection to the server. Check your internet connection.');
      });
      return { response: answer, body: answer.ok ? await answer.json() : null };
    }, signal);
    if (response.status === 429 && attempt < MAX_BUSY_RETRIES) {
      const asked = Number(response.headers.get('Retry-After')) || 1;
      await pause(Math.min(MAX_BUSY_WAIT_SECONDS, Math.max(1, asked)) * 1000, signal);
      continue;
    }
    if (!response.ok) throw new GraphLoadError(failureMessage(response.status));
    if (body?.warming) throw new GraphLoadError('The ontology is still being prepared. Try again in a moment.');
    if (!body || body.success === false) throw new GraphLoadError(failureMessage(500));
    return body;
  }
}

export async function fetchGraphJson(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<any> {
  const body = await fetchGraphBody(url, { headers }, signal);
  if (body.success !== true) throw new GraphLoadError(failureMessage(500));
  return body;
}

export const count = (value: number) => value.toLocaleString('en-US');

export function graphLoadNotice(summary: GraphLoadSummary | null | undefined): string | null {
  if (!summary) return null;
  const lines: string[] = [];
  if (!summary.onDemand && summary.classesTotal > summary.classesShown) {
    lines.push(`Loaded ${count(summary.classesShown)} of ${count(summary.classesTotal)} classes.`);
  }
  for (const { part, shown, total } of summary.cutShort) {
    lines.push(total === null
      ? `Loaded only the first ${count(shown)} ${part}.`
      : `Loaded ${count(shown)} of ${count(total)} ${part}.`);
  }
  if (summary.failed.length > 0) lines.push(`Could not load: ${summary.failed.join(', ')}.`);
  return lines.length > 0 ? lines.join(' ') : null;
}

type GraphLoad = (signal: AbortSignal) => Promise<void>;

export class GraphLoadRunner {
  private controller: AbortController | null = null;
  private busy = false;
  private next: GraphLoad | null = null;

  async run(load: GraphLoad): Promise<void> {
    if (this.busy) {
      this.next = load;
      return;
    }
    let current: GraphLoad | null = load;
    while (current) {
      this.controller?.abort();
      const controller = new AbortController();
      this.controller = controller;
      this.busy = true;
      this.next = null;
      try {
        await current(controller.signal);
      } finally {
        if (this.controller === controller) this.busy = false;
      }
      if (this.controller !== controller) return;
      current = this.next;
    }
  }

  restart(load: GraphLoad): Promise<void> {
    this.cancel();
    return this.run(load);
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = null;
    this.busy = false;
    this.next = null;
  }
}
