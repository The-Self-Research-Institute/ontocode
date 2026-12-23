import type { OntologyEdge, OntologyNode } from '../types';
import { authHeaders } from '../utils/authHeaders';
import { fetchGraphBody, fetchGraphJson } from './graphLoad';

export const FULL_LOAD_LIMIT = 2000;
export const PER_CLICK = 20;
export const MOST_AT_ONCE = 500;
const LARGEST_PAGE = 200;
const SEARCH_LIMIT = 20;
export const THING = 'http://www.w3.org/2002/07/owl#Thing';

export interface ClassRow {
  id: string;
  label?: string;
  childCount?: number;
  subClassOf?: string[];
  restrictions?: Array<{ propertyIri?: string; propertyLabel?: string; fillerIri?: string }>;
  equivalentClasses?: Array<{ iri: string }>;
  disjointWith?: Array<{ iri: string }>;
  [key: string]: unknown;
}

export interface BranchState { shown: number; total: number }
export interface RelationGroup { label: string; targets: string[] }
export type GraphOf = (rows: ClassRow[], topClasses: Set<string>) => { nodes: OntologyNode[]; edges: OntologyEdge[] };

interface Page { parent: string; offset: number; total: number; revision: string; classes: ClassRow[] }
interface Named { revision: string; classes: ClassRow[]; missing: string[]; notReturned?: string[] }

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

async function inTurns<T, R>(items: T[], run: (item: T) => Promise<R>, together = 4): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(together, items.length) }, async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await run(items[at]);
    }
  }));
  return results;
}

export class GraphTooLargeError extends Error {}

export interface Newcomer { parent: string; id: string }

export class GraphBranches {
  total = 0;
  private newcomers: Newcomer[] = [];
  private revision = '';
  private rows = new Map<string, ClassRow>();
  private branches = new Map<string, BranchState>();
  private topClasses = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly apiBaseUrl: string,
    private readonly projectId: string,
    private readonly token: string | null,
    private readonly draft: boolean,
    private readonly signal: AbortSignal
  ) {}

  private url(path: string, params: Record<string, string> = {}): string {
    const query = new URLSearchParams({ ...params, ...(this.draft ? { draft: 'true' } : {}) }).toString();
    return `${this.apiBaseUrl}/api/ontology/${path}${query ? `?${query}` : ''}`;
  }

  private async ask<T>(url: string, init: RequestInit): Promise<T> {
    const body = await fetchGraphBody(url, init, this.signal);
    if (body.tooLarge === true) throw new GraphTooLargeError('This ontology is too large to open class by class.');
    return body as T;
  }

  private get<T>(path: string, params?: Record<string, string>): Promise<T> {
    return this.ask(this.url(path, params), { headers: authHeaders(this.token) });
  }

  private inOrder<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private page(parent: string, offset: number, limit: number): Promise<Page> {
    return this.get(`graph/${encodeURIComponent(this.projectId)}/branch`, { classIri: parent, offset: String(offset), limit: String(limit) });
  }

  private named(iris: string[], withPaths: boolean): Promise<Named> {
    return this.ask(this.url(`graph/${encodeURIComponent(this.projectId)}/nodes`), {
      method: 'POST',
      headers: { ...authHeaders(this.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ iris, withPaths })
    });
  }

  private keep(classes: ClassRow[]): string[] {
    const added: string[] = [];
    for (const row of classes) {
      if (!this.rows.has(row.id)) added.push(row.id);
      this.rows.set(row.id, row);
      const shown = this.branches.get(row.id)?.shown ?? 0;
      this.branches.set(row.id, { shown: Math.min(shown, row.childCount ?? 0), total: row.childCount ?? 0 });
    }
    return added;
  }

  async open(): Promise<void> {
    const start = await this.get<{ total: number; revision: string; classes: ClassRow[]; branches: Array<{ parent: string } & BranchState> }>(
      `graph/${encodeURIComponent(this.projectId)}/start`);
    this.total = start.total;
    this.revision = start.revision;
    this.keep(start.classes);
    for (const { parent, shown, total } of start.branches) this.branches.set(parent, { shown, total });
    const top = this.branches.get(THING)?.shown ?? 0;
    start.classes.slice(0, top).forEach(row => this.topClasses.add(row.id));
  }

  get loaded(): number {
    return this.rows.size;
  }

  ids(): string[] {
    return [...this.rows.keys()];
  }

  opened(): string[] {
    return [...this.branches].filter(([, branch]) => branch.shown > 0).map(([id]) => id);
  }

  state(id: string): BranchState | undefined {
    return this.branches.get(id);
  }

  more(parent: string, limit = PER_CLICK): Promise<string[]> {
    return this.inOrder(() => this.readMore(parent, limit));
  }

  private async readMore(parent: string, limit: number): Promise<string[]> {
    const shown = this.branches.get(parent)?.shown ?? 0;
    let page = await this.page(parent, shown, limit);
    if (page.revision !== this.revision) {
      await this.readAgain();
      page = await this.page(parent, this.branches.get(parent)?.shown ?? 0, limit);
    }
    this.keep(page.classes);
    if (parent === THING) page.classes.forEach(row => this.topClasses.add(row.id));
    this.branches.set(parent, { shown: page.offset + page.classes.length, total: page.total });
    return page.classes.map(row => row.id);
  }

  below(starts: string[], depth: number): Promise<{ opened: string[]; stopped: boolean }> {
    return this.inOrder(async () => {
      const opened: string[] = [];
      let level = starts;
      let added = 0;
      for (let d = 0; d < depth && level.length > 0; d++) {
        const next: string[] = [];
        for (const id of level) {
          const state = this.branches.get(id);
          if (!state || state.total === 0) continue;
          if (state.shown === 0) {
            if (added >= MOST_AT_ONCE) return { opened, stopped: true };
            const before = this.rows.size;
            next.push(...await this.readMore(id, PER_CLICK));
            added += this.rows.size - before;
          } else {
            next.push(...this.childrenOf(id));
          }
          opened.push(id);
        }
        level = next;
      }
      return { opened, stopped: false };
    });
  }

  private childrenOf(parent: string): string[] {
    if (parent === THING) return [...this.topClasses];
    return [...this.rows.values()].filter(row => row.subClassOf?.includes(parent)).map(row => row.id);
  }

  pathsTo(ids: string[]): string[] {
    const paths = new Set<string>([THING]);
    for (const id of ids) {
      for (let at: string | undefined = id; at && !paths.has(at);) {
        paths.add(at);
        at = this.rows.get(at)?.subClassOf?.find(parent => this.rows.has(parent));
      }
    }
    return [...paths];
  }

  private async allNamed(iris: string[], withPaths: boolean): Promise<Named[]> {
    return (await inTurns(chunks(iris, MOST_AT_ONCE), async part => {
      const replies: Named[] = [];
      for (let left = part; left.length > 0;) {
        const reply = await this.named(left, withPaths);
        replies.push(reply);
        const next = reply.notReturned ?? [];
        if (next.length >= left.length) break;
        left = next;
      }
      return replies;
    }, 2)).flat();
  }

  takeNewcomers(): Newcomer[] {
    const taken = this.newcomers;
    this.newcomers = [];
    return taken;
  }

  find(iris: string[], withPaths: boolean): Promise<{ missing: string[] }> {
    return this.inOrder(async () => {
      const wanted = [...new Set(iris)].filter(iri => iri !== THING && (withPaths || !this.rows.has(iri)));
      const replies = await this.allNamed(wanted, withPaths);
      replies.forEach(reply => this.keep(reply.classes));
      if (replies.some(reply => reply.revision !== this.revision)) await this.readAgain();
      return { missing: replies.flatMap(reply => reply.missing) };
    });
  }

  async search(text: string): Promise<{ matches: string[]; truncated: boolean }> {
    const reply = await fetchGraphJson(
      this.url(`search/${encodeURIComponent(this.projectId)}`, { q: text, types: 'class', limit: String(SEARCH_LIMIT) }),
      authHeaders(this.token), this.signal);
    const hits: Array<{ id: string }> = reply.groups?.CLASS ?? [];
    const matches = hits.slice(0, SEARCH_LIMIT).map(hit => hit.id).filter(id => id !== THING);
    if (matches.length > 0) await this.find(matches, true);
    return { matches: matches.filter(id => this.rows.has(id)), truncated: reply.truncated === true || hits.length >= SEARCH_LIMIT };
  }

  relations(id: string): RelationGroup[] {
    const row = this.rows.get(id);
    if (!row) return [];
    const groups = new Map<string, Set<string>>();
    const add = (label: string, target?: string) => {
      if (!target || target === id || !/^[a-z][a-z0-9+.-]*:[^\s<>"{}|^`\\]+$/i.test(target)) return;
      const known = groups.get(label);
      if (known) known.add(target);
      else groups.set(label, new Set([target]));
    };
    row.restrictions?.forEach(r => add(r.propertyLabel || r.propertyIri?.split(/[#/]/).pop() || 'related to', r.fillerIri));
    row.equivalentClasses?.forEach(other => add('same as', other.iri));
    row.disjointWith?.forEach(other => add('never overlaps with', other.iri));
    row.subClassOf?.forEach(parent => add('parents', parent === THING ? undefined : parent));
    return [...groups].map(([label, targets]) => ({ label, targets: [...targets].filter(target => !this.rows.has(target)) }))
      .filter(group => group.targets.length > 0);
  }

  mentioned(): string[] {
    return [...new Set([...this.rows.keys()].flatMap(id => this.relations(id).flatMap(group => group.targets)))];
  }

  refresh(also: string[] = []): Promise<void> {
    return this.inOrder(() => this.readAgain(also));
  }

  private async readAgain(also: string[] = []): Promise<void> {
    const wanted = [...new Set([...this.rows.keys(), ...also])];
    const opened = [...this.branches].filter(([, branch]) => branch.shown > 0);
    const before = new Map(opened.map(([parent]) => [parent, new Set(this.childrenOf(parent))] as const));
    const tries = 2;
    for (let attempt = 1; ; attempt++) {
      const named = await this.allNamed(wanted, false);
      const pages = (await inTurns(opened.flatMap(([parent, { shown }]) =>
        Array.from({ length: Math.ceil(shown / LARGEST_PAGE) }, (_, i) => ({ parent, offset: i * LARGEST_PAGE, limit: Math.min(LARGEST_PAGE, shown - i * LARGEST_PAGE) }))),
      ({ parent, offset, limit }) => this.page(parent, offset, limit)));
      const { total, revision } = await this.get<{ total: number; revision: string }>(`graph/${encodeURIComponent(this.projectId)}/start`);
      const steady = [...named, ...pages].every(reply => reply.revision === revision);
      if (!steady && attempt < tries) continue;

      this.rows = new Map();
      this.branches = new Map();
      this.topClasses = new Set();
      named.forEach(reply => this.keep(reply.classes));
      for (const page of pages) {
        this.keep(page.classes);
        if (page.parent === THING) page.classes.forEach(row => this.topClasses.add(row.id));
        page.classes.filter(row => !before.get(page.parent)?.has(row.id)).forEach(row => this.newcomers.push({ parent: page.parent, id: row.id }));
      }
      for (const page of pages) {
        if (page.parent !== THING && !this.rows.has(page.parent)) continue;
        const shown = Math.max(this.branches.get(page.parent)?.shown ?? 0, page.offset + page.classes.length);
        this.branches.set(page.parent, { shown, total: page.total });
      }
      this.total = total;
      this.revision = steady ? revision : '';
      return;
    }
  }

  graph(build: GraphOf): { nodes: OntologyNode[]; edges: OntologyEdge[] } {
    return build([...this.rows.values()], this.topClasses);
  }
}
