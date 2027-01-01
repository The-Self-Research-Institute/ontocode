import type { OntologyEdge, OntologyNode } from '../types';
import { GraphRequests } from './graphRequests';

export const FULL_LOAD_LIMIT = 2000;
export const PER_CLICK = 20;
export const MOST_AROUND = 40;
export const MOST_AT_ONCE = 500;
export const BRANCHES_AT_ONCE = 40;
const LARGEST_PAGE = 200;
const SEARCH_LIMIT = 20;
export const LONGEST_SEARCH = 400;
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

interface Hits { hits: string[]; truncated: boolean }
interface Page { parent: string; offset: number; total: number; revision: string; classes: ClassRow[] }
interface Named { revision: string; classes: ClassRow[]; missing: string[]; notReturned?: string[] }

export const chunks = <T>(items: T[], size: number): T[][] =>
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

export interface Newcomer { parent: string; id: string }

export class GraphBranches {
  total = 0;
  hasOutline = false;
  private readonly requests: GraphRequests;
  private newcomers: Newcomer[] = [];
  private revision = '';
  private rows = new Map<string, ClassRow>();
  private branches = new Map<string, BranchState>();
  private topClasses = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(apiBaseUrl: string, projectId: string, token: string | null, draft: boolean, signal: AbortSignal) {
    this.requests = new GraphRequests(apiBaseUrl, projectId, token, draft, signal);
  }

  private inOrder<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private page(parent: string, offset: number, limit: number, signal?: AbortSignal): Promise<Page> {
    return this.requests.get('branch', { classIri: parent, offset: String(offset), limit: String(limit) }, signal);
  }

  private named(iris: string[], withPaths: boolean, signal?: AbortSignal): Promise<Named> {
    return this.requests.post('nodes', { iris, withPaths }, signal);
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
    const start = await this.requests.get<{
      total: number; revision: string; classes: ClassRow[]; branches: Array<{ parent: string } & BranchState>; outline?: boolean
    }>('start');
    this.total = start.total;
    this.hasOutline = start.outline === true;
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

  first(parent: string, limit: number): Promise<void> {
    return this.inOrder(() => this.fill(parent, limit));
  }

  private async fill(parent: string, upTo: number): Promise<void> {
    const missing = () => {
      const { shown = 0, total = 0 } = this.branches.get(parent) ?? {};
      return Math.min(total, upTo) - shown;
    };
    for (let pages = Math.ceil(missing() / LARGEST_PAGE); pages > 0 && missing() > 0; pages--) {
      await this.readMore(parent, Math.min(missing(), LARGEST_PAGE));
    }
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

  get hasMore(): boolean {
    return this.unfinished().length > 0;
  }

  private unfinished(): Array<[string, BranchState]> {
    const unfinished = [...this.branches].filter(([, { shown, total }]) => shown < total);
    const closed = unfinished.filter(([, { shown }]) => shown === 0);
    return closed.length > 0 ? closed : unfinished;
  }

  openNext(): Promise<number> {
    return this.inOrder(async () => {
      const before = this.rows.size;
      const next = this.unfinished().slice(0, BRANCHES_AT_ONCE);
      const share = Math.max(PER_CLICK, Math.floor(MOST_AT_ONCE / next.length));
      for (const [id, { shown }] of next) {
        if (this.rows.size - before >= MOST_AT_ONCE) break;
        await this.fill(id, shown === 0 ? PER_CLICK : shown + share);
      }
      return this.rows.size - before;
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

  private async allNamed(iris: string[], withPaths: boolean, signal?: AbortSignal): Promise<Named[]> {
    return (await inTurns(chunks(iris, MOST_AT_ONCE), async part => {
      const replies: Named[] = [];
      for (let left = part; left.length > 0;) {
        const reply = await this.named(left, withPaths, signal);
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
    const { hits, truncated } = await this.bestInTree(text) ?? await this.bestInIndex(text);
    const matches = hits.slice(0, SEARCH_LIMIT).filter(id => id !== THING);
    if (matches.length > 0) await this.find(matches, true);
    return { matches: matches.filter(id => this.rows.has(id)), truncated };
  }

  private async bestInTree(text: string): Promise<Hits | null> {
    if (!this.hasOutline) return null;
    const { ids, matches } = await this.requests.get<{ ids?: string[]; matches: number }>('outline/find', { text: text.slice(0, LONGEST_SEARCH), ids: String(SEARCH_LIMIT) });
    return ids ? { hits: ids, truncated: matches > ids.length } : null;
  }

  private async bestInIndex(text: string): Promise<Hits> {
    const reply = await this.requests.search({ q: text, types: 'class', limit: String(SEARCH_LIMIT) });
    const hits: Array<{ id: string }> = reply.groups?.CLASS ?? [];
    return { hits: hits.map(({ id }) => id), truncated: reply.truncated === true || hits.length >= SEARCH_LIMIT };
  }

  groupsOf(id: string): string[] {
    return this.rows.get(id)?.subClassOf?.filter(parent => parent !== THING) ?? [];
  }

  near(id: string): string[] {
    return [id, ...this.groupsOf(id), ...this.childrenOf(id)].filter(one => this.rows.has(one));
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
    row.subClassOf?.forEach(parent => add('also under', parent === THING ? undefined : parent));
    return [...groups].map(([label, targets]) => ({ label, targets: [...targets].filter(target => !this.rows.has(target)) }))
      .filter(group => group.targets.length > 0);
  }

  mentioned(): string[] {
    return [...new Set([...this.rows.keys()].flatMap(id => this.relations(id).flatMap(group => group.targets)))];
  }

  refresh(also: string[] = [], signal?: AbortSignal): Promise<void> {
    return this.inOrder(() => this.readAgain(also, signal));
  }

  private async readAgain(also: string[] = [], signal?: AbortSignal): Promise<void> {
    const wanted = [...new Set([...this.rows.keys(), ...also])];
    const opened = [...this.branches].filter(([, branch]) => branch.shown > 0);
    const before = new Map(opened.map(([parent]) => [parent, new Set(this.childrenOf(parent))] as const));
    const tries = 2;
    for (let attempt = 1; ; attempt++) {
      const named = await this.allNamed(wanted, false, signal);
      const pages = (await inTurns(opened.flatMap(([parent, { shown }]) =>
        Array.from({ length: Math.ceil(shown / LARGEST_PAGE) }, (_, i) => ({ parent, offset: i * LARGEST_PAGE, limit: Math.min(LARGEST_PAGE, shown - i * LARGEST_PAGE) }))),
      ({ parent, offset, limit }) => this.page(parent, offset, limit, signal)));
      const { total, revision } = await this.requests.get<{ total: number; revision: string }>('start', {}, signal);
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
