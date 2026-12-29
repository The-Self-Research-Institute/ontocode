import { describe, expect, it } from 'vitest';
import Graph from 'graphology';
import type { EdgeDisplayData, NodeDisplayData } from 'sigma/types';
import { noNames } from './clearNames';
import {
  bestMatch,
  buildSigmaOptions,
  createEdgeReducer,
  createNodeReducer,
  matchesQuery,
  networkColors,
  type HighlightSources
} from './sigmaOptions';

const sources = (overrides: Partial<{ [K in keyof HighlightSources]: HighlightSources[K]['current'] }> = {}): HighlightSources => ({
  hovered: { current: overrides.hovered ?? null },
  hoveredNeighbors: { current: overrides.hoveredNeighbors ?? new Set() },
  searchDim: { current: overrides.searchDim ?? null },
  emphasized: { current: overrides.emphasized ?? null },
  askAnswers: { current: overrides.askAnswers ?? null },
  communitiesOn: { current: overrides.communitiesOn ?? false },
  insights: { current: overrides.insights ?? { communities: {} } },
  colorGroups: { current: overrides.colorGroups ?? [] },
  selected: { current: overrides.selected },
  names: { current: overrides.names ?? noNames() }
});

const nodeData = (label: string) => ({ label, color: '#123456' }) as NodeDisplayData;
const edgeData = {} as EdgeDisplayData;

const chain = () => {
  const graph = new Graph({ multi: true, type: 'directed' });
  ['a', 'b', 'c', 'd'].forEach(id => graph.addNode(id, { label: id }));
  graph.addEdgeWithKey('ab', 'a', 'b');
  graph.addEdgeWithKey('bc', 'b', 'c');
  graph.addEdgeWithKey('cd', 'c', 'd');
  return graph;
};

describe('buildSigmaOptions', () => {
  it('gives light labels on the dark theme and dark labels on the light theme', () => {
    const dark = buildSigmaOptions(true, 10, true, sources());
    const light = buildSigmaOptions(false, 10, true, sources());
    const darkNodes = dark.styles?.nodes as Array<Record<string, unknown>>;
    const lightNodes = light.styles?.nodes as Array<Record<string, unknown>>;
    expect(darkNodes[1].labelColor).toBe('#e7e9f0');
    expect(darkNodes[1].backdropColor).toBe('#1f2937');
    expect(lightNodes[1].labelColor).toBe('#1f2430');
    expect(lightNodes[1].backdropColor).toBe('#ffffff');
  });

  it('keeps sigma defaults first so positions, sizes and colours still come from attributes', () => {
    const options = buildSigmaOptions(false, 10, true, sources());
    const nodes = options.styles?.nodes as Array<Record<string, unknown>>;
    const edges = options.styles?.edges as Array<Record<string, unknown>>;
    expect(nodes[0]).toHaveProperty('x');
    expect(nodes[0]).toHaveProperty('color');
    expect(edges[0]).toHaveProperty('color');
  });

  it('declares an arrow head and uses it on every edge', () => {
    const options = buildSigmaOptions(true, 10, true, sources());
    const extremities = options.primitives?.edges?.extremities ?? [];
    expect(extremities.length).toBe(1);
    expect(options.primitives?.edges?.defaultHead).toBe('arrow');
    expect((options.styles?.edges as Array<Record<string, unknown>>)[1].head).toBe('arrow');
  });

  it('passes settings in the sigma 4 shape with drag, edge labels and fixed pixel sizes', () => {
    const settings = buildSigmaOptions(true, 10, true, sources()).settings ?? {};
    expect(settings.enableNodeDrag).toBe(true);
    expect(settings.renderEdgeLabels).toBe(true);
    expect(settings.enableEdgeEvents).toBe(true);
    expect(settings.itemSizesReference).toBe('screen');
    expect(settings.enableCameraMouseRotation).toBe(false);
  });

  it('shows fewer labels on large graphs', () => {
    const small = buildSigmaOptions(true, 100, true, sources()).settings ?? {};
    const large = buildSigmaOptions(true, 5000, false, sources()).settings ?? {};
    expect(small.labelDensity).toBe(0.7);
    expect(large.labelDensity).toBe(0.5);
    expect(large.labelRenderedSizeThreshold).toBe(7);
    expect(large.enableEdgeEvents).toBe(false);
  });

  it('attaches both reducers', () => {
    const options = buildSigmaOptions(true, 10, true, sources());
    expect(typeof options.nodeReducer).toBe('function');
    expect(typeof options.edgeReducer).toBe('function');
  });
});

describe('createNodeReducer', () => {
  const dimmed = networkColors(true).dimmed;

  it('leaves nodes alone when nothing is hovered, focused or selected', () => {
    expect(createNodeReducer(sources(), true)('a', nodeData('a'))).toEqual({});
  });

  it('fades nodes outside the hovered neighbourhood and hides their labels', () => {
    const reduce = createNodeReducer(sources({ hovered: 'b', hoveredNeighbors: new Set(['a', 'c']) }), true);
    expect(reduce('d', nodeData('d'))).toEqual({ color: dimmed, labelVisibility: 'hidden' });
    expect(reduce('a', nodeData('a'))).toEqual({});
    expect(reduce('b', nodeData('b'))).toEqual({});
  });

  it('hides a crowded name, but never that of the class pointed at or selected', () => {
    const names = { ...noNames(), hidden: new Set(['a', 'b', 'c']) };
    const reduce = createNodeReducer(sources({ names, hovered: 'b', hoveredNeighbors: new Set(['a', 'c']), selected: new Set(['c']) }), true);
    expect(reduce('a', nodeData('a')).labelVisibility).toBe('hidden');
    expect(reduce('b', nodeData('b')).labelVisibility).toBeUndefined();
    expect(reduce('c', nodeData('c')).labelVisibility).toBe('visible');
  });

  it('writes a name on the side that was free', () => {
    const names = { ...noNames(), sides: new Map([['a', 'left' as const]]) };
    const reduce = createNodeReducer(sources({ names }), true);
    expect(reduce('a', nodeData('a'))).toEqual({ labelPosition: 'left' });
    expect(reduce('b', nodeData('b'))).toEqual({});
  });

  it('shows every name in a small focus, but not in a big one', () => {
    const many = Array.from({ length: 61 }, (_, i) => `n${i}`);
    const small = createNodeReducer(sources({ emphasized: new Set(['a', 'b']), askAnswers: new Set(['a']) }), true);
    const big = createNodeReducer(sources({ emphasized: new Set(['a', ...many]), askAnswers: new Set(['a']) }), true);
    expect(small('b', nodeData('b'))).toEqual({ zIndex: 1, labelVisibility: 'visible' });
    expect(big('n1', nodeData('n1'))).toEqual({ zIndex: 1 });
  });

  it('fades nodes outside the search focus and lifts the ones inside', () => {
    const reduce = createNodeReducer(sources({ searchDim: new Set(['a']) }), false);
    expect(reduce('b', nodeData('b'))).toEqual({ color: networkColors(false).dimmed, labelVisibility: 'hidden', zIndex: 0 });
    expect(reduce('a', nodeData('a'))).toEqual({ zIndex: 2 });
  });

  it('search focus wins over insight emphasis', () => {
    const reduce = createNodeReducer(sources({ searchDim: new Set(['a']), emphasized: new Set(['b']) }), true);
    expect(reduce('b', nodeData('b')).color).toBe(dimmed);
  });

  it('emphasises insight nodes, and only answer nodes when the Ask mode has answers', () => {
    const insight = createNodeReducer(sources({ emphasized: new Set(['a', 'b']) }), true);
    expect(insight('a', nodeData('a'))).toMatchObject({ highlighted: true, labelVisibility: 'visible', backdropVisibility: 'visible', zIndex: 2 });
    const ask = createNodeReducer(sources({ emphasized: new Set(['a', 'b']), askAnswers: new Set(['b']) }), true);
    expect(ask('a', nodeData('a'))).toEqual({ zIndex: 1, labelVisibility: 'visible' });
    expect(ask('b', nodeData('b')).highlighted).toBe(true);
  });

  it('colours communities, and a pinned colour group wins over them', () => {
    const reduce = createNodeReducer(sources({
      communitiesOn: true,
      insights: { communities: { a: 0, b: 13 } },
      colorGroups: [{ query: 'sensor*quality', color: '#16a34a' }]
    }), true);
    expect(reduce('a', nodeData('plain')).color).toBe('#4e79a7');
    expect(reduce('b', nodeData('plain')).color).toBe('#f28e2b');
    expect(reduce('a', nodeData('Sensor reading quality')).color).toBe('#16a34a');
  });

  it('highlights a selected node even while another node is hovered', () => {
    const reduce = createNodeReducer(sources({ hovered: 'a', selected: new Set(['d']) }), true);
    expect(reduce('d', nodeData('d'))).toMatchObject({ highlighted: true, labelVisibility: 'visible' });
  });
});

describe('createEdgeReducer', () => {
  it('hides edge labels and keeps edges visible when nothing is hovered', () => {
    const graph = chain();
    expect(createEdgeReducer(sources())('ab', edgeData, {}, {}, {}, graph)).toEqual({ labelVisibility: 'hidden' });
  });

  it('shows only the hovered node edges, with their labels', () => {
    const graph = chain();
    const reduce = createEdgeReducer(sources({ hovered: 'b' }));
    expect(reduce('ab', edgeData, {}, {}, {}, graph)).toEqual({});
    expect(reduce('bc', edgeData, {}, {}, {}, graph)).toEqual({});
    expect(reduce('cd', edgeData, {}, {}, {}, graph)).toEqual({ labelVisibility: 'hidden', visibility: 'hidden' });
  });

  it('hides edges that leave the focus set', () => {
    const graph = chain();
    const reduce = createEdgeReducer(sources({ searchDim: new Set(['a', 'b']) }));
    expect(reduce('ab', edgeData, {}, {}, {}, graph).visibility).toBeUndefined();
    expect(reduce('bc', edgeData, {}, {}, {}, graph).visibility).toBe('hidden');
  });

  it('copes with a hovered node that was removed from the graph', () => {
    const graph = chain();
    const reduce = createEdgeReducer(sources({ hovered: 'gone' }));
    expect(reduce('ab', edgeData, {}, {}, {}, graph)).toEqual({ labelVisibility: 'hidden', visibility: 'hidden' });
  });
});

describe('bestMatch', () => {
  it('prefers the exact name, then one that starts with the text, then the shortest', () => {
    const names: Array<[string, string]> = [['1', 'host cell nucleus'], ['2', 'nucleus organization'], ['3', 'Nucleus'], ['4', 'nucleus part']];
    expect(bestMatch(names, 'nucleus')).toBe('3');
    expect(bestMatch(names.filter(([id]) => id !== '3'), 'nucleus')).toBe('4');
    expect(bestMatch(names, 'cell nucleus')).toBe('1');
    expect(bestMatch(names, 'kidney')).toBeNull();
  });
});

describe('matchesQuery', () => {
  it('matches substrings and ordered wildcards, ignoring case', () => {
    expect(matchesQuery('GreenPepperTopping', 'pepper')).toBe(true);
    expect(matchesQuery('Sensor reading quality', 'sensor*quality')).toBe(true);
    expect(matchesQuery('quality of sensor', 'sensor*quality')).toBe(false);
  });
});
