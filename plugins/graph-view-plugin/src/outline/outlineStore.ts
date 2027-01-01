import { LONGEST_SEARCH } from '../services/graphBranches';
import { pause } from '../services/graphLoad';
import type { UnloadedSearch } from '../services/useUnloadedSearch';
import { ALL_CLOSED, ALL_OPEN, FoldMap, foldMap, isClosed, setClosed, type Folds } from './folds';
import { Jobs, type Job } from './jobs';
import { namesAsText, saidAfterCopying, toClipboard } from './copyNames';
import { countOf, nextFrom, placeOf, rowOf } from './matches';
import type { OutlineApi, OutlineMatches, OutlinePage, OutlineRow, OutlineWanted } from './outlineApi';
import { covered, isInView, mostPins, pinsFor, topToShow, type Pins } from './pins';
import { AHEAD, findAgain, remember, type Arranged, type Kept } from './place';
import { RowCache, piecesOf, rowsAround, wholeBlocks, type Pieces } from './rowCache';
import { readShape, type OutlineShape } from './shape';

export const NORMAL_ROW = 28;
const SMALLEST_ROW = 21;
const LARGEST_ROW = 56;
const TALLEST_LIST = 16_000_000;
const MOST_REAL_PIXELS = 33_000_000;
const NEAR = 150;
const MOST_KEPT = 30_000;
const LOOK_EVERY_MS = 120;
const WAIT_MS = 3000;
const LONGEST_WAIT_MS = 30_000;
const RETRY_MS = 10_000;
const MOST_RETRIES = 5;
const TRIES = 3;
const PAUSE_MS = 500;
const SAID_MS = 6000;
const ALREADY_OPEN = 'Every branch is already open. Scroll down, or search for a name.';

export class OutlineStore {
  version = 0;
  jumped = 0;
  info: Omit<OutlinePage, 'revision' | 'rows'> = { total: 0, classes: 0, declared: 0, maxDepth: 0, topCount: 0, tops: [] };
  rows = new RowCache();
  folds: Folds = ALL_OPEN;
  map = new FoldMap([]);
  shape: OutlineShape | null = null;
  top = 0;
  rowHeight = NORMAL_ROW;
  cursor = -1;
  found: OutlineMatches | null = null;
  searching: UnloadedSearch = 'idle';
  busy = false;
  said = '';
  problem: { job: Job; text: string; again: () => void } | null = null;
  private revision = '';
  private pixels = 0;
  private exactRow = NORMAL_ROW;
  text = '';
  private asked: Pieces | null = null;
  private wish: (() => void) | null = null;
  private matchWanted: (() => number) | null = null;
  private wentToMatch = false;
  private closing = false;
  private again = false;
  private failures = 0;
  private retrying: ReturnType<typeof setTimeout> | null = null;
  private shapeWanted = false;
  private shaping: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private quiet: ReturnType<typeof setTimeout> | null = null;
  private readonly jobs: Jobs;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly api: OutlineApi, onTooLarge: () => void, private readonly before: Kept | null = null) {
    this.jobs = new Jobs(onTooLarge);
    if (!before) return;
    this.top = before.top;
    this.folds = before.folds;
    this.exactRow = this.rowHeight = before.rowHeight;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get visible(): number {
    return Math.max(0, this.info.total - this.map.hidden);
  }

  get height(): number {
    return this.pixels / this.rowHeight;
  }

  get cursorId(): string | undefined {
    return this.rows.get(this.cursor)?.id ?? (this.revision ? undefined : this.before?.cursor?.wanted.id);
  }

  isClosed(row: OutlineRow): boolean {
    return row.row > 0 && row.below > 0 && isClosed(this.folds, row.id);
  }

  pins(): Pins {
    return pinsFor(this.top, this.visible, mostPins(this.height), at => this.rows.get(this.map.toRow(at)), row => this.rows.parentsOf(row));
  }

  open(): void {
    void this.load();
  }

  close(): Kept {
    clearTimeout(this.timer ?? undefined);
    clearTimeout(this.retrying ?? undefined);
    clearTimeout(this.quiet ?? undefined);
    this.timer = null;
    this.again = false;
    this.jobs.stopAll();
    return this.kept();
  }

  reload(atOnce = false): void {
    if (!this.busy) return void this.load();
    this.again = true;
    if (atOnce) this.jobs.stop('load');
  }

  retry(): void {
    const again = this.problem?.again;
    this.problem = null;
    this.changed();
    again?.();
  }

  resize(pixels: number): void {
    if (pixels === this.pixels) return;
    const wasSeen = this.isCursorSeen();
    this.pixels = pixels;
    if (this.visible > 0) {
      const before = this.rowHeight;
      this.fitRows();
      if (this.rowHeight !== before) return this.jumpTo(this.top);
      this.top = this.within(this.top);
      if (wasSeen && !this.isCursorSeen()) return this.jumpTo(this.map.toVisible(this.cursor) + 1 - this.height);
    }
    this.moved();
  }

  private isCursorSeen(): boolean {
    const depth = this.rows.get(this.cursor)?.depth ?? this.shape?.depth[this.cursor] ?? 0;
    return this.cursor >= 0 && isInView(this.map.toVisible(this.cursor), depth, this.top, this.height);
  }

  scroll(top: number): void {
    if (this.visible === 0 || Math.abs(top - this.top) * this.rowHeight < 1) return;
    this.top = top;
    this.drop();
    this.moved();
  }

  zoom(factor: number, y = this.pixels / 2): void {
    const at = this.top + y / this.rowHeight;
    this.exactRow *= factor;
    this.fitRows();
    this.jumpTo(at - y / this.rowHeight);
  }

  goTo(row: number, where = 0): void {
    this.drop();
    const depth = this.rows.get(row)?.depth ?? this.shape?.depth[row] ?? 1;
    this.jumpTo(topToShow(this.map.toVisible(row), depth, this.height, where));
  }

  pick(row: number): void {
    this.drop();
    this.cursor = row;
    this.changed();
  }

  change(id: string, change: (row: OutlineRow) => Partial<OutlineRow>): void {
    this.rows.change(id, change);
    this.changed();
  }

  moveTo(at: number): void {
    const wanted = Math.max(0, Math.min(this.visible - 1, at));
    this.pick(this.map.toRow(wanted));
    const above = covered(this.rows.get(this.cursor)?.depth ?? this.shape?.depth[this.cursor] ?? Infinity, this.height);
    if (wanted < this.top + above) this.jumpTo(wanted - above);
    else if (wanted + 1 > this.top + this.height) this.jumpTo(wanted + 1 - this.height);
  }

  toggle(row: OutlineRow): void {
    if (row.row === 0 || row.below === 0) return;
    this.closing = false;
    this.refold(setClosed(this.folds, !this.isClosed(row), [row]));
    this.jumpTo(Math.min(this.top, this.map.toVisible(row.row) - covered(row.depth, this.height)));
  }

  openAll(): void {
    this.closing = false;
    if (!this.folds.allClosed && this.folds.except.size === 0) return this.say(ALREADY_OPEN);
    this.refold(ALL_OPEN);
    this.jumpTo(this.top);
  }

  async closeAll(): Promise<void> {
    this.closing = true;
    await this.needShape();
    this.finishClosing();
  }

  private finishClosing(): void {
    if (!this.closing || !this.shape) return;
    this.closing = false;
    this.refold(ALL_CLOSED);
    this.jumpTo(0);
  }

  private drop(): void {
    this.wish = null;
    this.matchWanted = null;
    this.jobs.stop('place');
  }

  async reveal(wanted: OutlineWanted): Promise<void> {
    this.wish = () => void this.reveal(wanted);
    const known = this.rows.find(wanted);
    if (known) return this.showRow(known.row, this.wish);
    if (this.busy || !this.revision) return;
    const reply = await this.run('place', signal => this.api.places([wanted], this.revision, signal), () => void this.reveal(wanted));
    if (!reply) return;
    if (!this.isCurrent(reply)) this.reload();
    else if (reply.places[0]) await this.showRow(reply.places[0].row, this.wish ?? undefined);
  }

  async showRow(wanted: number, wish: () => void = () => void this.showRow(wanted), underItsParents = false): Promise<void> {
    const row = Math.min(wanted, this.info.total - 1);
    this.jobs.stop('place');
    this.wish = wish;
    this.cursor = row;
    this.changed();
    if (!this.rows.get(row)) {
      const { text } = piecesOf(wholeBlocks([row], this.info.total));
      const page = await this.run('place', signal => this.api.page(text, false, this.revision, signal), wish);
      if (!page) return;
      if (!this.isCurrent(page)) return this.reload();
      this.rows.add(page.rows);
    }
    this.wish = null;
    const shown = this.rows.get(row);
    if (!shown) return;
    const closed = this.rows.parentsOf(shown).filter(parent => this.isClosed(parent));
    if (closed.length > 0) this.refold(setClosed(this.folds, false, closed));
    const at = this.map.toVisible(row);
    this.jumpTo(!underItsParents && isInView(at, shown.depth, this.top, this.height) ? this.top : topToShow(at, shown.depth, this.height, 0));
  }

  async peek(row: number): Promise<void> {
    if (this.busy || this.rows.get(row)) return;
    const page = await this.jobs.run('place', signal => this.api.page(String(row), false, this.revision, signal), () => undefined);
    if (!page || !this.isCurrent(page)) return;
    this.rows.add(page.rows);
    this.changed();
  }

  get isCut(): boolean {
    return this.info.declared > this.info.classes;
  }

  async copyNames(row: OutlineRow): Promise<void> {
    this.say('Copying…');
    const names = await this.jobs.run('names', signal => this.api.names(row.id, this.revision, signal),
      () => this.say('The names could not be copied. Please try again.'));
    if (names) await this.copy(namesAsText(row, names), saidAfterCopying(names));
  }

  copy(text: string, done = 'Copied.'): Promise<void> {
    return toClipboard(text).then(() => this.say(done), () => this.say('Nothing was copied. The browser does not allow it on this page.'));
  }

  private say(text: string): void {
    clearTimeout(this.quiet ?? undefined);
    this.quiet = setTimeout(() => { this.said = ''; this.changed(); }, SAID_MS);
    this.said = text;
    this.changed();
  }

  search(text: string): Promise<void> {
    const wanted = text.trim().slice(0, LONGEST_SEARCH);
    if (wanted === this.text && this.searching !== 'failed') return Promise.resolve();
    this.drop();
    this.text = wanted;
    this.found = null;
    this.wentToMatch = false;
    return this.find();
  }

  private async find(): Promise<void> {
    this.searching = this.text ? 'searching' : 'idle';
    if (!this.text) this.jobs.stop('find');
    this.changed();
    if (!this.text || !this.revision) return;
    const reply = await this.jobs.run('find', signal => this.api.find(this.text, this.revision, signal), () => {
      this.found = null;
      this.searchFailed();
      this.changed();
    });
    if (!reply) return;
    if (!this.isCurrent(reply)) return this.reload();
    this.searching = 'idle';
    this.found = reply;
    this.changed();
    if (this.seeksInUpdate) return;
    const choose = this.matchWanted;
    this.matchWanted = null;
    if (choose) this.showMatch(choose());
  }

  private searchFailed(): void {
    this.searching = 'failed';
    this.matchWanted = null;
  }

  get seeksInUpdate(): boolean {
    return this.busy && this.found?.matches === 0;
  }

  get seeking(): boolean {
    return this.matchWanted !== null;
  }

  get match(): number {
    return this.found ? placeOf(this.found, this.cursor) : -1;
  }

  private get here(): number {
    const at = this.cursor < 0 ? -1 : this.map.toVisible(this.cursor);
    return at >= this.top && at < this.top + this.height ? this.cursor : this.map.toRow(Math.ceil(this.top));
  }

  step(by: 1 | -1): void {
    const choose = () => {
      if (!this.found || (!this.wentToMatch && this.found.first?.length)) return 0;
      return this.match >= 0 ? this.match + by : nextFrom(this.found, this.here, by);
    };
    if (this.searching === 'idle' && !this.seeksInUpdate) return this.showMatch(choose());
    this.matchWanted = choose;
    if (this.searching === 'failed') void this.find();
  }

  private showMatch(match: number): void {
    if (!this.found?.rows.length) return;
    this.wentToMatch = true;
    void this.showRow(rowOf(this.found, match), () => {
      this.matchWanted = () => Math.min(match, this.found ? countOf(this.found) : 0);
      void this.find();
    }, true);
  }

  needShape(): Promise<void> {
    this.shapeWanted = true;
    if (this.shape || !this.revision) return Promise.resolve();
    this.shaping ??= this.loadShape().finally(() => { this.shaping = null; });
    return this.shaping;
  }

  private async loadShape(): Promise<void> {
    const reply = await this.run('shape', signal => this.api.shape(this.revision, signal), () => void this.needShape());
    if (!reply) return;
    if (!this.isCurrent(reply)) return this.reload();
    this.shape = readShape(reply.shape);
    this.changed();
    this.finishClosing();
  }

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  private moved(): void {
    this.changed();
    if (this.timer) return;
    this.fill();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.fill();
    }, LOOK_EVERY_MS);
  }

  private within(top: number): number {
    return Math.max(0, Math.min(top, this.visible - this.height));
  }

  private jumpTo(top: number): void {
    this.top = this.within(top);
    this.jumped++;
    this.moved();
  }

  private fitRows(): void {
    const tallest = Math.min(TALLEST_LIST, MOST_REAL_PIXELS / (globalThis.devicePixelRatio || 1));
    const largest = Math.min(LARGEST_ROW, Math.floor(tallest / Math.max(1, this.visible)));
    this.exactRow = Math.min(largest, Math.max(SMALLEST_ROW, this.exactRow));
    this.rowHeight = Math.round(this.exactRow);
  }

  private refold(folds: Folds): void {
    const first = Math.floor(this.top);
    const row = this.map.toRow(first);
    this.folds = folds;
    this.map = foldMap(folds, this.shape);
    this.fitRows();
    this.top = this.map.toVisible(row) + this.top - first;
  }

  private readonly isCurrent = (reply: { revision: string; total?: number }): boolean =>
    reply.revision === this.revision && (reply.total ?? this.info.total) === this.info.total;

  private kept(): Kept {
    return (!this.revision && this.before) || remember(this);
  }

  private async run<T>(job: Job, work: (signal: AbortSignal) => Promise<T>, again: () => void): Promise<T | null> {
    const result = await this.jobs.run(job, work, text => {
      this.problem = { job, text, again };
      this.changed();
    });
    if (result !== null && this.problem?.job === job) this.problem = null;
    return result;
  }

  private fill(): void {
    if (this.visible === 0 || this.problem?.job === 'rows') return;
    const missing = (margin: number) =>
      rowsAround(this.map, this.visible, this.top, this.height, margin).filter(row => !this.rows.get(row));
    const onScreen = missing(0);
    if (this.asked && (onScreen.length === 0 || onScreen.some(row => this.asked!.rows.has(row)))) return;
    if (missing(NEAR).length > 0) void this.ask(piecesOf(wholeBlocks(missing(AHEAD), this.info.total)));
  }

  private async ask(pieces: Pieces): Promise<void> {
    this.asked = pieces;
    const page = await this.run('rows', signal => this.api.page(pieces.text, false, this.revision, signal), () => this.fill());
    if (this.asked !== pieces) return;
    this.asked = null;
    if (!page) return;
    if (!this.isCurrent(page)) return this.busy ? undefined : this.reload();
    this.rows.add(page.rows);
    if (this.rows.size > MOST_KEPT) this.rows.keepOnly([...rowsAround(this.map, this.visible, this.top, this.height, AHEAD), this.cursor]);
    this.changed();
    this.fill();
  }

  private async load(): Promise<void> {
    clearTimeout(this.retrying ?? undefined);
    this.busy = true;
    this.again = false;
    this.problem = null;
    this.jobs.stop('find', 'place', 'shape');
    this.changed();
    const done = await this.run('load', signal => this.arrange(signal), () => void this.load());
    this.busy = false;
    if (this.again) return this.load();
    if (!done && this.searching === 'searching') this.searchFailed();
    this.changed();
    if (!done) return this.loadLater();
    this.failures = 0;
    if (this.shapeWanted) void this.needShape();
    if (this.text) void this.find();
    this.wish?.();
    this.moved();
  }

  private loadLater(): void {
    if (this.problem?.job !== 'load' || this.failures >= MOST_RETRIES) return;
    this.retrying = setTimeout(() => { void this.load(); }, RETRY_MS * 2 ** this.failures++);
  }

  private async arrange(signal: AbortSignal): Promise<true> {
    let missed = 0;
    for (let attempt = 1; ; attempt++) {
      const { folds, cursor, top } = this;
      const next = await findAgain(this.api, this.kept(), this.isCurrent, signal);
      if (next === 'same') return true;
      const steady = top === this.top || attempt >= TRIES;
      if (next && steady && folds === this.folds && (cursor === this.cursor || attempt >= TRIES)) {
        const row = cursor === this.cursor ? undefined : this.rows.get(this.cursor);
        const wanted = row && { id: row.id, under: this.rows.get(row.parent)?.id };
        this.apply(next, this.top - top);
        if (wanted) this.wish ??= () => void this.reveal(wanted);
        return true;
      }
      if (next && attempt >= TRIES) await pause(PAUSE_MS, signal);
      if (!next && ++missed > 1) await pause(Math.min(LONGEST_WAIT_MS, WAIT_MS * (missed - 1)), signal);
    }
  }

  private apply({ page, folds, map, top, cursor, shape }: Arranged, scrolledMeanwhile: number): void {
    const { revision, rows, ...info } = page;
    this.jobs.stop('rows');
    this.asked = null;
    this.problem = null;
    this.found = null;
    this.searching = this.text ? 'searching' : 'idle';
    this.revision = revision;
    this.info = info;
    this.rows = new RowCache();
    this.rows.add(rows);
    this.folds = folds;
    this.map = map;
    this.cursor = cursor;
    this.shape = shape;
    this.fitRows();
    this.top = this.within(top + scrolledMeanwhile);
    this.jumped++;
  }
}
