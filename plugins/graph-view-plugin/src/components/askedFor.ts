import { isInferredEntity } from '../utils/inferred';

export type Node = { id: string; type?: string; label?: string; metadata?: Record<string, any> };

export const THING = 'http://www.w3.org/2002/07/owl#Thing';
export const MOST_ASKED_FOR = 50;

export interface AskedFor {
  scope: string;
  stale: ReadonlyArray<Node> | null;
  nodes: ReadonlyArray<Node> | null;
  total: number;
  known: ReadonlySet<string> | null;
  asked: ReadonlyArray<string>;
  centre: string | null;
}

interface Now {
  scope: string;
  nodes: ReadonlyArray<Node>;
  total: number;
  chosen: ReadonlyArray<string>;
  centre: string | null;
}

export const NOTHING_ASKED: AskedFor = { scope: '', stale: null, nodes: null, total: 0, known: null, asked: [], centre: null };

const statedClasses = (nodes: ReadonlyArray<Node>): Set<string> =>
  new Set(nodes.filter(n => n.type === 'class' && n.id !== THING && !isInferredEntity(n)).map(n => n.id));

function knownNow(before: AskedFor, { nodes, total }: Now): ReadonlySet<string> | null {
  if (nodes === before.stale || nodes.length === 0) return null;
  const classes = statedClasses(nodes);
  if (classes.size === 0) return before.known;
  return classes.size < total ? null : classes;
}

export function nextAskedFor(previous: AskedFor, now: Now): AskedFor {
  const before = previous.scope === now.scope ? previous : { ...NOTHING_ASKED, scope: now.scope, stale: now.nodes };
  const isSameGraph = before.nodes === now.nodes && before.total === now.total;
  const known = isSameGraph ? before.known : knownNow(before, now);
  const added = known && before.known && known !== before.known ? [...known].filter(id => !before.known!.has(id)) : [];
  const chosen = now.chosen.slice(-MOST_ASKED_FOR).filter(id => !before.asked.includes(id));
  const more = [...(added.length > MOST_ASKED_FOR ? [] : added), ...chosen];
  const centre = now.centre ?? before.centre;
  if (isSameGraph && more.length === 0 && centre === before.centre) return before;
  const asked = more.length === 0 ? before.asked : [...new Set([...before.asked.filter(id => !more.includes(id)), ...more])].slice(-MOST_ASKED_FOR);
  return { ...before, nodes: now.nodes, total: now.total, known, asked, centre };
}
