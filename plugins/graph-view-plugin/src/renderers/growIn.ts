import type Graph from 'graphology';
import type { Placement, Point } from './steadyLayout';

export const OPENING_MS = 2500;
export const CLICK_MS = 450;
export const MAX_ANIMATED = 1500;
const ONE_LEVEL_MS = 700;
const LONGEST_STEP_MS = 50;

export interface Growth {
  finish: () => void;
  elapsed: () => number;
  kept: Set<string>;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;

export function growIn(graph: Graph, placement: Placement, kept: Set<string>, onEnd: () => void = () => {}, resumeAt = 0): Growth | null {
  const fresh = graph.nodes().filter(id => !kept.has(id) && placement.positions.has(id));
  if (fresh.length === 0 || graph.order > MAX_ANIMATED) return null;

  const depths = fresh.map(id => placement.depths.get(id) ?? 0);
  const first = depths.reduce((a, b) => Math.min(a, b), Infinity);
  const levels = depths.reduce((a, b) => Math.max(a, b), 0) - first;
  const total = kept.size === 0 ? OPENING_MS : CLICK_MS;
  const each = levels === 0 ? Math.min(total, ONE_LEVEL_MS) : Math.max(total / (levels + 1), Math.min(ONE_LEVEL_MS, total * 0.4));
  const wait = levels === 0 ? 0 : (total - each) / levels;
  const moves = new Map<string, { from: Point; to: Point; size: number; delay: number }>();
  fresh.forEach((id, i) => {
    const to = placement.positions.get(id)!;
    const anchor = placement.anchors.get(id);
    moves.set(id, {
      from: (anchor && placement.positions.get(anchor)) || to,
      to,
      size: graph.getNodeAttribute(id, 'size') as number,
      delay: (depths[i] - first) * wait
    });
  });

  const show = (elapsed: number) => {
    graph.updateEachNodeAttributes((id, attrs) => {
      const move = moves.get(id);
      if (!move) return attrs;
      const t = ease(Math.min(1, Math.max(0, (elapsed - move.delay) / each)));
      return {
        ...attrs,
        x: move.from.x + (move.to.x - move.from.x) * t,
        y: move.from.y + (move.to.y - move.from.y) * t,
        size: move.size * t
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
  return { finish, elapsed: () => shown, kept };
}
