import { COPY, DEPRECATED, LOOP, SHARED_NAME, type OutlineApi, type OutlinePage, type OutlineRow, type OutlineWanted } from './outlineApi';
import { THING } from '../services/graphBranches';

export type Parents = Record<string, string[]>;

interface Options { labels?: Record<string, string>; retired?: string[]; exact?: boolean; declared?: number }

interface Version { revision: string; rows: OutlineRow[]; mains: Map<string, number>; classes: number; maxDepth: number }

const byName = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);

export class FakeOutline implements OutlineApi {
  asked: string[] = [];
  rows: OutlineRow[] = [];
  revision = '1';
  keepsVersions = true;
  before: (part: string, signal: AbortSignal) => Promise<void> | void = () => undefined;
  private maxDepth = 0;
  private classes: string[] = [];
  private children = new Map<string, string[]>();
  private mains = new Map<string, number>();
  private kept: Version | null = null;

  constructor(private parents: Parents, public options: Options = {}) {
    this.build();
  }

  change(parents: Parents, options: Options = this.options): void {
    this.parents = parents;
    this.options = options;
    this.revision = String(Number(this.revision) + 1);
    this.build();
  }

  forgetOldVersion(): void {
    this.kept = null;
  }

  labelOf(id: string): string {
    return id === THING ? 'Thing' : this.options.labels?.[id] ?? id;
  }

  private build(): void {
    const order = (a: string, b: string) => byName(this.labelOf(a).toLowerCase(), this.labelOf(b).toLowerCase()) || byName(a, b);
    this.classes = Object.keys(this.parents).sort(order);
    this.children = new Map(this.classes.map(id => [id, []]));
    const above = new Map(this.classes.map(id => [id, this.parents[id].filter(parent => parent !== id && this.children.has(parent))]));
    for (const id of this.classes) for (const parent of new Set(above.get(id))) this.children.get(parent)!.push(id);
    const reach = (from: string, reached: Set<string>) => {
      const waiting = [from];
      for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
        if (reached.has(id)) continue;
        reached.add(id);
        waiting.push(...this.children.get(id)!);
      }
    };
    const firstOfEach = (ids: string[], reached: Set<string>) => ids.filter(id => {
      if (reached.has(id)) return false;
      reach(id, reached);
      return true;
    });
    const roots = this.classes.filter(id => above.get(id)!.length === 0);
    const reached = new Set<string>();
    roots.forEach(id => reach(id, reached));
    roots.push(...firstOfEach(firstOfEach(this.classes, new Set(reached)).reverse(), reached));
    const isLeaf = (id: string) => this.children.get(id)!.length === 0;
    const isRetired = (id: string) => this.options.retired?.includes(id) ?? false;
    roots.sort((a, b) => Number(isRetired(a)) - Number(isRetired(b)) || Number(isLeaf(a)) - Number(isLeaf(b)) || order(a, b));
    this.walk(roots);
  }

  private walk(roots: string[]): void {
    const names = new Map<string, number>();
    for (const id of this.classes) names.set(this.labelOf(id).toLowerCase(), (names.get(this.labelOf(id).toLowerCase()) ?? 0) + 1);
    this.rows = [];
    this.mains = new Map();
    this.maxDepth = 0;
    const places = new Map<string, number[]>();
    const add = (id: string, parent: number, flags: number): OutlineRow => {
      const row: OutlineRow = {
        row: this.rows.length, id, label: this.labelOf(id), depth: parent < 0 ? 0 : this.rows[parent].depth + 1, parent, below: 0, direct: 0,
        ordinal: parent < 0 ? 0 : ++this.rows[parent].direct, count: 0,
        flags: flags | (this.options.retired?.includes(id) ? DEPRECATED : 0) | ((names.get(this.labelOf(id).toLowerCase()) ?? 0) > 1 ? SHARED_NAME : 0)
      };
      this.rows.push(row);
      this.maxDepth = Math.max(this.maxDepth, row.depth);
      places.set(id, [...(places.get(id) ?? []), row.row]);
      return row;
    };
    add(THING, -1, 0);
    this.mains.set(THING, 0);
    const open = new Set<string>();
    for (const root of roots) {
      if (this.mains.has(root)) continue;
      const path: Array<{ row: OutlineRow; next: number }> = [];
      const enter = (id: string, parent: number) => {
        const row = add(id, parent, 0);
        this.mains.set(id, row.row);
        open.add(id);
        path.push({ row, next: 0 });
      };
      enter(root, 0);
      while (path.length > 0) {
        const at = path[path.length - 1];
        const child = this.children.get(at.row.id)![at.next++];
        if (child === undefined) {
          at.row.below = this.rows.length - at.row.row - 1;
          open.delete(at.row.id);
          path.pop();
        } else if (open.has(child)) at.row.flags |= LOOP;
        else if (this.mains.has(child)) add(child, at.row.row, COPY);
        else enter(child, at.row.row);
      }
    }
    this.rows[0].below = this.rows.length - 1;
    for (const row of this.rows) {
      row.count = row.row === 0 ? this.classes.length : this.options.exact === false ? this.rows[this.mains.get(row.id)!].below : this.countBelow(row.id);
      const all = places.get(row.id)!;
      if (all.length === 1) continue;
      const shown = row.flags & COPY ? all[0] : all[1];
      row.elsewhere = { row: shown, under: this.rows[this.rows[shown].parent].label, places: all.length };
    }
  }

  private countBelow(id: string): number {
    const seen = new Set<string>();
    const waiting = [...this.children.get(id)!];
    for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
      if (seen.has(at)) continue;
      seen.add(at);
      waiting.push(...this.children.get(at)!);
    }
    seen.delete(id);
    return seen.size;
  }

  private async answer<T>(part: string, revision: string, signal: AbortSignal, work: (version: Version) => T): Promise<T> {
    this.asked.push(part);
    await this.before(part, signal);
    signal.throwIfAborted();
    if (!this.keepsVersions || !revision || this.kept?.revision !== revision) {
      this.kept = { revision: this.revision, rows: this.rows, mains: this.mains, classes: this.classes.length, maxDepth: this.maxDepth };
    }
    return work(this.kept!);
  }

  page(wanted: string, tops: boolean, seen: string, signal: AbortSignal): Promise<OutlinePage> {
    return this.answer(`page ${wanted}`, seen, signal, ({ revision, rows, classes, maxDepth }) => {
      const sent = new Set<number>();
      for (const piece of wanted.split(',')) {
        const [from, to = from] = piece.split('-').map(Number);
        for (let row = from; row <= to && row < rows.length; row++) {
          for (let at = row; at >= 0 && !sent.has(at); at = rows[at].parent) sent.add(at);
        }
      }
      const all = rows.filter(row => row.depth === 1);
      const live = all.filter(row => !(row.flags & DEPRECATED));
      const top = live.length > 0 ? live : all;
      const old = new Set(rows.filter(row => row.flags & DEPRECATED).map(row => row.id)).size;
      return {
        revision, total: rows.length, classes, declared: this.options.declared ?? classes, maxDepth, topCount: top.length,
        rows: [...sent].sort((a, b) => a - b).map(row => ({ ...rows[row] })),
        tops: tops ? top.slice(0, 1000).map(({ row, id, label, count, below }) => ({ row, id, label, count, rows: below + 1 })) : [],
        ...(old > 0 ? { retired: { classes: old, tops: all.length - top.length, from: all[top.length]?.row ?? 0 } } : {})
      };
    });
  }

  shape(seen: string, signal: AbortSignal) {
    return this.answer('shape', seen, signal, ({ revision, rows }) => {
      let text = '';
      for (const { depth, label, flags } of rows) {
        text += String.fromCharCode(Math.min(255, depth), Math.min(127, label.length) | (flags & COPY ? 128 : 0));
      }
      return { revision, total: rows.length, shape: btoa(text) };
    });
  }

  find(text: string, seen: string, signal: AbortSignal) {
    return this.answer(`find ${text}`, seen, signal, ({ revision, rows }) => {
      const wanted = text.trim().toLowerCase();
      const isNamed = ({ id, label }: OutlineRow) => [label, id.split(/[/#]/).pop()!].some(name => name.toLowerCase().includes(wanted));
      const found = rows.filter(row => row.row > 0 && !(row.flags & COPY) && isNamed(row)).map(({ row }) => row);
      const whole = found.filter(row => rows[row].label.toLowerCase() === wanted);
      const shortest = [...found].sort((a, b) => rows[a].label.length - rows[b].label.length).slice(0, 1);
      return { revision, matches: found.length, rows: found.slice(0, 10_000), first: whole.length > 0 ? whole.slice(0, 100) : shortest };
    });
  }

  names(id: string, seen: string, signal: AbortSignal) {
    return this.answer(`names ${id}`, seen, signal, () => {
      const below = new Set<string>();
      const waiting = [...this.children.get(id) ?? []];
      for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
        if (at === id || below.has(at)) continue;
        below.add(at);
        waiting.push(...this.children.get(at)!);
      }
      const ids = this.classes.filter(one => below.has(one));
      return { classes: ids.length, ids, labels: ids.map(one => this.labelOf(one)) };
    });
  }

  places(classes: OutlineWanted[], seen: string, signal: AbortSignal) {
    return this.answer(`places ${classes.length}`, seen, signal, ({ revision, rows, mains }) => ({
      revision,
      total: rows.length,
      places: classes.map(({ id, under }) => {
        const main = mains.get(id);
        if (main === undefined) return null;
        const there = under === undefined || under === THING ? undefined : rows.find(row => row.id === id && rows[row.parent]?.id === under);
        const { row, below } = there ?? rows[main];
        return { row, below };
      })
    }));
  }
}

export function madeUpClasses(size: number, perParent = 12): Parents {
  const parents: Parents = {};
  const name = (i: number) => `c${String(i).padStart(6, '0')}`;
  for (let i = 0; i < size; i++) parents[name(i)] = i === 0 ? [] : [name(Math.floor((i - 1) / perParent))];
  return parents;
}
