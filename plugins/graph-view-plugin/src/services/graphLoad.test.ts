import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphDataFetchService } from './GraphDataFetchService';
import { fetchGraphJson, graphLoadNotice, GraphLoadRunner, LONGEST_REQUEST_MS } from './graphLoad';

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const cls = (id: string, parents: string[] = []) => ({ id: `http://ex/${id}`, label: id, subClassOf: parents.map(p => `http://ex/${p}`) });

describe('graph loading', () => {
  let calls: string[];
  let answer: (url: string) => Response | Promise<Response>;

  beforeEach(() => {
    calls = [];
    answer = url => url.includes('/classes/all/')
      ? reply(200, { success: true, classes: [cls('A'), cls('B', ['A'])], total: 2, truncated: false })
      : reply(200, { success: true, data: [] });
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      calls.push(url);
      return new Promise<Response>((resolve, reject) => {
        const stop = () => reject(new DOMException('aborted', 'AbortError'));
        if (init.signal?.aborted) return stop();
        init.signal?.addEventListener('abort', stop);
        Promise.resolve(answer(url)).then(resolve, reject);
      });
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const load = (signal?: AbortSignal, draft = false) =>
    createGraphDataFetchService('http://api', 'proj', 't', draft, signal).fetchGraphData();

  it('loads everything with six requests and no notice', async () => {
    const graph = await load();

    expect(calls).toHaveLength(6);
    expect(graph.nodes.map(n => n.label)).toEqual(expect.arrayContaining(['A', 'B', 'Thing']));
    expect(graph.edges.some(e => e.from === 'http://ex/B' && e.to === 'http://ex/A')).toBe(true);
    expect(graphLoadNotice(graph.summary)).toBeNull();
  });

  it('sends the draft setting with every request', async () => {
    await load(undefined, true);

    expect(calls.every(url => /[?&]draft=true$/.test(url))).toBe(true);
  });

  it('never asks class by class when the class list fails', async () => {
    answer = url => url.includes('/classes/') ? reply(503, { success: false }) : reply(200, { success: true, data: [] });

    await expect(load()).rejects.toThrow('The graph could not be loaded.');
    expect(calls).toHaveLength(6);
    expect(calls.filter(url => url.includes('/classes/'))).toHaveLength(1);
  });

  it('says in plain words that the connection is gone', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'));

    await expect(load()).rejects.toThrow('No connection to the server. Check your internet connection.');
  });

  it('says how many classes are missing', async () => {
    answer = url => url.includes('/classes/all/')
      ? reply(200, { success: true, classes: [cls('A')], total: 46412, truncated: true })
      : reply(200, { success: true, data: [] });

    expect(graphLoadNotice((await load()).summary)).toBe('Loaded 1 of 46,412 classes.');
  });

  it('leaves the count to the toolbar when classes are opened branch by branch', () => {
    const summary = { classesShown: 159, classesTotal: 47896, cutShort: [], failed: [], onDemand: true };

    expect(graphLoadNotice(summary)).toBeNull();
    expect(graphLoadNotice({ ...summary, failed: ['individuals'] })).toBe('Could not load: individuals.');
  });

  it('names the parts that failed or were still being prepared', async () => {
    answer = url => {
      if (url.includes('/individuals/')) return reply(503, { success: false });
      if (url.includes('/datatypes/')) return reply(200, { success: true, warming: true, data: [] });
      return url.includes('/classes/all/') ? reply(200, { success: true, classes: [cls('A')], total: 1 }) : reply(200, { success: true, data: [] });
    };

    expect(graphLoadNotice((await load()).summary)).toBe('Could not load: individuals, datatypes.');
  });

  it('reports a cut-short part with its total', async () => {
    answer = url => {
      if (url.includes('/individuals/')) return reply(200, { success: true, data: [{ iri: 'http://ex/i', label: 'i' }], total: 12000 });
      return url.includes('/classes/all/') ? reply(200, { success: true, classes: [cls('A')], total: 1 }) : reply(200, { success: true, data: [] });
    };

    expect(graphLoadNotice((await load()).summary)).toBe('Loaded 1 of 12,000 individuals.');
  });

  it('waits and retries twice when the server is busy, then gives a clear message', async () => {
    vi.useFakeTimers();
    answer = () => reply(429, { busy: true }, { 'Retry-After': '3' });
    const result = expect(fetchGraphJson('http://api/x', {})).rejects.toThrow('The server is busy. Try again in a moment.');

    await vi.advanceTimersByTimeAsync(2900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    await result;
    expect(calls).toHaveLength(3);
  });

  it('stops waiting when the graph closes', async () => {
    vi.useFakeTimers();
    answer = () => reply(429, { busy: true }, { 'Retry-After': '9' });
    const controller = new AbortController();
    const result = expect(fetchGraphJson('http://api/x', {}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(100);

    controller.abort();

    await result;
    await vi.advanceTimersByTimeAsync(20000);
    expect(calls).toHaveLength(1);
  });

  it('gives up with a clear message when the server never answers', async () => {
    vi.useFakeTimers();
    answer = () => new Promise<Response>(() => undefined);
    const outcome = vi.fn();
    void fetchGraphJson('http://api/x', {}).catch(error => outcome(error.message));

    await vi.advanceTimersByTimeAsync(LONGEST_REQUEST_MS - 1);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(outcome).toHaveBeenCalledWith('The server took too long to answer.');
    expect(calls).toHaveLength(1);
  });

  it('gives up when an answer starts but never ends', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => ({
      ok: true, status: 200, headers: new Headers(),
      json: () => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    }));
    const result = expect(fetchGraphJson('http://api/x', {})).rejects.toThrow('The server took too long to answer.');

    await vi.advanceTimersByTimeAsync(LONGEST_REQUEST_MS);

    await result;
  });

  it('leaves no timer behind after an answer', async () => {
    vi.useFakeTimers();
    await fetchGraphJson('http://api/x', {});

    expect(vi.getTimerCount()).toBe(0);
  });

  it('explains missing access without retrying', async () => {
    answer = () => reply(403, {});

    await expect(fetchGraphJson('http://api/x', {})).rejects.toThrow('You do not have access to this ontology.');
    expect(calls).toHaveLength(1);
  });

  it('cancels every request when the graph closes', async () => {
    answer = () => new Promise<Response>(() => undefined);
    const controller = new AbortController();
    const result = expect(load(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });

    controller.abort();

    await result;
    expect(calls).toHaveLength(6);
  });
});

describe('GraphLoadRunner', () => {
  const deferred = () => {
    let done: () => void = () => undefined;
    const promise = new Promise<void>(resolve => { done = resolve; });
    return { promise, done };
  };

  it('runs one load at a time and only the newest waiting one afterwards', async () => {
    const runner = new GraphLoadRunner();
    const first = deferred();
    const order: string[] = [];
    const running = runner.run(async () => { order.push('first'); await first.promise; });
    await runner.run(async () => { order.push('second'); });
    await runner.run(async () => { order.push('third'); });
    expect(order).toEqual(['first']);

    first.done();
    await running;

    expect(order).toEqual(['first', 'third']);
  });

  it('lets a new project load at once after cancelling the old one', async () => {
    const runner = new GraphLoadRunner();
    const first = deferred();
    const signals: AbortSignal[] = [];
    const old = runner.run(async signal => { signals.push(signal); await first.promise; });
    await runner.run(async () => { throw new Error('must not run'); });

    runner.cancel();
    await runner.run(async signal => { signals.push(signal); });
    first.done();
    await old;

    expect(signals.map(s => s.aborted)).toEqual([true, false]);
  });

  it('starts again at once when asked, even though the load before it hangs', async () => {
    const runner = new GraphLoadRunner();
    const signals: AbortSignal[] = [];
    void runner.run(async signal => { signals.push(signal); await new Promise(() => undefined); });
    void runner.run(async () => { throw new Error('must not run'); });

    await runner.restart(async signal => { signals.push(signal); });

    expect(signals.map(s => s.aborted)).toEqual([true, false]);
  });

  it('still cancels late work after the main load finished', async () => {
    const runner = new GraphLoadRunner();
    let seen: AbortSignal | undefined;
    await runner.run(async signal => { seen = signal; });
    expect(seen?.aborted).toBe(false);

    runner.cancel();

    expect(seen?.aborted).toBe(true);
  });
});
