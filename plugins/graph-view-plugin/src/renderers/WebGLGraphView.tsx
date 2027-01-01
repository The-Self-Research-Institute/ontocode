/**
 * WebGL renderer spike — Sigma.js v3 over graphology, with the d3-force layout
 * running headless. Feature-flagged via settings.renderer === 'webgl'.
 *
 * In scope: render at 10k+ nodes, zoom/pan, hover neighbor-dim, click-select,
 * node drag, label density LOD (Sigma built-in), dark mode, ?bench=N synthetic mode.
 * Out of scope (stays on the SVG renderer): edit-on-canvas, VOWL notation shapes,
 * collaborative cursors, matrix view, export.
 */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { localStorage } from '../utils/hostStorage';
import Sigma from 'sigma';
import Graph from 'graphology';
import { OntologyNode, OntologyEdge } from '../types';
import { buildGraphologyGraph } from './graphAdapter';
import { useSteadyNetwork, type NetworkViewState } from './useSteadyNetwork';
import { useHoveredClass } from './useHoveredClass';
import { NetworkHoverCard } from './NetworkHoverCard';
import { OverviewMap } from './OverviewMap';
import { PER_CLICK } from '../services/graphBranches';
import { analyzeGraph } from './graphAnalysis';
import { InsightChips, InsightKind } from './InsightChips';
import { askGraph, AskResult, getUnmatchedTerms } from './askGraph';
import { isSparqlQuery, runSparqlHighlight } from './sparqlAsk';
import { generateSparql, mapTermsToLabels, answerQuestion } from '../services/LocalTermMapper';
import { keepNamesApart, noNames, type Box } from './clearNames';
import { heldPress, NodeClicks } from './nodeClicks';
import { bestMatch, buildSigmaOptions, matchesQuery, networkColors, type ColorGroup } from './sigmaOptions';

export type { ColorGroup } from './sigmaOptions';

/** Imperative camera / export API for the parent toolbar. */
export type WebGLCameraHandle = {
  fitAll: () => void;
  fitToNodes: (ids: string[]) => void;
  zoomBy: (factor: number) => void;
  reset: () => void;
  leaveFocus: () => void;
  capturePng: (exportDark?: boolean) => Promise<Blob | null>;
  getViewState: () => NetworkViewState | null;
  setCamera: (camera: NetworkViewState['camera']) => void;
};

export type { NetworkViewState } from './useSteadyNetwork';

// Saturated palette for user-pinned color groups — must read over dimmed nodes
const GROUP_PALETTE = ['#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#db2777', '#ca8a04', '#dc2626', '#2563eb'];
const COLOR_GROUPS_KEY = 'ontocode-graph-color-groups';

function loadColorGroups(): ColorGroup[] {
  try {
    const raw = localStorage.getItem(COLOR_GROUPS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(g => typeof g?.query === 'string' && typeof g?.color === 'string') : [];
  } catch {
    return [];
  }
}

const MOST_HOPS = 5;

function boxesOver(stage: HTMLElement | null): Box[] {
  if (!stage?.parentElement) return [];
  const { left, top } = stage.getBoundingClientRect();
  return [...stage.parentElement.children].filter(item => item !== stage).map(item => {
    const box = item.getBoundingClientRect();
    return { x: box.left - left, y: box.top - top, width: box.width, height: box.height };
  });
}

/** Cycle-safe BFS: the focus node plus everything within `depth` hops. */
function bfsNeighborhood(graph: Graph, start: string, depth: number): Set<string> {
  const seen = new Set([start]);
  let frontier = [start];
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const node of frontier) {
      graph.forEachNeighbor(node, n => {
        if (!seen.has(n)) { seen.add(n); next.push(n); }
      });
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  return seen;
}

export interface WebGLGraphViewProps {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  dark: boolean;
  nodeSize?: number;
  positions?: Map<string, { x: number; y: number }>;
  arrangement?: number;
  selectedNodeIds?: Set<string>;
  restoredSelectionIds?: Set<string> | null;
  /** Enables SPARQL-in-search-box against the editor backend. */
  projectId?: string;
  draftMode?: boolean;
  onNodeClick?: (nodeId: string) => void;
  onEdgeClick?: (edgeId: string) => void;
  onStageClick?: () => void;
  onNodeRightClick?: (nodeId: string, event: { x: number; y: number }) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Hierarchy expansion state/actions for the hover-card quick actions. */
  hasNodeChildren?: (nodeId: string) => boolean;
  isNodeExpanded?: (nodeId: string) => boolean;
  onToggleNodeChildren?: (nodeId: string) => void;
  notes?: ReadonlyMap<string, string>;
  branchOf?: (nodeId: string) => { shown: number; total: number } | undefined;
  onLoadMore?: (nodeId: string) => void;
  relationsOf?: (nodeId: string) => Array<{ label: string; targets: string[] }>;
  onShowRelated?: (nodeIds: string[]) => void;
  onSearchEverything?: (text: string) => Promise<string[] | null>;
  /** Navigate to the entity in the host app (Entities tab). */
  onGoToEntity?: (nodeId: string) => void;
  /** Class edit actions for the hover card (rename = rdfs:label only). */
  canEdit?: boolean;
  onRenameNode?: (nodeId: string, newLabel: string) => void | Promise<void>;
  onDeleteNode?: (nodeId: string) => void;
  onAddChildNode?: (nodeId: string) => void;
  onViewOnlyAction?: () => void;
  /**
   * Search-panel Dim mode: fade everything outside this focus set.
   * Hide mode is handled upstream by filtering `nodes`/`edges`.
   */
  dimFocusIds?: Set<string> | null;
  /**
   * Bump after bulk hierarchy changes (Expand All / deep dive) so the camera
   * re-frames once layout has nodes to measure — same role as SVG auto-fit
   * after Tree↔Network.
   */
  viewportFitToken?: number;
  /** CSS background grid on the wrapper when true. */
  showGrid?: boolean;
  /**
   * The host's search/filter panel (AdvancedGraphView's styles.searchPanel)
   * covers the bottom-left corner when open — suppress the hover card
   * instead of repositioning it, so it never renders on top of that panel.
   */
  searchPanelOpen?: boolean;
  onZoomChange?: (zoom: number) => void;
  initialViewState?: NetworkViewState | null;
  initialFocus?: NetworkFocusState;
  onFocusChange?: (focus: NetworkFocusState) => void;
}

export type NetworkFocusState = { id: string; depth: number; isNew?: boolean } | null;

/** Synthetic graph for renderer benchmarks (?bench=N or the perf harness). */
export function buildBenchmarkData(count: number): { nodes: OntologyNode[]; edges: OntologyEdge[] } {
  const types = ['class', 'individual', 'datatype', 'objectProperty', 'dataProperty'] as const;
  const nodes: OntologyNode[] = [];
  const edges: OntologyEdge[] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({
      id: `bench-${i}`,
      label: `Node ${i}`,
      type: types[i % types.length] as OntologyNode['type'],
      uri: `urn:bench:${i}`
    });
    if (i > 0) {
      // Tree backbone + occasional cross-links for realistic force topology
      const parent = Math.floor((i - 1) / 4);
      edges.push({ id: `bench-e-${i}`, from: `bench-${i}`, to: `bench-${parent}`, type: 'subClassOf', label: '' } as OntologyEdge);
      if (i % 7 === 0) {
        const other = Math.floor(i * 0.31); // deterministic cross-link for reproducible benchmarks
        edges.push({ id: `bench-x-${i}`, from: `bench-${i}`, to: `bench-${other}`, type: 'propertyRelation', label: 'rel' } as OntologyEdge);
      }
    }
  }
  return { nodes, edges };
}

const hoverCardBranch = (branchOf: WebGLGraphViewProps['branchOf'], id?: string) => (id ? branchOf?.(id) : undefined);

export const WebGLGraphView = forwardRef<WebGLCameraHandle, WebGLGraphViewProps>(function WebGLGraphView({
  nodes,
  edges,
  dark,
  nodeSize,
  positions,
  arrangement,
  selectedNodeIds,
  restoredSelectionIds,
  projectId,
  draftMode = false,
  onNodeClick,
  onEdgeClick,
  onStageClick,
  onNodeRightClick,
  onNodeDoubleClick,
  hasNodeChildren,
  isNodeExpanded,
  onToggleNodeChildren,
  notes,
  branchOf,
  onLoadMore,
  relationsOf,
  onShowRelated,
  onSearchEverything,
  onGoToEntity,
  canEdit,
  onRenameNode,
  onDeleteNode,
  onAddChildNode,
  onViewOnlyAction,
  dimFocusIds = null,
  viewportFitToken = 0,
  showGrid = false,
  searchPanelOpen = false,
  onZoomChange,
  initialViewState = null,
  initialFocus = null,
  onFocusChange
}, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onEdgeClickRef = useRef(onEdgeClick);
  onEdgeClickRef.current = onEdgeClick;
  const onStageClickRef = useRef(onStageClick);
  onStageClickRef.current = onStageClick;
  const stageDownRef = useRef<{ x: number; y: number } | null>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const [liveRenderer, setLiveRenderer] = useState<Sigma | null>(null);
  const clicksRef = useRef(new NodeClicks());
  const heldRef = useRef<ReturnType<typeof heldPress>>({});
  const namesRef = useRef(noNames());
  const selectedRef = useRef(selectedNodeIds);
  selectedRef.current = selectedNodeIds;
  const [activeInsight, setActiveInsight] = useState<InsightKind | null>(null);
  const emphasizedIdsRef = useRef<Set<string> | null>(null);
  /** Search-panel Dim focus — separate from insight/focus emphasis so they don't clobber each other. */
  const dimFocusIdsRef = useRef<Set<string> | null>(null);
  dimFocusIdsRef.current = dimFocusIds && dimFocusIds.size > 0 ? dimFocusIds : null;
  const [communitiesOn, setCommunitiesOn] = useState(false);
  const communitiesOnRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const askAnswersRef = useRef<Set<string> | null>(null);
  // Focus mode (absorbed from LocalGraphView): center a node, show its N-hop
  // neighborhood, walk by clicking, follow external selection.
  const [focus, setFocus] = useState<NetworkFocusState>(
    () => (initialFocus && nodes.some(n => n.id === initialFocus.id) ? initialFocus : null)
  );
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const restoredFocusRef = useRef(focus);
  const pendingFocusRef = useRef(focus === null ? initialFocus : null);
  const restoredSelectionRef = useRef(focus !== null ? selectedNodeIds : undefined);
  const linkSelectionRef = useRef(restoredSelectionIds);
  linkSelectionRef.current = restoredSelectionIds;
  const skipRestoredFocusFit = focus !== null && !focus.isNew && focus === restoredFocusRef.current && !!initialViewState;
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;
  useEffect(() => {
    onFocusChangeRef.current?.(focus);
  }, [focus]);
  const [colorGroups, setColorGroups] = useState<ColorGroup[]>(loadColorGroups);
  const colorGroupsRef = useRef(colorGroups);

  // Ref sync + repaint must happen after the state commit, not before
  useEffect(() => {
    colorGroupsRef.current = colorGroups;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [colorGroups]);

  const { graph, kept, camera: moves, attach, applyFrame, getViewState, settle } = useSteadyNetwork({
    nodes, edges, dark, nodeSize, notes, positions, arrangement, initialViewState, containerRef, sigmaRef, selectedRef
  });
  const { cameraNow, setCamera, centreOn, fitAll, fitToNodes, bringIntoView, moveTo, zoomBy, reset } = moves;
  const hover = useHoveredClass(sigmaRef, () => (selectedRef.current?.size === 1 ? [...selectedRef.current][0] : focusRef.current?.id));
  const { hovered: hoveredNode, hoveredRef: hoveredNodeStateRef, neighborsRef: hoveredNeighborsRef, renaming, setRenaming } = hover;

  const insights = useMemo(() => analyzeGraph(graph), [graph]);
  const insightsRef = useRef(insights);
  insightsRef.current = insights;

  useEffect(() => {
    if (!containerRef.current) return;

    const edgeEventsEnabled = graph.size <= 2000;
    const renderer = new Sigma(graph, containerRef.current, buildSigmaOptions(dark, nodes.length, edgeEventsEnabled, {
      hovered: hoveredNodeStateRef,
      hoveredNeighbors: hoveredNeighborsRef,
      searchDim: dimFocusIdsRef,
      emphasized: emphasizedIdsRef,
      askAnswers: askAnswersRef,
      communitiesOn: communitiesOnRef,
      insights: insightsRef,
      colorGroups: colorGroupsRef,
      selected: selectedRef,
      names: namesRef
    }));
    Object.assign(renderer.getMouseCaptor(), heldRef.current);
    sigmaRef.current = renderer;
    const detach = attach(renderer);
    const isImportant = (id: string) => id === hoveredNodeStateRef.current || id === focusRef.current?.id || !!selectedRef.current?.has(id);
    const stopTidying = keepNamesApart(renderer, namesRef, isImportant, () => boxesOver(containerRef.current));
    setLiveRenderer(renderer);
    // Test hook: lets harnesses resolve node viewport coordinates
    (containerRef.current as unknown as { __sigma?: Sigma }).__sigma = renderer;

    const stopWatching = hover.watch(renderer, graph);
    const focusSecond = (id: string | null, event: Parameters<NodeClicks['secondOn']>[1] & { preventSigmaDefault: () => void }, or: string | null = null) => {
      const node = clicksRef.current.secondOn(id, event) ?? or;
      if (node === null) return false;
      event.preventSigmaDefault();
      setFocus(prev => ({ id: node, depth: prev?.depth ?? 1 }));
      onNodeDoubleClick?.(node);
      return true;
    };
    if (edgeEventsEnabled) {
      renderer.on('doubleClickEdge', ({ event }) => { focusSecond(null, event); });
      renderer.on('clickEdge', ({ edge, event }) => {
        if (focusSecond(null, event)) return;
        onEdgeClickRef.current?.(edge);
      });
      renderer.on('enterEdge', () => {
        if (containerRef.current) containerRef.current.style.cursor = 'pointer';
      });
      renderer.on('leaveEdge', () => {
        if (containerRef.current) containerRef.current.style.cursor = '';
      });
    }
    renderer.on('clickNode', ({ node, event }) => {
      if (focusSecond(node, event)) return;
      // In focus mode a click walks the neighborhood hop by hop
      if (focusRef.current) setFocus({ id: node, depth: focusRef.current.depth });
      onNodeClick?.(node);
    });
    renderer.on('doubleClickNode', ({ node, event }) => {
      focusSecond(node, event, node);
    });
    renderer.on('doubleClickStage', ({ event }) => { focusSecond(null, event); });
    renderer.on('downStage', ({ event }) => {
      stageDownRef.current = { x: event.x, y: event.y };
    });
    renderer.on('clickStage', ({ event }) => {
      const down = stageDownRef.current;
      stageDownRef.current = null;
      if (down && Math.hypot(event.x - down.x, event.y - down.y) > 5) return;
      if (focusSecond(null, event)) return;
      onStageClickRef.current?.();
    });
    renderer.on('rightClickNode', ({ node, event }) => {
      (event.original as MouseEvent).preventDefault();
      onNodeRightClick?.(node, { x: (event.original as MouseEvent).clientX, y: (event.original as MouseEvent).clientY });
    });

    const camera = renderer.getCamera();
    let zoomFrame: number | null = null;
    const reportZoom = () => {
      if (zoomFrame != null) return;
      zoomFrame = requestAnimationFrame(() => {
        zoomFrame = null;
        onZoomChangeRef.current?.(1 / cameraNow(renderer).ratio);
      });
    };
    camera.on('updated', reportZoom);
    onZoomChangeRef.current?.(1 / cameraNow(renderer).ratio);

    return () => {
      camera.off('updated', reportZoom);
      if (zoomFrame != null) cancelAnimationFrame(zoomFrame);
      stopWatching();
      stopTidying();
      detach();
      heldRef.current = heldPress(renderer.getMouseCaptor());
      renderer.kill();
      sigmaRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, dark]);

  useEffect(() => {
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [selectedNodeIds]);

  // Keep search-panel Dim focus in sync with Sigma reducers
  useEffect(() => {
    dimFocusIdsRef.current = dimFocusIds && dimFocusIds.size > 0 ? dimFocusIds : null;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [dimFocusIds]);

  const snapshotPng = useCallback((renderer: Sigma | null, container: HTMLElement | null, paintDark: boolean): Promise<Blob | null> => {
    return new Promise((resolve) => {
      try {
        const stage = renderer?.getStageCanvas();
        if (renderer && stage && stage.width > 0) {
          const out = document.createElement('canvas');
          out.width = stage.width;
          out.height = stage.height;
          const ctx = out.getContext('2d');
          if (ctx) {
            renderer.refresh();
            ctx.fillStyle = networkColors(paintDark).canvas;
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.drawImage(stage, 0, 0);
            out.toBlob((blob) => resolve(blob), 'image/png');
            return;
          }
        }
        const canvas = container?.querySelector('canvas');
        if (canvas) {
          canvas.toBlob((blob) => resolve(blob), 'image/png');
          return;
        }
      } catch (err) {
        console.warn('[WebGLGraphView] capturePng failed', err);
      }
      resolve(null);
    });
  }, []);

  const capturePng = useCallback((exportDark?: boolean): Promise<Blob | null> => {
    settle();
    const live = sigmaRef.current;
    const host = containerRef.current;
    if (exportDark === undefined || exportDark === dark || !live || !host) {
      return snapshotPng(live, host, dark);
    }
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;left:-100000px;top:0;width:${host.clientWidth}px;height:${host.clientHeight}px;pointer-events:none;`;
    document.body.appendChild(box);
    let hidden: Sigma | null = null;
    try {
      const livePositions = new Map<string, { x: number; y: number }>();
      graph.forEachNode((id, attrs) => livePositions.set(id, { x: attrs.x, y: attrs.y }));
      const copy = buildGraphologyGraph(nodes, edges, { dark: exportDark, positions: livePositions, nodeSize });
      hidden = new Sigma(copy, box, buildSigmaOptions(exportDark, nodes.length, false, {
        hovered: hoveredNodeStateRef,
        hoveredNeighbors: hoveredNeighborsRef,
        searchDim: dimFocusIdsRef,
        emphasized: emphasizedIdsRef,
        askAnswers: askAnswersRef,
        communitiesOn: communitiesOnRef,
        insights: insightsRef,
        colorGroups: colorGroupsRef,
        selected: selectedRef,
        names: namesRef
      }));
      applyFrame(hidden);
      hidden.getCamera().setState(live.getCamera().getState());
    } catch (err) {
      console.warn('[WebGLGraphView] export copy failed', err);
      hidden?.kill();
      box.remove();
      return snapshotPng(live, host, dark);
    }
    const renderer = hidden;
    return snapshotPng(renderer, box, exportDark).finally(() => {
      renderer.kill();
      box.remove();
    });
  }, [dark, graph, nodes, edges, nodeSize, snapshotPng, settle]);

  const movedForRef = useRef(viewportFitToken);
  useEffect(() => {
    if (viewportFitToken === movedForRef.current) return;
    movedForRef.current = viewportFitToken;
    if (dimFocusIdsRef.current) moveTo([...dimFocusIdsRef.current]);
  }, [viewportFitToken, moveTo]);

  const handleInsightSelect = useCallback((kind: InsightKind, ids: string[]) => {
    setFocus(null);
    if (kind === 'communities') {
      communitiesOnRef.current = !communitiesOnRef.current;
      setCommunitiesOn(communitiesOnRef.current);
      sigmaRef.current?.refresh({ skipIndexation: true });
      return;
    }
    emphasizedIdsRef.current = new Set(ids);
    setActiveInsight(kind);
    sigmaRef.current?.refresh({ skipIndexation: true });
    fitToNodes(ids);
  }, [fitToNodes]);

  const handleInsightClear = useCallback(() => {
    setFocus(null);
    emphasizedIdsRef.current = null;
    setActiveInsight(null);
    sigmaRef.current?.refresh({ skipIndexation: true });
    reset();
  }, [reset]);

  // Focus neighborhood drives the emphasis machinery whenever focus is active
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending || !graph.hasNode(pending.id)) return;
    pendingFocusRef.current = null;
    restoredFocusRef.current = pending;
    setFocus(pending);
  }, [graph]);

  const focusNodes = useMemo(
    () => (focus && graph.hasNode(focus.id) ? bfsNeighborhood(graph, focus.id, focus.depth) : null),
    [graph, focus]
  );
  const fittedFocusRef = useRef<{ focus: NetworkFocusState; nodes: Set<string> }>({ focus: null, nodes: new Set() });
  useEffect(() => {
    const skipFit = skipRestoredFocusFit;
    if (!focus || !focusNodes) return;
    const before = fittedFocusRef.current;
    fittedFocusRef.current = { focus, nodes: focusNodes };
    emphasizedIdsRef.current = focusNodes;
    askAnswersRef.current = new Set([focus.id]);
    setAskResult(null);
    setSearchQuery('');
    sigmaRef.current?.refresh({ skipIndexation: true });
    if (before.focus === focus) bringIntoView([...focusNodes].filter(id => !before.nodes.has(id) || !kept.has(id)), [...focusNodes]);
    else if (!skipFit) fitToNodes([...focusNodes]);
  }, [focus, focusNodes, kept, fitToNodes, bringIntoView]);

  const exitFocus = useCallback(() => {
    setFocus(null);
    emphasizedIdsRef.current = null;
    askAnswersRef.current = null;
    sigmaRef.current?.refresh({ skipIndexation: true });
    reset(focusRef.current?.id);
  }, [reset]);

  useImperativeHandle(ref, () => ({
    fitAll,
    fitToNodes,
    zoomBy,
    reset: () => reset(),
    leaveFocus: exitFocus,
    capturePng,
    getViewState,
    setCamera
  }), [fitAll, fitToNodes, zoomBy, reset, exitFocus, capturePng, getViewState, setCamera]);

  // Applies an ask/SPARQL result: highlight subgraph, glow answers, fly camera
  const applyAskResult = useCallback((result: AskResult | null) => {
    setAskResult(result);
    if (result && result.subgraph.size > 0) {
      emphasizedIdsRef.current = result.subgraph;
      askAnswersRef.current = result.answers.size > 0 ? result.answers : null;
      sigmaRef.current?.refresh({ skipIndexation: true });
      fitToNodes([...result.subgraph]);
    }
  }, [fitToNodes]);

  const handleRunSparql = useCallback(async (query: string) => {
    if (!projectId) return;
    setAskResult({ subgraph: new Set(), answers: new Set(), summary: 'Running SPARQL…', predicates: [] });
    applyAskResult(await runSparqlHighlight(graph, query, projectId, draftMode));
  }, [graph, projectId, draftMode, applyAskResult]);

  // Enter on a question: escalating AI cascade, every step falling back to the
  // deterministic answer already on screen.
  //   1. local LLM writes SPARQL from the rendered schema → backend executes
  //   2. local LLM maps unmatched terms to real labels ("sensors"→SensingDevice) → rerun structural ask
  //   3. deterministic askGraph result stays
  const handleAskAi = useCallback(async (question: string) => {
    if (!projectId) return;
    const fallback = askGraph(graph, question);
    setAskResult({
      subgraph: fallback?.subgraph ?? new Set(),
      answers: fallback?.answers ?? new Set(),
      predicates: fallback?.predicates ?? [],
      summary: 'Local AI thinking…'
    });
    const classes = graph.filterNodes((_id, attrs) => attrs.nodeType === 'class')
      .map(id => ({ iri: id, label: String(graph.getNodeAttribute(id, 'label') ?? id) }));
    const predicateNames = [...new Set<string>(
      graph.mapEdges((_e, attrs) => String(attrs.label || attrs.edgeType || '')).filter(Boolean)
    )];

    const query = await generateSparql(question, classes, predicateNames);
    if (query) {
      const result = await runSparqlHighlight(graph, query, projectId, draftMode);
      // Aggregates (COUNT/"most") return literals — accept any non-empty rows, not just IRIs in view
      if (result.answers.size > 0 || (result.rows?.length ?? 0) > 0) {
        applyAskResult({ ...result, summary: `AI · ${result.summary}`, detail: query });
        // Second pass: let the model read the results (IRIs → labels) and write the answer
        const labeled = (result.rows ?? []).map(row => Object.fromEntries(
          Object.entries(row).map(([k, v]) => [
            k, graph.hasNode(v) ? String(graph.getNodeAttribute(v, 'label') ?? v) : v
          ])
        ));
        const answer = await answerQuestion(question, labeled, query);
        if (answer) {
          setAskResult(prev => (prev && prev.detail === query) ? { ...prev, answer } : prev);
        }
        return;
      }
    }

    const unmatched = getUnmatchedTerms(graph, question);
    if (unmatched.length > 0) {
      const allLabels = graph.mapNodes((_id, attrs) => String(attrs.label ?? '')).filter(Boolean);
      const mapping = await mapTermsToLabels(question, unmatched, allLabels);
      if (mapping) {
        const remapped = askGraph(graph, question, mapping);
        if (remapped && remapped.answers.size > 0) {
          const note = Object.entries(mapping).map(([t, ls]) => `${t} → ${ls.join('/')}`).join(', ');
          applyAskResult({ ...remapped, summary: `AI · ${remapped.summary}`, detail: `matched: ${note}` });
          return;
        }
      }
    }

    applyAskResult(fallback
      ? { ...fallback, summary: `${fallback.summary}${query ? ' (AI query returned nothing)' : ' (local AI unavailable)'}`, detail: query ?? undefined }
      : { subgraph: new Set(), answers: new Set(), predicates: [], summary: 'No matching concepts found' });
  }, [graph, projectId, draftMode, applyAskResult]);

  // Visual search: matches are emphasized in place — the graph reshapes around the query.
  // Questions ("which qualities are measured by sensors?") route to ask-the-graph.
  // SPARQL ("SELECT ?q WHERE {…}") runs on Enter against the editor backend.
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const askedRef = useRef('');
  const foundRef = useRef<{ text: string; ids: string[] }>({ text: '', ids: [] });
  const searchEverything = useCallback(async (text: string): Promise<string[] | null> => {
    const q = text.trim().toLowerCase();
    if (!onSearchEverything || q.length < 2) return [];
    if (foundRef.current.text === q) return foundRef.current.ids;
    askedRef.current = q;
    const ids = await onSearchEverything(text.trim());
    if (!ids) {
      if (askedRef.current === q) askedRef.current = '';
      return null;
    }
    foundRef.current = { text: q, ids };
    if (searchTextRef.current === text) searchAgainRef.current(text, true);
    return ids;
  }, [onSearchEverything]);
  const handleSearch = useCallback((query: string, again = false) => {
    setSearchQuery(query);
    setActiveInsight(null);
    setFocus(null);
    const q = query.trim().toLowerCase();
    if (!q) {
      emphasizedIdsRef.current = null;
      askAnswersRef.current = null;
      setAskResult(null);
      sigmaRef.current?.refresh({ skipIndexation: true });
      return;
    }
    if (isSparqlQuery(query)) {
      setAskResult({
        subgraph: new Set(), answers: new Set(), predicates: [],
        summary: projectId ? 'SPARQL detected — press Enter to run' : 'SPARQL needs a project backend'
      });
      return;
    }
    const isQuestion = /\?\s*$/.test(query) || /^(which|what|who|how|show|list|find|does|is|are)\b/i.test(query.trim());
    if (isQuestion) {
      applyAskResult(askGraph(graph, query));
      return;
    }
    askAnswersRef.current = null;
    if (!again) setAskResult(null);
    const alsoFound = new Set(foundRef.current.text === q ? foundRef.current.ids : []);
    const matches = graph.filterNodes((id, attrs) => alsoFound.has(id) || matchesQuery(String(attrs.name ?? attrs.label ?? ''), q));
    emphasizedIdsRef.current = new Set(matches);
    sigmaRef.current?.refresh({ skipIndexation: true });
    moveTo(matches);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (onSearchEverything && q.length > 1 && askedRef.current !== q) {
      searchTimerRef.current = setTimeout(() => { void searchEverything(query); }, 400);
    }
  }, [graph, moveTo, projectId, applyAskResult, onSearchEverything, searchEverything]);
  const searchAgainRef = useRef(handleSearch);
  searchAgainRef.current = handleSearch;
  const searchTextRef = useRef(searchQuery);
  searchTextRef.current = searchQuery;
  useEffect(() => {
    if (onSearchEverything && askedRef.current && askedRef.current === searchTextRef.current.trim().toLowerCase()) searchAgainRef.current(searchTextRef.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);
  useEffect(() => () => { if (searchTimerRef.current) clearTimeout(searchTimerRef.current); }, []);

  const liveGraphRef = useRef(graph);
  liveGraphRef.current = graph;
  const wantedRef = useRef<string | null>(null);
  const chosenBeforeRef = useRef(selectedNodeIds);
  const chooseWanted = () => {
    if (selectedRef.current !== chosenBeforeRef.current) wantedRef.current = null;
    const wanted = wantedRef.current;
    if (!wanted || !liveGraphRef.current.hasNode(wanted)) return;
    wantedRef.current = null;
    onNodeClick?.(wanted);
  };
  useEffect(chooseWanted, [graph]);
  const goToBest = async (text: string) => {
    if (!text.trim()) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    chosenBeforeRef.current = selectedRef.current;
    const ids = await searchEverything(text);
    if (!ids || searchTextRef.current !== text) return;
    const [best] = ids;
    const names = liveGraphRef.current.mapNodes((id, attrs): [string, string] => [id, String(attrs.name ?? id)]);
    wantedRef.current = best ?? bestMatch(names, text.trim().toLowerCase());
    if (!wantedRef.current) setAskResult({ subgraph: new Set(), answers: new Set(), predicates: [], summary: `No class found for “${text.trim()}”.` });
    chooseWanted();
  };

  // Invariant: an external selection always ends up centered on screen.
  // In focus mode it retargets the neighborhood instead (follow-selection).
  const lastSelectionRef = useRef<typeof selectedNodeIds | null>(null);
  useEffect(() => {
    if (restoredSelectionRef.current !== undefined && selectedNodeIds === restoredSelectionRef.current) return;
    if (selectedNodeIds && selectedNodeIds === linkSelectionRef.current) return;
    if (selectedNodeIds === lastSelectionRef.current) return;
    if (selectedNodeIds?.size === 1 && ![...selectedNodeIds].some(id => graph.hasNode(id))) return;
    lastSelectionRef.current = selectedNodeIds;
    if (selectedNodeIds && selectedNodeIds.size === 1) {
      const [id] = [...selectedNodeIds];
      const f = focusRef.current;
      if (f && f.id !== id && graph.hasNode(id)) {
        setFocus({ id, depth: f.depth });
        return;
      }
      moveTo([id]);
    } else if (selectedNodeIds?.size) moveTo([...selectedNodeIds]);
  }, [selectedNodeIds, moveTo, graph]);

  const card = hoverCardBranch(branchOf, hoveredNode ?? (selectedNodeIds?.size === 1 ? [...selectedNodeIds][0] : focus?.id));

  const persistGroups = useCallback((groups: ColorGroup[]) => {
    setColorGroups(groups);
    try { localStorage.setItem(COLOR_GROUPS_KEY, JSON.stringify(groups)); } catch { /* storage full/blocked */ }
  }, []);

  const handlePinGroup = useCallback(() => {
    const query = searchQuery.trim();
    if (!query || colorGroupsRef.current.some(g => g.query === query)) return;
    const used = new Set(colorGroupsRef.current.map(g => g.color));
    const color = GROUP_PALETTE.find(c => !used.has(c)) ?? GROUP_PALETTE[colorGroupsRef.current.length % GROUP_PALETTE.length];
    persistGroups([...colorGroupsRef.current, { query, color }]);
    setSearchQuery('');
    emphasizedIdsRef.current = null;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [searchQuery, persistGroups]);

  const handleRemoveGroup = useCallback((query: string) => {
    persistGroups(colorGroupsRef.current.filter(g => g.query !== query));
  }, [persistGroups]);

  const hoverInfo = useMemo(() => {
    // Prefer hover, then single selection, then focus — so Entity / actions stay reachable after click
    const singleSelected =
      selectedNodeIds && selectedNodeIds.size === 1 ? [...selectedNodeIds][0] : null;
    const cardNode = hoveredNode ?? singleSelected ?? focus?.id ?? null;
    if (!cardNode || !graph.hasNode(cardNode)) return null;
    const attrs = graph.getNodeAttributes(cardNode);
    return {
      id: cardNode,
      label: String(attrs.name ?? cardNode),
      type: String(attrs.nodeType ?? ''),
      degree: graph.degree(cardNode),
      module: insights.communities[cardNode]
    };
  }, [hoveredNode, selectedNodeIds, focus, graph, insights]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 400,
        ...(showGrid
          ? {
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.25) 1px, transparent 1px)',
              backgroundSize: '20px 20px'
            }
          : {})
      }}
    >
      <InsightChips
        insights={insights}
        active={activeInsight}
        communitiesOn={communitiesOn}
        dark={dark}
        onSelect={handleInsightSelect}
        onClear={handleInsightClear}
      />
      <input
        data-testid="graph-webgl-search"
        type="search"
        name="graph-search"
        autoComplete="off"
        placeholder="Search, ask, or SPARQL…"
        value={searchQuery}
        onChange={e => handleSearch(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter') return;
          const text = searchQuery.trim();
          const isQuestion = /\?\s*$/.test(text) || /^(which|what|who|how|show|list|find|does|is|are)\b/i.test(text);
          if (isSparqlQuery(text)) handleRunSparql(text);
          else if (isQuestion) handleAskAi(text);
          else void goToBest(searchQuery);
        }}
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          zIndex: 20,
          width: 180,
          padding: '4px 10px',
          borderRadius: 12,
          fontSize: 12,
          border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
          backgroundColor: dark ? '#1f2937cc' : '#ffffffcc',
          color: dark ? '#e5e7eb' : '#1f2937',
          outline: 'none',
          backdropFilter: 'blur(4px)'
        }}
      />
      {/* Search box above is ~26-28px tall (padding + border); 38 left only a
          few px of clearance and the focus chip's own padding ate into it —
          bump the gap so the two never touch regardless of font rendering. */}
      <div data-above-card style={{ position: 'absolute', top: 48, right: 10, zIndex: 20, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
        {focus && (
          <div
            data-testid="graph-webgl-focus"
            style={{
              maxWidth: 'min(420px, calc(100vw - 24px))',
              boxSizing: 'border-box',
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11.5,
              lineHeight: 1.5,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              border: `1px solid ${dark ? '#7c3aed' : '#c4b5fd'}`,
              backgroundColor: dark ? '#2e1065e6' : '#f5f3ffe6',
              color: dark ? '#e5e7eb' : '#1f2937',
              backdropFilter: 'blur(4px)'
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🎯 {String(graph.hasNode(focus.id) ? graph.getNodeAttribute(focus.id, 'label') : focus.id)}
              {focusNodes && <span style={{ opacity: 0.7 }}> · {focusNodes.size} nodes</span>}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
              <button
                data-testid="graph-webgl-focus-depth-down"
                title="Show fewer"
                onClick={() => setFocus(f => f && { ...f, depth: Math.max(1, f.depth - 1) })}
                disabled={focus.depth <= 1}
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '0 2px', opacity: focus.depth <= 1 ? 0.4 : 1 }}
              >−</button>
              <span title="How many links away from this class to show">{focus.depth} step{focus.depth === 1 ? '' : 's'}</span>
              <button
                data-testid="graph-webgl-focus-depth-up"
                title="Show classes one link further away"
                onClick={() => setFocus(f => f && { ...f, depth: Math.min(MOST_HOPS, f.depth + 1) })}
                disabled={focus.depth >= MOST_HOPS}
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '0 2px', opacity: focus.depth >= MOST_HOPS ? 0.4 : 1 }}
              >+</button>
              <button
                data-testid="graph-webgl-focus-exit"
                onClick={exitFocus}
                title="Exit focus mode"
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '0 2px' }}
              >✕</button>
            </span>
          </div>
        )}
        {askResult && (
          <div
            data-testid="graph-webgl-answer"
            style={{
              maxWidth: 260,
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11.5,
              lineHeight: 1.5,
              border: `1px solid ${dark ? '#4f46e5' : '#a5b4fc'}`,
              backgroundColor: dark ? '#1e1b4be6' : '#eef2ffe6',
              color: dark ? '#e5e7eb' : '#1f2937',
              backdropFilter: 'blur(4px)'
            }}
          >
            {askResult.answer && (
              <div data-testid="graph-webgl-answer-text" style={{ fontWeight: 600, marginBottom: 3 }}>
                {askResult.answer}
              </div>
            )}
            {askResult.summary}
            {askResult.predicates.length > 0 && (
              <div style={{ opacity: 0.75, marginTop: 2 }}>via: {askResult.predicates.join(', ')}</div>
            )}
            {askResult.detail && (
              <pre style={{ opacity: 0.7, marginTop: 4, marginBottom: 0, fontSize: 10, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 120, overflowY: 'auto', fontFamily: 'monospace' }}>
                {askResult.detail}
              </pre>
            )}
          </div>
        )}
        {searchQuery.trim() && !askResult && (
          <button
            data-testid="graph-webgl-pin-group"
            onClick={handlePinGroup}
            title="Keep the matching classes in one color, also after the search"
            style={{
              padding: '2px 10px',
              borderRadius: 12,
              fontSize: 11,
              cursor: 'pointer',
              border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
              backgroundColor: dark ? '#1f2937cc' : '#ffffffcc',
              color: dark ? '#e5e7eb' : '#1f2937'
            }}
          >
            📌 Pin as color group
          </button>
        )}
        {colorGroups.map(group => (
          <span
            key={group.query}
            data-testid="graph-webgl-color-group"
            title={`Nodes matching “${group.query}” — click ✕ to remove`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '2px 8px',
              borderRadius: 12,
              fontSize: 11,
              border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
              backgroundColor: dark ? '#1f2937cc' : '#ffffffcc',
              color: dark ? '#e5e7eb' : '#1f2937',
              backdropFilter: 'blur(4px)'
            }}
          >
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: group.color }} />
            {group.query}
            <span
              style={{ cursor: 'pointer', opacity: 0.7 }}
              onClick={() => handleRemoveGroup(group.query)}
            >
              ✕
            </span>
          </span>
        ))}
      </div>
      {hoverInfo && !searchPanelOpen && (
        <NetworkHoverCard
          info={hoverInfo}
          renderer={liveRenderer}
          dark={dark}
          renaming={renaming}
          onRenaming={setRenaming}
          onRename={onRenameNode}
          onEnter={hover.enterCard}
          onLeave={hover.leaveCard}
          actions={[
            hoverInfo.id !== focus?.id && {
              testid: 'graph-webgl-hover-focus', label: '🎯 Focus', title: 'Focus on this node’s neighborhood (also: double-click the node)',
              onClick: () => setFocus(prev => ({ id: hoverInfo.id, depth: prev?.depth ?? 1 }))
            },
            !!onToggleNodeChildren && (hasNodeChildren?.(hoverInfo.id) ?? false) && {
              testid: 'graph-webgl-hover-children',
              label: isNodeExpanded?.(hoverInfo.id) ? '➖ Collapse' : '➕ Expand',
              title: isNodeExpanded?.(hoverInfo.id) ? 'Collapse children' : 'Expand children',
              onClick: () => onToggleNodeChildren?.(hoverInfo.id)
            },
            !!onLoadMore && !!card && (card.shown > 0 || !!isNodeExpanded?.(hoverInfo.id)) && card.shown < card.total && {
              testid: 'graph-webgl-load-more',
              label: `➕ Load ${Math.min(PER_CLICK, card.total - card.shown)} more (${card.shown.toLocaleString('en-US')} of ${card.total.toLocaleString('en-US')})`,
              title: 'Show more subclasses of this class',
              onClick: () => onLoadMore(hoverInfo.id)
            },
            ...(relationsOf?.(hoverInfo.id) ?? []).slice(0, 4).map(group => ({
              testid: 'graph-webgl-show-related',
              label: `🔗 ${group.label} (${group.targets.length.toLocaleString('en-US')})`,
              title: `Show the classes linked by “${group.label}” that are not in the graph yet`,
              onClick: () => onShowRelated?.(group.targets)
            })),
            !!onGoToEntity && {
              testid: 'graph-webgl-hover-entity', label: '📄 Entity', title: 'Go to this entity in the Entities tab',
              onClick: () => onGoToEntity?.(hoverInfo.id)
            }
          ]}
          changes={[
            !!canEdit && !!onRenameNode && hoverInfo.type === 'class' && renaming?.id !== hoverInfo.id && {
              testid: 'graph-webgl-hover-rename', label: '✏️ Rename', title: 'Rename this class (changes the label, not the IRI)',
              onClick: () => (onViewOnlyAction ? onViewOnlyAction() : setRenaming({ id: hoverInfo.id, value: hoverInfo.label }))
            },
            !!canEdit && !!onAddChildNode && hoverInfo.type === 'class' && {
              testid: 'graph-webgl-hover-add-child', label: '🌱 Sub', title: 'Add a subclass under this class',
              onClick: () => onAddChildNode?.(hoverInfo.id)
            },
            !!canEdit && !!onDeleteNode && hoverInfo.type === 'class' && {
              testid: 'graph-webgl-hover-delete', label: '🗑 Delete', title: 'Delete this class (asks for confirmation)',
              onClick: () => onDeleteNode?.(hoverInfo.id)
            }
          ]}
        />
      )}
      <OverviewMap graph={graph} renderer={liveRenderer} onPick={centreOn} dark={dark} />
      <div
        ref={containerRef}
        data-testid="graph-webgl-canvas"
        style={{ width: '100%', height: '100%', minHeight: 400 }}
      />
    </div>
  );
});

WebGLGraphView.displayName = 'WebGLGraphView';

