import React, { useEffect, useMemo, useState } from 'react';
import { nextAskedFor, NOTHING_ASKED, THING, type Node } from './askedFor';

type Edge = { from: string; to: string; type?: string };

const LARGE = 60;
const LEAST_MEMBERS = 3;
export const GROUP_PAGE = 12;
export const RING_PAGE = 50;
const ONE_WAY = new Set(['subClassOf', 'restriction']);
const BOTH_WAYS = new Set(['equivalentClass', 'propertyRelation']);

export interface Groups {
  shown: ReadonlySet<string>;
  counts: ReadonlyMap<string, number>;
  classes: number;
  found: number;
}

export function groupsOf(nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>, limit = GROUP_PAGE): Groups | null {
  const classes = new Set(nodes.filter(n => n.type === 'class' && n.id !== THING).map(n => n.id));
  if (classes.size <= LARGE) return null;
  const members = new Map<string, Set<string>>();
  const join = (group: string, member: string) => members.set(group, (members.get(group) ?? new Set<string>()).add(member));
  for (const { from, to, type = '' } of edges) {
    if (from === to || !classes.has(from) || !classes.has(to)) continue;
    if (ONE_WAY.has(type) || BOTH_WAYS.has(type)) join(to, from);
    if (BOTH_WAYS.has(type)) join(from, to);
  }
  const every = [...members].filter(([, list]) => list.size >= LEAST_MEMBERS)
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
  const groups = every.slice(0, limit);
  if (groups.length < 2) return null;
  return {
    shown: new Set(groups.map(([id]) => id)),
    counts: new Map(groups.map(([id, list]) => [id, list.size])),
    classes: classes.size,
    found: every.length
  };
}

export function withAskedFor(groups: Groups, asked: ReadonlyArray<string>, nodes: ReadonlyArray<Node>): Groups {
  const wanted = new Set(asked.filter(id => !groups.shown.has(id)));
  const extra = wanted.size > 0 ? nodes.filter(n => wanted.has(n.id)) : [];
  return extra.length > 0 ? { ...groups, shown: new Set([...groups.shown, ...extra.map(n => n.id)]) } : groups;
}

export function firstOfRing(ring: ReadonlySet<string>, centre: string, limit: number, nodes: ReadonlyArray<Node>): Set<string> {
  if (ring.size - 1 <= limit) return new Set(ring);
  const names = new Map(nodes.map(n => [n.id, n.label ?? n.id]));
  const around = [...ring].filter(id => id !== centre)
    .sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b, undefined, { numeric: true }));
  return new Set([centre, ...around.slice(0, limit)]);
}

interface Options {
  nodes: ReadonlyArray<Node>;
  edges: ReadonlyArray<Edge>;
  applies: boolean;
  totalClasses: number;
  project: string;
  draft: boolean;
  selected: ReadonlySet<string>;
  focused: string | null;
}

const NONE: string[] = [];
const DRAWN_WHEN_CHOSEN = new Set(['class', 'individual']);

export function useGroupsFirst({ nodes, edges, applies, totalClasses, project, draft, selected, focused }: Options) {
  const [everything, setEverything] = useState(false);
  const [limit, setLimit] = useState(GROUP_PAGE);
  useEffect(() => { setEverything(false); setLimit(GROUP_PAGE); }, [project]);
  const found = useMemo(() => (applies ? groupsOf(nodes, edges, limit) : null), [applies, nodes, edges, limit]);
  const whole = found && found.classes >= totalClasses ? found : null;
  const inGroups = whole && !everything ? whole : null;
  const chosen = useMemo(() => (inGroups && selected.size > 0
    ? nodes.filter(n => selected.has(n.id) && DRAWN_WHEN_CHOSEN.has(n.type ?? '') && !inGroups.shown.has(n.id)).map(n => n.id)
    : NONE), [inGroups, selected, nodes]);
  const [before, setBefore] = useState(NOTHING_ASKED);
  const now = nextAskedFor(before, { scope: `${project}|${draft}`, nodes, total: totalClasses, chosen, centre: focused });
  if (now !== before) setBefore(now);
  const { asked, centre } = now;
  const groups = useMemo(() => inGroups && withAskedFor(inGroups, centre ? [...asked, centre] : asked, nodes), [inGroups, asked, centre, nodes]);
  return { groups, available: whole, everything, setEverything, showMore: () => setLimit(shown => shown + GROUP_PAGE) };
}

const panel = (dark: boolean): React.CSSProperties => ({
  position: 'absolute', left: 12, top: 56, zIndex: 5, maxWidth: 300, padding: '8px 10px', borderRadius: 8, fontSize: 12,
  color: dark ? '#e2e8f0' : '#1f2937', background: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#374151' : '#d1d5db'}`
});

const action: React.CSSProperties = { all: 'unset', cursor: 'pointer', marginTop: 6, padding: '4px 10px', borderRadius: 6, color: '#ffffff', background: '#2563eb', display: 'inline-block' };

export function GroupsNotice({ dark, groups, everything, total, onChoose, onMore }: {
  dark: boolean; groups: Groups; everything: boolean; total: number; onChoose: (everything: boolean) => void; onMore: () => void;
}) {
  const hidden = groups.found - groups.shown.size;
  return (
    <div data-testid="vowl-groups" style={panel(dark)}>
      {!everything && (
        <div>
          {hidden > 0 ? `${groups.shown.size} biggest of ${groups.found} groups` : `${groups.found} groups`}. Click one to see inside.
        </div>
      )}
      {!everything && hidden > 0 && (
        <button type="button" style={{ ...action, marginRight: 6 }} onClick={onMore}>Show {Math.min(GROUP_PAGE, hidden)} more</button>
      )}
      <button type="button" style={action} onClick={() => onChoose(!everything)}>
        {everything ? 'Back to groups' : `Show all ${total} (crowded)`}
      </button>
    </div>
  );
}

export function RingMore({ dark, shown, total, onMore }: { dark: boolean; shown: number; total: number; onMore: () => void }) {
  return (
    <div data-testid="vowl-ring-more" style={panel(dark)}>
      <div>Showing {shown} of {total} linked classes.</div>
      <button type="button" style={action} onClick={onMore}>Show {Math.min(RING_PAGE, total - shown)} more</button>
    </div>
  );
}
