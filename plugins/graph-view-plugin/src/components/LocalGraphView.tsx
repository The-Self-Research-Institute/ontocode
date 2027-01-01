

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import * as d3 from 'd3';
import type { OntologyNode, OntologyEdge } from '../types';
import { useIsDarkTheme } from '../hooks/useIsDarkTheme';
import { nodeAccent } from '../utils/nodePalette';
import {
  CROWDED_LINKS,
  MAX_LINKS_WITH_WORDS,
  edgePoint,
  fitTransform,
  nameForce,
  nameOffset,
  nearby,
  placeNames,
  placeWords,
  showsWord,
  touches,
  wordPoint
} from './localGraphLayout';
import type { SimLink, SimNode } from './localGraphLayout';
import { startAround } from './localGraphStart';
import { LocalGraphLegend, LocalGraphToolbar } from './LocalGraphToolbar';

interface LocalGraphViewProps {
  nodes: OntologyNode[];
  edges: OntologyEdge[];

  focusNodeId: string | null;
  onSelect?: (node: OntologyNode) => void;

  onActivate?: (node: OntologyNode) => void;

  initialDepth?: number;
  maxDepth?: number;

  showToolbar?: boolean;

  height?: number | string;
}

const NODE_RADIUS_BASE = 6;
const NODE_RADIUS_SCALE = 1.6;
const FOCUS_RADIUS_BONUS = 6;
const LABEL_FONT_SIZE = 11;
const LINK_OPACITY = 0.75;

export const LocalGraphView: React.FC<LocalGraphViewProps> = ({
  nodes,
  edges,
  focusNodeId,
  onSelect,
  onActivate,
  initialDepth = 1,
  maxDepth = 15,
  showToolbar = true,
  height = '100%'
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const simulationRef = useRef<d3.Simulation<SimNode, SimLink> | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [depth, setDepth] = useState(Math.max(1, Math.min(maxDepth, initialDepth)));
  const [paused, setPaused] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 480, height: 320 });
  const isDark = useIsDarkTheme();

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = (): void => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const subgraph = useMemo(() => nearby(nodes, edges, focusNodeId, depth), [nodes, edges, focusNodeId, depth]);

  useEffect(() => {
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const { width, height: h } = size;
    if (subgraph.nodes.length === 0) {
      simulationRef.current?.stop();
      simulationRef.current = null;
      return;
    }

    const root = svg.append('g').attr('class', 'lg-root');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 8])
      .on('zoom', (event) => {
        root.attr('transform', event.transform.toString());
      });
    svg.call(zoom);
    zoomRef.current = zoom;

    const lineColor = isDark ? '#94a3b8' : '#64748b';
    const conflictColor = isDark ? '#ff8888' : '#b42318';
    addArrow(svg, lineColor);
    const linkLayer = root.append('g').attr('class', 'lg-links');
    const wordLayer = root.append('g').attr('class', 'lg-words');
    const nodeLayer = root.append('g').attr('class', 'lg-nodes');
    const labelLayer = root.append('g').attr('class', 'lg-labels');

    const linkSelection = linkLayer
      .selectAll<SVGLineElement, SimLink>('line')
      .data(subgraph.links, d => d.id)
      .enter()
      .append('line')
      .attr('stroke', d => (d.conflict ? conflictColor : lineColor))
      .attr('stroke-opacity', LINK_OPACITY)
      .attr('stroke-width', d => (d.conflict ? 2.6 : 1.2))
      .attr('stroke-dasharray', d => (d.type === 'disjointWith' ? '4 3' : null))
      .attr('marker-end', d => (d.type === 'disjointWith' ? null : 'url(#lg-arrow)'));

    const linkCount = subgraph.links.length;
    const crowded = linkCount > CROWDED_LINKS;
    const wordSelection = wordLayer
      .selectAll<SVGTextElement, SimLink>('text')
      .data(linkCount <= MAX_LINKS_WITH_WORDS ? subgraph.links : subgraph.links.filter(d => d.conflict), d => d.id)
      .enter()
      .append('text')
      .attr('font-size', LABEL_FONT_SIZE - 1)
      .attr('font-style', 'italic')
      .attr('font-family', 'system-ui, sans-serif')
      .attr('fill', d => (d.conflict ? conflictColor : isDark ? '#cbd5e1' : '#334155'))
      .attr('paint-order', 'stroke')
      .attr('stroke', isDark ? '#1e1e1e' : '#ffffff')
      .attr('stroke-width', 6)
      .attr('text-anchor', 'middle')
      .text(d => d.word)
      .attr('opacity', d => (showsWord(d, linkCount, focusNodeId) ? 1 : 0));

    const focusedRadius = (d: SimNode): number =>
      NODE_RADIUS_BASE +
      NODE_RADIUS_SCALE * Math.sqrt(d.degree) +
      (d.id === focusNodeId ? FOCUS_RADIUS_BONUS : 0);

    const nodeSelection = nodeLayer
      .selectAll<SVGCircleElement, SimNode>('circle')
      .data(subgraph.nodes, d => d.id)
      .enter()
      .append('circle')
      .attr('r', focusedRadius)
      .attr('fill', d => nodeAccent(d.type))
      .attr('stroke', d => (d.id === focusNodeId ? (isDark ? '#f1f5f9' : '#0f172a') : (isDark ? '#1e293b' : '#ffffff')))
      .attr('stroke-width', d => (d.id === focusNodeId ? 2.5 : 1))
      .attr('cursor', 'pointer')
      .on('mouseenter', (_event, d) => setHoveredId(d.id))
      .on('mouseleave', () => setHoveredId(null))
      .on('click', (_event, d) => {
        const original = nodes.find(n => n.id === d.id);
        if (original) onSelect?.(original);
      })
      .on('dblclick', (_event, d) => {
        const original = nodes.find(n => n.id === d.id);
        if (original) (onActivate ?? onSelect)?.(original);
      });

    nodeSelection.append('title').text(d => `${d.label}\n${d.id}`);

    const labelSelection = showLabels
      ? labelLayer
          .selectAll<SVGTextElement, SimNode>('text')
          .data(subgraph.nodes, d => d.id)
          .enter()
          .append('text')
          .attr('font-size', LABEL_FONT_SIZE)
          .attr('font-family', 'system-ui, sans-serif')
          .attr('fill', isDark ? '#f1f5f9' : '#0f172a')
          .attr('paint-order', 'stroke')
          .attr('stroke', isDark ? '#0f172a' : '#ffffff')
          .attr('stroke-width', 3)
          .attr('text-anchor', 'middle')
          .attr('dy', d => nameOffset(d, focusedRadius(d)))
          .text(d => d.label)
      : null;

    const drag = d3
      .drag<SVGCircleElement, SimNode>()
      .on('start', (event, d) => {
        if (!event.active) simulationRef.current?.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) simulationRef.current?.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });
    nodeSelection.call(drag);

    startAround(subgraph.nodes, subgraph.links, focusNodeId, width / 2, h / 2);
    const simulation = d3
      .forceSimulation<SimNode>(subgraph.nodes)
      .force(
        'link',
        d3.forceLink<SimNode, SimLink>(subgraph.links)
          .id(d => d.id)
          .distance(d => 70 + 34 * Math.max(1, edgeWeight(d)) + (crowded ? Math.min(60, subgraph.nodes.length * 3) : 0))
          .strength(crowded ? 0.3 : 0.6)
      )
      .force('charge', d3.forceManyBody<SimNode>().strength(d => (crowded ? -300 : -90) - 18 * d.degree))
      .force('center', d3.forceCenter(width / 2, h / 2).strength(0.05))
      .force(
        'collide',
        d3.forceCollide<SimNode>().radius(d => focusedRadius(d) + 4).strength(0.9)
      )
      .force('focus', focusForce(focusNodeId, width, h))
      .force('names', nameForce())
      .force('narrow', d3.forceX<SimNode>(width / 2).strength(Math.max(0, Math.min(0.3, 0.16 * (h / Math.max(1, width) - 0.8)))))
      .alpha(1)
      .alphaDecay(0.045);

    simulationRef.current = simulation;
    if (paused) simulation.stop();

    let arranged = false;
    const moveWords = (): void => {
      wordSelection.attr('x', d => wordPoint(d)[0]).attr('y', d => wordPoint(d)[1]);
    };
    const arrange = (duration: number): void => {
      arranged = true;
      placeNames(subgraph.nodes, subgraph.links, focusedRadius);
      labelSelection?.attr('dy', d => nameOffset(d, focusedRadius(d)));
      placeWords(subgraph.nodes, subgraph.links.filter(d => showsWord(d, linkCount, focusNodeId)), focusedRadius);
      moveWords();
      const box = svgRef.current?.getBoundingClientRect();
      if (!box || !box.width || !box.height) return;
      svg.transition().duration(duration)
        .call(zoom.transform, fitTransform(subgraph.nodes, box.width, box.height, focusedRadius));
    };
    simulation.on('end', () => arrange(200));

    simulation.on('tick', () => {
      linkSelection
        .attr('x1', d => edgePoint(d, 'source', focusedRadius)[0])
        .attr('y1', d => edgePoint(d, 'source', focusedRadius)[1])
        .attr('x2', d => edgePoint(d, 'target', focusedRadius)[0])
        .attr('y2', d => edgePoint(d, 'target', focusedRadius)[1]);
      moveWords();
      if (!arranged && simulation.alpha() < 0.25) arrange(250);
      nodeSelection.attr('cx', d => d.x ?? 0).attr('cy', d => d.y ?? 0);
      labelSelection?.attr('x', d => d.x ?? 0).attr('y', d => d.y ?? 0);
    });

    return () => {
      simulation.stop();
      simulationRef.current = null;
    };
  }, [subgraph, size, focusNodeId, nodes, onSelect, onActivate, paused, showLabels, isDark]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const sel = d3.select(svg);
    if (!hoveredId) {
      sel.selectAll<SVGCircleElement, SimNode>('.lg-nodes circle').attr('opacity', 1);
      sel.selectAll<SVGTextElement, SimNode>('.lg-labels text').attr('opacity', 1);
      sel.selectAll<SVGLineElement, SimLink>('.lg-links line').attr('stroke-opacity', LINK_OPACITY);
      sel.selectAll<SVGTextElement, SimLink>('.lg-words text')
        .attr('opacity', d => (showsWord(d, subgraph.links.length, focusNodeId) ? 1 : 0));
      return;
    }
    const neighbors = new Set<string>([hoveredId]);
    for (const link of subgraph.links) {
      const sourceId = typeof link.source === 'string' ? link.source : link.source.id;
      const targetId = typeof link.target === 'string' ? link.target : link.target.id;
      if (sourceId === hoveredId) neighbors.add(targetId);
      if (targetId === hoveredId) neighbors.add(sourceId);
    }

    sel.selectAll<SVGCircleElement, SimNode>('.lg-nodes circle')
      .attr('opacity', d => (neighbors.has(d.id) ? 1 : 0.15));
    sel.selectAll<SVGTextElement, SimNode>('.lg-labels text')
      .attr('opacity', d => (neighbors.has(d.id) ? 1 : 0.15));
    sel.selectAll<SVGLineElement, SimLink>('.lg-links line')
      .attr('stroke-opacity', d => (touches(d, hoveredId) ? 0.95 : 0.08));
    sel.selectAll<SVGTextElement, SimLink>('.lg-words text')
      .attr('opacity', d => (touches(d, hoveredId) ? 1 : 0));
  }, [hoveredId, subgraph.links, focusNodeId]);

  useEffect(() => {
    if (!simulationRef.current) return;
    if (paused) simulationRef.current.stop();
    else simulationRef.current.alpha(0.4).restart();
  }, [paused]);

  const handleReset = useCallback(() => {
    const sim = simulationRef.current;
    if (!sim) return;
    for (const node of sim.nodes()) {
      node.fx = null;
      node.fy = null;
    }
    sim.alpha(1).restart();
    if (svgRef.current && zoomRef.current) {
      d3.select(svgRef.current).transition().duration(300).call(zoomRef.current.transform, d3.zoomIdentity);
    }
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="local-graph-view"
      style={{
        position: 'relative',
        width: '100%',
        boxSizing: 'border-box',
        height,
        backgroundColor: 'var(--bg)',
        border: '1px solid var(--border)',
        borderRadius: 6,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {showToolbar && (
        <LocalGraphToolbar
          depth={depth}
          maxDepth={maxDepth}
          showLabels={showLabels}
          paused={paused}
          onDepth={setDepth}
          onToggleLabels={() => setShowLabels(prev => !prev)}
          onTogglePaused={() => setPaused(prev => !prev)}
          onReset={handleReset}
        />
      )}
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        {!focusNodeId || subgraph.nodes.length === 0 ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-secondary)',
              fontSize: 12,
              padding: 16,
              textAlign: 'center'
            }}
          >
            {focusNodeId
              ? 'No connected entities within this depth.'
              : 'Select a node to explore its neighborhood.'}
          </div>
        ) : (
          <svg
            ref={svgRef}
            data-testid="local-graph-svg"
            width={size.width}
            height={size.height}
            style={{ display: 'block', width: '100%', height: '100%' }}
            role="img"
            aria-label={subgraph.links.some(d => d.conflict) ? 'Local graph. Thick dashed line marks the conflict.' : 'Local graph view'}
          />
        )}
      </div>
      {subgraph.nodes.length > 0 && <LocalGraphLegend nodes={subgraph.nodes} crowded={subgraph.links.length > CROWDED_LINKS}
        conflict={subgraph.links.some(d => d.conflict)} />}
    </div>
  );
};

function addArrow(svg: d3.Selection<SVGSVGElement, unknown, null, undefined>, color: string): void {
  svg.append('defs').append('marker')
    .attr('id', 'lg-arrow')
    .attr('viewBox', '0 0 10 10')
    .attr('refX', 9)
    .attr('refY', 5)
    .attr('markerWidth', 7)
    .attr('markerHeight', 7)
    .attr('orient', 'auto-start-reverse')
    .append('path')
    .attr('d', 'M0,1 L10,5 L0,9 z')
    .attr('fill', color);
}

function edgeWeight(link: SimLink): number {
  switch (link.type) {
    case 'subClassOf':
    case 'subPropertyOf':
      return 1;
    case 'instanceOf':
      return 1.2;
    case 'equivalentClass':
      return 0.6;
    case 'disjointWith':
      return 1.4;
    default:
      return 1.5;
  }
}

function focusForce(focusId: string | null, width: number, height: number) {
  let nodes: SimNode[] = [];
  const force = ((alpha: number) => {
    if (!focusId) return;
    const k = 0.25 * alpha;
    for (const node of nodes) {
      if (node.id !== focusId) continue;
      const targetX = width / 2;
      const targetY = height / 2;
      node.vx = (node.vx ?? 0) + (targetX - (node.x ?? targetX)) * k;
      node.vy = (node.vy ?? 0) + (targetY - (node.y ?? targetY)) * k;
    }
  }) as d3.Force<SimNode, SimLink>;
  force.initialize = (n) => {
    nodes = n;
  };
  return force;
}

export default LocalGraphView;
