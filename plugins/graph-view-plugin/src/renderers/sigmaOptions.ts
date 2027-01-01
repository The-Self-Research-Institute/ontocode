import type { AbstractGraph } from 'graphology-types';
import { DEFAULT_STYLES } from 'sigma';
import { extremityArrow } from 'sigma/rendering';
import type { EdgeDisplayData, NodeDisplayData, SigmaOptions } from 'sigma/types';
import type { Names } from './clearNames';

export interface ColorGroup {
  query: string;
  color: string;
}

export const COMMUNITY_PALETTE = [
  '#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#b07aa1', '#76b7b2',
  '#edc948', '#ff9da7', '#9c755f', '#86bcb6', '#d37295', '#a0cbe8'
];

export function matchesQuery(label: string, query: string): boolean {
  const l = label.toLowerCase();
  const q = query.toLowerCase();
  if (!q.includes('*')) return l.includes(q);
  const parts = q.split('*').filter(Boolean);
  let idx = 0;
  for (const part of parts) {
    const found = l.indexOf(part, idx);
    if (found === -1) return false;
    idx = found + part.length;
  }
  return true;
}

export function bestMatch(names: Iterable<[id: string, name: string]>, query: string): string | null {
  let best: { id: string; rank: number; length: number } | null = null;
  for (const [id, name] of names) {
    if (!matchesQuery(name, query)) continue;
    const lower = name.toLowerCase();
    const rank = lower === query ? 0 : lower.startsWith(query) ? 1 : 2;
    if (!best || rank < best.rank || (rank === best.rank && name.length < best.length)) best = { id, rank, length: name.length };
  }
  return best?.id ?? null;
}

type Ref<T> = { current: T };

export interface HighlightSources {
  hovered: Ref<string | null>;
  hoveredNeighbors: Ref<Set<string>>;
  searchDim: Ref<Set<string> | null>;
  emphasized: Ref<Set<string> | null>;
  askAnswers: Ref<Set<string> | null>;
  communitiesOn: Ref<boolean>;
  insights: Ref<{ communities: Record<string, number> }>;
  colorGroups: Ref<ColorGroup[]>;
  selected: Ref<Set<string> | undefined>;
  names: Ref<Names>;
}

export function networkColors(dark: boolean) {
  return {
    label: dark ? '#e7e9f0' : '#1f2430',
    edgeLabel: dark ? '#9aa7b8' : '#64748b',
    backdrop: dark ? '#1f2937' : '#ffffff',
    dimmed: dark ? '#2a3341' : '#e5e7eb',
    canvas: dark ? '#0f172a' : '#ffffff'
  };
}

const MOST_NAMED = 60;

const EMPHASIS: Partial<NodeDisplayData> = {
  highlighted: true,
  labelVisibility: 'visible',
  backdropVisibility: 'visible'
};

export function createNodeReducer(sources: HighlightSources, dark: boolean) {
  const dimmed = networkColors(dark).dimmed;
  return (node: string, data: NodeDisplayData): Partial<NodeDisplayData> => {
    const res: Partial<NodeDisplayData> = {};
    if (sources.communitiesOn.current) {
      const community = sources.insights.current.communities[node];
      if (community != null) res.color = COMMUNITY_PALETTE[community % COMMUNITY_PALETTE.length];
    }
    const label = String(data.label ?? '');
    const group = sources.colorGroups.current.find(g => matchesQuery(label, g.query));
    if (group) res.color = group.color;
    const searchDim = sources.searchDim.current;
    const focusSet = searchDim ?? sources.emphasized.current;
    const hovered = sources.hovered.current;
    if (focusSet && !focusSet.has(node)) {
      Object.assign(res, { color: dimmed, labelVisibility: 'hidden', zIndex: 0 });
    } else if (focusSet) {
      const answers = sources.askAnswers.current;
      if (searchDim) {
        res.zIndex = 2;
      } else if (!answers || answers.has(node)) {
        Object.assign(res, EMPHASIS, { zIndex: 2 });
      } else {
        res.zIndex = 1;
        if (focusSet.size <= MOST_NAMED) res.labelVisibility = 'visible';
      }
    } else if (hovered && node !== hovered && !sources.hoveredNeighbors.current.has(node)) {
      Object.assign(res, { color: dimmed, labelVisibility: 'hidden' });
    }
    const isSelected = sources.selected.current?.has(node);
    if (isSelected) Object.assign(res, EMPHASIS);
    const { hidden, sides } = sources.names.current;
    if (!isSelected && node !== hovered && hidden.has(node)) {
      Object.assign(res, { labelVisibility: 'hidden', backdropVisibility: 'hidden' });
    }
    if (sides.has(node)) res.labelPosition = sides.get(node);
    return res;
  };
}

export function createEdgeReducer(sources: HighlightSources) {
  return (
    edge: string,
    _data: EdgeDisplayData,
    _attrs: unknown,
    _state: unknown,
    _graphState: unknown,
    graph: AbstractGraph
  ): Partial<EdgeDisplayData> => {
    const res: Partial<EdgeDisplayData> = {};
    const hovered = sources.hovered.current;
    const touchesHovered = hovered != null && graph.hasNode(hovered) && graph.hasExtremity(edge, hovered);
    if (!touchesHovered) res.labelVisibility = 'hidden';
    const focusSet = sources.searchDim.current ?? sources.emphasized.current;
    if (focusSet) {
      const [source, target] = graph.extremities(edge);
      if (!focusSet.has(source) || !focusSet.has(target)) res.visibility = 'hidden';
    } else if (hovered && !touchesHovered) {
      res.visibility = 'hidden';
    }
    return res;
  };
}

export function buildSigmaOptions(dark: boolean, nodeCount: number, edgeEvents: boolean, sources: HighlightSources): SigmaOptions {
  const colors = networkColors(dark);
  const dense = nodeCount > 400;
  return {
    settings: {
      allowInvalidContainer: true,
      enableEdgeEvents: edgeEvents,
      renderEdgeLabels: true,
      enableNodeDrag: true,
      enableCameraMouseRotation: false,
      itemSizesReference: 'screen',
      labelDensity: dense ? 0.5 : 0.7,
      labelGridCellSize: dense ? 180 : 160,
      labelRenderedSizeThreshold: dense ? 7 : 5
    },
    primitives: { edges: { extremities: [extremityArrow({ lengthRatio: 8, widthRatio: 6 })], defaultHead: 'arrow' } },
    styles: {
      nodes: [DEFAULT_STYLES.nodes, { labelColor: colors.label, backdropColor: colors.backdrop }],
      edges: [DEFAULT_STYLES.edges, { head: 'arrow', labelColor: colors.edgeLabel, labelSize: 10 }]
    },
    nodeReducer: createNodeReducer(sources, dark),
    edgeReducer: createEdgeReducer(sources)
  };
}
