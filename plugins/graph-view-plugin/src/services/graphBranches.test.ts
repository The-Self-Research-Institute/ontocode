import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphBranches, MOST_AT_ONCE, THING, type ClassRow } from './graphBranches';
import { GraphDataFetchService, NO_OTHERS } from './GraphDataFetchService';
import { GraphTooLargeError } from './graphRequests';

const iri = (name: string) => `http://x/${name}`;

class FakeServer {
  parents = new Map<string, string[]>();
  extra = new Map<string, Partial<ClassRow>>();
  version = 1;
  requests: string[] = [];
  beforeReply: () => void = () => {};

  add(name: string, ...above: string[]) {
    this.parents.set(iri(name), above.map(iri));
    this.version++;
  }

  remove(name: string) {
    this.parents.delete(iri(name));
    this.version++;
  }

  children(parent: string): string[] {
    return [...this.parents].filter(([, above]) => (parent === THING ? above.length === 0 : above.includes(parent))).map(([id]) => id).sort();
  }

  row = (id: string): ClassRow => ({
    id, label: id.slice(9), childCount: this.children(id).length, subClassOf: this.parents.get(id)!.length ? this.parents.get(id) : undefined, ...this.extra.get(id)
  });

  path(id: string): string[] {
    const above = this.parents.get(id)?.[0];
    return above ? [...this.path(above), id] : [id];
  }

  reply(url: URL, init?: RequestInit): unknown {
    const revision = `v${this.version}`;
    if (url.pathname.endsWith('/start')) {
      const top = this.children(THING).slice(0, 35);
      return { total: this.parents.size, revision, classes: top.map(this.row), branches: [{ parent: THING, shown: top.length, total: this.children(THING).length }] };
    }
    if (url.pathname.endsWith('/branch')) {
      const parent = url.searchParams.get('classIri')!;
      const offset = Number(url.searchParams.get('offset'));
      const all = this.children(parent);
      return { parent, offset, total: all.length, revision, classes: all.slice(offset, offset + Number(url.searchParams.get('limit'))).map(this.row) };
    }
    if (url.pathname.endsWith('/nodes')) {
      const { iris, withPaths } = JSON.parse(String(init!.body)) as { iris: string[]; withPaths: boolean };
      expect(iris.length).toBeLessThanOrEqual(MOST_AT_ONCE);
      const found = iris.filter(id => this.parents.has(id));
      return { revision, classes: [...new Set(withPaths ? found.flatMap(id => this.path(id)) : found)].map(this.row), missing: iris.filter(id => !this.parents.has(id)) };
    }
    const q = url.searchParams.get('q')!;
    return { success: true, truncated: false, groups: { CLASS: [...this.parents.keys()].filter(id => id.includes(q)).slice(0, 20).map(id => ({ id })) } };
  }

  fetch = async (address: string, init?: RequestInit) => {
    this.requests.push(address.replace('http://api/api/ontology/', ''));
    if (init?.signal?.aborted) throw new DOMException('stopped', 'AbortError');
    const body = this.reply(new URL(address), init);
    this.beforeReply();
    return new Response(JSON.stringify(body), { status: 200 });
  };
}

describe('GraphBranches', () => {
  let server: FakeServer;
  const open = async (draft = false, signal = new AbortController().signal) => {
    const branches = new GraphBranches('http://api', 'p--1', 'token', draft, signal);
    await branches.open();
    return branches;
  };
  const graph = (branches: GraphBranches) => {
    const service = new GraphDataFetchService('http://api', 'p--1', null);
    return branches.graph((rows, top) => service.buildGraph(rows, NO_OTHERS, top));
  };

  beforeEach(() => {
    server = new FakeServer();
    ['a', 'b'].forEach(name => server.add(name));
    for (let i = 100; i < 145; i++) server.add(`a${i}`, 'a');
    server.add('deep', 'a100');
    server.add('deeper', 'deep');
    vi.stubGlobal('fetch', server.fetch);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('adds twenty at a time until every subclass is there, without repeats', async () => {
    const branches = await open();
    expect(branches.loaded).toBe(2);
    expect(branches.state(iri('a'))).toEqual({ shown: 0, total: 45 });

    const seen = [...await branches.more(iri('a')), ...await branches.more(iri('a')), ...await branches.more(iri('a'))];

    expect(seen).toEqual(server.children(iri('a')));
    expect(branches.state(iri('a'))).toEqual({ shown: 45, total: 45 });
  });

  it('two quick clicks never fetch the same page twice', async () => {
    const branches = await open();
    const [first, second] = await Promise.all([branches.more(iri('a')), branches.more(iri('a'))]);

    expect(new Set([...first, ...second]).size).toBe(40);
  });

  it('neither skips nor repeats a class when someone edits between two clicks', async () => {
    const branches = await open();
    await branches.more(iri('a'));
    server.add('a000', 'a');
    server.remove('a105');

    while (branches.state(iri('a'))!.shown < branches.state(iri('a'))!.total) await branches.more(iri('a'));

    expect(graph(branches).nodes.map(n => n.id).filter(id => id.startsWith(iri('a')) && id !== iri('a')).sort()).toEqual(server.children(iri('a')));
    expect(branches.total).toBe(server.parents.size);
  });

  it('opens the path to a class that search finds', async () => {
    const branches = await open();
    const found = await branches.search('deeper');

    expect(found.matches).toEqual([iri('deeper')]);
    expect(branches.ids()).toEqual(expect.arrayContaining([iri('a'), iri('a100'), iri('deep'), iri('deeper')]));
    const { edges } = graph(branches);
    expect(edges.map(e => `${e.from}>${e.to}`)).toContain(`${iri('deeper')}>${iri('deep')}`);
  });

  it('draws only links between loaded classes and hangs top classes under Thing', async () => {
    server.extra.set(iri('b'), { restrictions: [{ propertyLabel: 'part of', propertyIri: iri('partOf'), fillerIri: iri('deep') }] });
    const branches = await open();
    const { nodes, edges } = graph(branches);
    const known = new Set(nodes.map(n => n.id));

    expect(edges.every(e => known.has(e.from) && known.has(e.to))).toBe(true);
    expect(edges.filter(e => e.to === THING).map(e => e.from).sort()).toEqual([iri('a'), iri('b')]);
    expect(nodes.find(n => n.id === iri('a'))!.metadata?.childCount).toBe(45);
    expect(branches.relations(iri('b'))).toEqual([{ label: 'part of', targets: [iri('deep')] }]);
    expect(branches.mentioned()).toEqual([iri('deep')]);

    await branches.find([iri('deep'), iri('gone')], false);
    expect(graph(branches).edges.some(e => e.type === 'restriction' && e.to === iri('deep'))).toBe(true);
    expect(branches.relations(iri('b'))).toEqual([]);
  });

  it('keeps opened branches after a refresh, drops deleted classes and picks up a created one', async () => {
    const branches = await open();
    await branches.more(iri('a'));
    server.remove('a101');
    server.add('new', 'b');

    await branches.refresh([iri('new')]);

    expect(branches.ids()).toContain(iri('new'));
    expect(branches.ids()).not.toContain(iri('a101'));
    expect(branches.state(iri('a'))).toEqual({ shown: 20, total: 44 });
    expect(branches.state(iri('b'))!.total).toBe(1);
  });

  it('names a class that someone adds under an opened parent, but not one the user has not reached', async () => {
    const branches = await open();
    await branches.more(iri('a'));
    branches.takeNewcomers();
    server.add('a1005', 'a');
    server.add('a900', 'a');

    await branches.refresh();

    expect(branches.takeNewcomers()).toEqual([{ parent: iri('a'), id: iri('a1005') }]);
    expect(branches.takeNewcomers()).toEqual([]);
  });

  it('asks again for the classes a full reply had no room for', async () => {
    const reply = server.reply.bind(server);
    server.reply = (url, init) => {
      if (!url.pathname.endsWith('/nodes')) return reply(url, init);
      const { iris } = JSON.parse(String(init!.body)) as { iris: string[] };
      return { revision: `v${server.version}`, classes: iris.slice(0, 1).map(server.row), missing: [], notReturned: iris.slice(1) };
    };
    const branches = await open();
    await branches.find([iri('a101'), iri('a102'), iri('a103')], false);

    expect(branches.ids()).toEqual(expect.arrayContaining([iri('a101'), iri('a102'), iri('a103')]));
  });

  it('says when an ontology is too large to open class by class', async () => {
    server.reply = () => ({ tooLarge: true });
    await expect(open()).rejects.toBeInstanceOf(GraphTooLargeError);
  });

  it('never treats a text value as a class', async () => {
    server.extra.set(iri('b'), { restrictions: [{ propertyLabel: 'note', fillerIri: 'Note: see the manual' }] });
    const branches = await open();
    expect(branches.relations(iri('b'))).toEqual([]);
  });

  it('stops a very large opening and says so', async () => {
    for (let i = 0; i < 60; i++) {
      server.add(`b${100 + i}`, 'b');
      for (let j = 0; j < 20; j++) server.add(`b${100 + i}-${100 + j}`, `b${100 + i}`);
    }
    const branches = await open();
    while (branches.state(iri('b'))!.shown < 60) await branches.more(iri('b'));
    const before = branches.loaded;

    const { stopped } = await branches.below([iri('b')], 5);

    expect(stopped).toBe(true);
    expect(branches.loaded - before).toBeLessThanOrEqual(MOST_AT_ONCE + 20);
  });

  it('asks for the draft only when the user is in a draft', async () => {
    await open(true);
    expect(server.requests.every(r => r.includes('draft=true'))).toBe(true);
    server.requests = [];
    await open(false);
    expect(server.requests.some(r => r.includes('draft'))).toBe(false);
  });

  it('a failed click changes nothing and can be repeated', async () => {
    const branches = await open();
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }));
    await expect(branches.more(iri('a'))).rejects.toThrow('could not be loaded');
    expect(branches.state(iri('a'))).toEqual({ shown: 0, total: 45 });
    vi.stubGlobal('fetch', server.fetch);
    expect(await branches.more(iri('a'))).toHaveLength(20);
  });

  it('keeps working after the sign-in is renewed while the graph stays open', async () => {
    let signIn = 'first';
    const page = { getAuthHeaders: () => new Headers({ Authorization: `Bearer ${signIn}` }), localStorage: { getItem: () => null } };
    vi.stubGlobal('window', page);
    vi.stubGlobal('fetch', async (address: string, init?: RequestInit) =>
      new Headers(init?.headers).get('Authorization') === `Bearer ${signIn}` ? server.fetch(address, init) : new Response('{}', { status: 401 }));
    const branches = new GraphBranches('http://api', 'p--1', 'first', false, new AbortController().signal);
    await branches.open();
    signIn = 'renewed';
    expect(await branches.more(iri('a'))).toHaveLength(20);
  });

  it('stops asking once the graph is closed', async () => {
    const closing = new AbortController();
    const branches = await open(false, closing.signal);
    closing.abort();
    await expect(branches.more(iri('a'))).rejects.toMatchObject({ name: 'AbortError' });
  });
});
