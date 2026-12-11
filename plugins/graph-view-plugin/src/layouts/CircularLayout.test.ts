import { describe, expect, it } from 'vitest';
import { applyCircularLayout } from './CircularLayout';
import type { NodeType, OntologyNode } from '../types';

const node = (id: string, type: NodeType, label = id): OntologyNode => ({ id, label, type }) as OntologyNode;
const options = { width: 200, height: 200, radius: 50 };

function firstPlaced(nodes: OntologyNode[], sortBy: 'type' | 'name' | 'none' = 'type'): string {
  const positions = applyCircularLayout(nodes, [], { ...options, sortBy });
  const start = { x: 100 + 50, y: 100 };
  let best = nodes[0].id;
  let bestDistance = Infinity;
  for (const [id, point] of positions) {
    const distance = Math.hypot(point.x - start.x, point.y - start.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

describe('circular layout ordering', () => {
  it('puts classes first when sorting by type', () => {
    expect(firstPlaced([node('i', 'individual'), node('c', 'class'), node('p', 'property')])).toBe('c');
  });

  it('keeps the order class, property, object property, data property, individual', () => {
    const nodes = [node('ind', 'individual'), node('dp', 'dataProperty'), node('op', 'objectProperty'), node('p', 'property'), node('c', 'class')];
    const positions = applyCircularLayout(nodes, [], { ...options, sortBy: 'type' });
    const angleOf = (id: string) => {
      const point = positions.get(id)!;
      const angle = Math.atan2(point.y - 100, point.x - 100);
      return angle < 0 ? angle + 2 * Math.PI : angle;
    };
    const order = ['c', 'p', 'op', 'dp', 'ind'];
    for (let i = 1; i < order.length; i++) {
      expect(angleOf(order[i])).toBeGreaterThan(angleOf(order[i - 1]));
    }
  });

  it('puts a set operator after the other types and still places it', () => {
    const positions = applyCircularLayout([node('s', 'setOperator'), node('c', 'class')], [], { ...options, sortBy: 'type' });
    expect(positions.size).toBe(2);
    expect(firstPlaced([node('s', 'setOperator'), node('c', 'class')])).toBe('c');
  });

  it('sorts by name when asked', () => {
    expect(firstPlaced([node('b', 'class', 'Banana'), node('a', 'class', 'Apple')], 'name')).toBe('a');
  });

  it('keeps the given order when not sorting', () => {
    expect(firstPlaced([node('z', 'individual'), node('c', 'class')], 'none')).toBe('z');
  });

  it('places every node once and handles no nodes at all', () => {
    expect(applyCircularLayout([], [], options).size).toBe(0);
    const many = Array.from({ length: 25 }, (_, i) => node(`n${i}`, 'class'));
    expect(applyCircularLayout(many, [], options).size).toBe(25);
  });
});
