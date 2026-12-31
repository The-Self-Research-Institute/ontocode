import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_LOAD_LIMIT, THING } from './graphBranches';
import { useBranchLoading, type GraphData } from './useBranchLoading';

type Loading = ReturnType<typeof useBranchLoading>;
interface Waiting { path: string; reply: (body: unknown) => void }

let waiting: Waiting[];
let published: GraphData[];
let loading: Loading;

const settle = () => new Promise(resolve => setTimeout(resolve, 5));
const signal = () => new AbortController().signal;
const last = () => published[published.length - 1];
const names = (graph: GraphData) => graph.nodes.map(node => node.id);

async function answer(part: string, body: (path: string) => unknown): Promise<void> {
  const [found] = waiting.filter(({ path }) => path.includes(part));
  expect(found, `a request for ${part}`).toBeDefined();
  waiting.splice(waiting.indexOf(found), 1);
  found.reply(body(found.path));
  await settle();
}

const start = (project: string) => ({
  total: FULL_LOAD_LIMIT + 1, revision: 'r', classes: [{ id: `http://x/${project}`, label: project, childCount: 40 }],
  branches: [{ parent: THING, shown: 1, total: 1 }]
});

const others = (requests: Waiting[], name: string) => {
  requests.forEach(({ path, reply }) => {
    const list = path.includes('individual') ? [{ iri: `http://x/${name}`, id: `http://x/${name}`, label: name }] : [];
    reply({ success: true, data: list, total: list.length });
  });
};
const takeOthers = () => {
  const taken = waiting.filter(({ path }) => !path.includes('/graph/'));
  waiting = waiting.filter(one => !taken.includes(one));
  return taken;
};

beforeEach(() => {
  waiting = [];
  published = [];
  vi.stubGlobal('fetch', (address: string, init?: RequestInit) => new Promise((resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError')));
    waiting.push({ path: address, reply: body => resolve(new Response(JSON.stringify(body), { status: 200 })) });
  }));
  const Probe = () => {
    loading = useBranchLoading({ publish: graph => { published.push(graph); }, onSummary: () => {}, onMessage: () => {}, onTooLarge: () => {} });
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
});

afterEach(() => vi.unstubAllGlobals());

describe('loading a large graph while another load is running', () => {
  it('keeps the project opened last when an earlier one answers late', async () => {
    const first = loading.open('http://api', 'one', null, false, signal()).catch(() => false);
    await settle();
    const second = loading.open('http://api', 'two', null, false, signal());
    await settle();
    const late = waiting.find(({ path }) => path.includes('/one/start'))!;
    await answer('/two/start', () => start('two'));
    expect(await second).toBe(true);
    late.reply(start('one'));
    expect(await first).toBe(false);
    expect(loading.state('http://x/two')).toBeDefined();
    expect(loading.state('http://x/one')).toBeUndefined();
    expect(names(last())).not.toContain('http://x/one');
  });

  it('stays closed when it is closed before the first answer', async () => {
    const opening = loading.open('http://api', 'one', null, false, signal()).catch(() => false);
    await settle();
    const late = waiting.find(({ path }) => path.includes('/one/start'))!;
    loading.close();
    late.reply(start('one'));
    expect(await opening).toBe(false);
    expect(loading.isActive()).toBe(false);
    expect(published).toEqual([]);
  });

  it('does not put back older individuals when the first load answers after a refresh', async () => {
    const opening = loading.open('http://api', 'one', null, false, signal());
    await settle();
    await answer('/one/start', () => start('one'));
    await opening;
    const older = takeOthers();
    expect(older.length).toBeGreaterThan(0);

    const refreshing = loading.refresh(signal());
    await settle();
    await answer('/one/nodes', () => ({ revision: 'r', classes: start('one').classes, missing: [] }));
    await answer('/one/branch', () => ({ parent: THING, offset: 0, total: 1, revision: 'r', classes: start('one').classes }));
    await answer('/one/start', () => start('one'));
    others(takeOthers(), 'newer');
    await refreshing;
    expect(names(last())).toContain('http://x/newer');

    others(older, 'older');
    await settle();
    expect(names(last())).toContain('http://x/newer');
    expect(names(last())).not.toContain('http://x/older');
  });
});
