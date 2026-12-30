import { describe, expect, it } from 'vitest';
import { litOnly, pickHubNames } from './hubNames';

const circle = (label: string, x: number, size: number) => ({ label, x, y: 0, size });
const radius = (c: { size: number }) => c.size;
const seen = (k: number) => ({ x: 100, y: 100, k, width: 1000, height: 600 });

describe('names beside the circles when zoomed out', () => {
  it('names nothing while the circle can still be read, however far out', () => {
    expect(pickHubNames([circle('binding', 0, 120)], radius, seen(0.4))).toEqual([]);
    expect(pickHubNames([circle('binding', 0, 60)], radius, seen(0.8))).toEqual([]);
  });

  it('puts the name beside its circle at the same size on screen', () => {
    const [name] = pickHubNames([circle('binding', 0, 60)], radius, seen(0.2));
    expect(name.x).toBeGreaterThan(60);
    expect(name.size * 0.2).toBeCloseTo(12);
  });

  it('gives a crowded spot to the bigger circle', () => {
    const names = pickHubNames([circle('small', 10, 20), circle('binding', 0, 60), circle('far', 2000, 30)], radius, seen(0.2));
    expect(names.map(n => n.text)).toEqual(['binding', 'far']);
  });

  it('spends names only on what is in view, so zooming in shows more', () => {
    expect(pickHubNames([circle('off screen', 90000, 60)], radius, seen(0.2))).toEqual([]);
  });

  it('shortens a very long name', () => {
    expect(pickHubNames([circle('a'.repeat(90), 0, 60)], radius, seen(0.2))[0].text).toHaveLength(24);
  });
});

describe('names while some circles are faded', () => {
  const group = (data: unknown, group = '', shape = '') => ({ __data__: data, style: { opacity: group }, querySelector: () => ({ style: { opacity: shape } }) });

  it('drops the names of faded circles', () => {
    const [chosen, away, hovered] = [{}, {}, {}];
    expect(litOnly([chosen, away, hovered], [group(chosen), group(away, '0.1'), group(hovered, '1', '0.3')])).toEqual([chosen]);
  });
});

describe('room for a name', () => {
  it('never writes one across another circle, even a faded one', () => {
    const [named, beside] = [circle('binding', 0, 60), circle('neighbour', 200, 60)];
    expect(pickHubNames([named], radius, seen(0.2))).toHaveLength(1);
    expect(pickHubNames([named], radius, seen(0.2), [named, beside])).toEqual([]);
  });
});
