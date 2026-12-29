import type Graph from 'graphology';
import type { Placement, Point } from './steadyLayout';

export const OPENING_MS = 2500;
export const CLICK_MS = 450;
export const SLIDE_MS = 900;
export const MAX_ANIMATED = 1500;
const ONE_LEVEL_MS = 700;
const LONGEST_STEP_MS = 50;

export interface Growth {
  finish: () => void;
  elapsed: () => number;
  kept: Set<string>;
  before: ReadonlyMap<string, Point>;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;

export function growIn(
  graph: Graph, placement: Placement, kept: Set<string>, onEnd: () => void = () => {}, resumeAt = 0, before: ReadonlyMap<string, Point> = new Map()
): Growth | null {
  const moving = graph.nodes().filter(id => !kept.has(id) && placement.positions.has(id));
  if (moving.length === 0 || graph.order > MAX_ANIMATED) return null;

  const depthOf = (id: string) => placement.depths.get(id) ?? 0;
  const depths = moving.filter(id => !before.has(id)).map(depthOf);
  const first = depths.reduce((a, b) => Math.min(a, b), Infinity);
  const levels = Math.max(0, depths.reduce((a, b) => Math.max(a, b), 0) - first);
  const total = before.size > 0 ? SLIDE_MS : kept.size === 0 ? OPENING_MS : CLICK_MS;
  const each = levels === 0 ? Math.min(total, ONE_LEVEL_MS) : Math.max(total / (levels + 1), Math.min(ONE_LEVEL_MS, total * 0.4));
  const wait = levels === 0 ? 0 : (total - each) / levels;
  const moves = new Map<string, { from: Point; to: Point; smallest: number; size: number; delay: number; lasts: number }>();
  for (const id of moving) {
    const to = placement.positions.get(id)!;
    const size = graph.getNodeAttribute(id, 'size') as number;
    const known = before.get(id);
    const anchor = placement.anchors.get(id);
    moves.set(id, known
      ? { from: known, to, smallest: size, size, delay: 0, lasts: total }
      : { from: (anchor && placement.positions.get(anchor)) || to, to, smallest: 0, size, delay: (depthOf(id) - first) * wait, lasts: each });
  }

  const show = (elapsed: number) => {
    graph.updateEachNodeAttributes((id, attrs) => {
      const move = moves.get(id);
      if (!move) return attrs;
      const t = ease(Math.min(1, Math.max(0, (elapsed - move.delay) / move.lasts)));
      return {
        ...attrs,
        x: move.from.x + (move.to.x - move.from.x) * t,
        y: move.from.y + (move.to.y - move.from.y) * t,
        size: move.smallest + (move.size - move.smallest) * t
      };
    }, { attributes: ['x', 'y', 'size'] });
  };

  let frame: number | null = null;
  let last: number | null = null;
  let ended = false;
  let shown = resumeAt;
  const finish = () => {
    if (ended) return;
    ended = true;
    if (frame != null) cancelAnimationFrame(frame);
    show(Infinity);
    onEnd();
  };
  const step = (now: number) => {
    shown += Math.min(LONGEST_STEP_MS, last === null ? 0 : Math.max(0, now - last));
    last = now;
    if (shown >= total) {
      finish();
      return;
    }
    show(shown);
    frame = requestAnimationFrame(step);
  };
  show(resumeAt);
  frame = requestAnimationFrame(step);
  return { finish, elapsed: () => shown, kept, before };
}
