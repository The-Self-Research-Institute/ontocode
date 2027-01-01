import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MOST_ASKED_FOR, nextAskedFor, NOTHING_ASKED, type AskedFor, type Node } from './askedFor';
import { groupsOf, useGroupsFirst, withAskedFor } from './GroupsFirst';

const cls = (id: string): Node => ({ id, type: 'class', label: id });
const members = Array.from({ length: 70 }, (_, i) => `e${i}`);
const nodes = ['g1', 'g2', 'lone', ...members].map(cls);
const edges = members.map((id, i) => ({ from: id, to: i < 40 ? 'g1' : 'g2', type: 'restriction' }));

const step = (before: AskedFor, graph: Node[], more: { total?: number; chosen?: string[]; centre?: string | null; scope?: string } = {}) => {
  const now = { scope: more.scope ?? 'p', nodes: graph, total: more.total ?? 0, chosen: more.chosen ?? [], centre: more.centre ?? null };
  const after = nextAskedFor(before, now);
  expect(nextAskedFor(after, now)).toBe(after);
  return after;
};
const opened = (graph = nodes) => step(step(NOTHING_ASKED, []), graph);

describe('classes the groups view must not hide', () => {
  const shownWith = (selected: string[], applies = true) => {
    let shown: string[] | null = null;
    const Probe = () => {
      const { groups } = useGroupsFirst({
        nodes, edges, applies, totalClasses: 0, project: 'p', draft: false, selected: new Set(selected), focused: null
      });
      shown = groups && [...groups.shown];
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    return shown;
  };

  it('draws a class that was chosen, next to the groups', () => {
    expect(shownWith([])).toEqual(['g1', 'g2']);
    expect(shownWith(['e5'])).toEqual(['g1', 'g2', 'e5']);
  });

  it('leaves the other views alone', () => {
    expect(shownWith(['e5'], false)).toBeNull();
  });

  it('asks for nothing when a drawing opens', () => {
    expect(opened().asked).toEqual([]);
  });

  it('asks for a class that was just created', () => {
    expect(step(opened(), [...nodes, cls('made')]).asked).toEqual(['made']);
  });

  it('asks for a deleted class that comes back with undo', () => {
    const deleted = step(opened(), nodes.filter(n => n.id !== 'e5'));
    expect(deleted.asked).toEqual([]);
    expect(step(deleted, [...nodes]).asked).toEqual(['e5']);
  });

  it('keeps a chosen class after the choice moves on, and the last class focused on', () => {
    const chosen = step(opened(), nodes, { chosen: ['e1'] });
    const after = step(step(chosen, nodes, { centre: 'e2' }), nodes);
    expect(after.asked).toEqual(['e1']);
    expect(after.centre).toBe('e2');
  });

  it('does not take classes that are only being loaded for new ones', () => {
    const part = step(step(NOTHING_ASKED, []), nodes.slice(0, 30), { total: nodes.length });
    expect(step(part, nodes, { total: nodes.length }).asked).toEqual([]);
  });

  it('does not take another project or draft for new classes', () => {
    const left = step(opened(), nodes, { scope: 'q' });
    expect(step(left, [...nodes, cls('other')], { scope: 'q' }).asked).toEqual([]);
  });

  it('does not take reasoner results for new classes', () => {
    const inferred = [...nodes.map(n => ({ ...n, metadata: { inferred: true } }))];
    const both = [...nodes, { ...cls('worked-out'), metadata: { assertion: 'inferred' } }];
    expect(step(step(step(opened(), inferred), both), [...nodes]).asked).toEqual([]);
  });

  it('leaves a big import to the groups and never draws more than the limit', () => {
    const many = Array.from({ length: MOST_ASKED_FOR + 1 }, (_, i) => cls(`i${i}`));
    expect(step(opened(), [...nodes, ...many]).asked).toEqual([]);
    const chosen = step(opened(), nodes, { chosen: nodes.map(n => n.id) });
    expect(chosen.asked).toHaveLength(MOST_ASKED_FOR);
  });
});

describe('withAskedFor', () => {
  const groups = groupsOf(nodes, edges)!;

  it('adds only classes that exist and keeps the group numbers', () => {
    const more = withAskedFor(groups, ['e5', 'gone', 'g1'], nodes);
    expect([...more.shown]).toEqual(['g1', 'g2', 'e5']);
    expect(more.counts).toBe(groups.counts);
    expect(more.found).toBe(2);
  });

  it('gives back the same groups when nothing is added, so the drawing is not redone', () => {
    expect(withAskedFor(groups, ['g1', 'gone'], nodes)).toBe(groups);
  });
});
