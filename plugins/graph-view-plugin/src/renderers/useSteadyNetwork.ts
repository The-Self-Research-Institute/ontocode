import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import type { OntologyEdge, OntologyNode } from '../types';
import { buildGraphologyGraph } from './graphAdapter';
import { growIn, MAX_ANIMATED, type Growth } from './growIn';
import {
  fittingCamera, frameAround, fromStage, isInView, nameSpacing, nudge, openingCamera, pinnedCamera, reachOf, STEADY_FRAME, toCamera, toStage, unitOf, widened,
  type CameraState, type Frame
} from './networkFrame';
import { layoutAll, layoutKeeping, type Placement, type Point } from './steadyLayout';

export interface NetworkViewState {
  positions: Map<string, Point>;
  camera: CameraState & { frame?: Frame };
}

interface Options {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  dark: boolean;
  nodeSize?: number;
  notes?: ReadonlyMap<string, string>;
  positions?: Map<string, Point>;
  initialViewState: NetworkViewState | null;
  containerRef: RefObject<HTMLDivElement | null>;
  sigmaRef: RefObject<Sigma | null>;
  selectedRef: RefObject<Set<string> | undefined>;
}

const pointsOf = (graph: Graph, ids: Iterable<string> = graph.nodes()): Point[] => {
  const points: Point[] = [];
  for (const id of ids) {
    if (graph.hasNode(id)) points.push({ x: graph.getNodeAttribute(id, 'x'), y: graph.getNodeAttribute(id, 'y') });
  }
  return points;
};

const MIN_USABLE = 160;

const growthPlan = (next: Placement, kept: Set<string>, planRef: { current: Placement | null }): Placement => {
  const earlier = planRef.current;
  const same = earlier && kept.size + earlier.anchors.size > 0 && next.anchors.size < earlier.anchors.size && next.positions.size === earlier.positions.size;
  if (!same) planRef.current = next;
  return same ? { ...earlier, positions: next.positions } : next;
};

const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useSteadyNetwork({ nodes, edges, dark, nodeSize, notes, positions, initialViewState, containerRef, sigmaRef, selectedRef }: Options) {
  const restoreRef = useRef(initialViewState);
  const appliedRef = useRef<Map<string, Point> | null>(null);
  const liveRef = useRef<Graph | null>(null);
  const growthRef = useRef<Growth | null>(null);
  const planRef = useRef<Placement | null>(null);
  const rememberedRef = useRef(new Map<string, Point>());
  const frameRef = useRef<Frame>(STEADY_FRAME);
  const reachRef = useRef(1);
  const cameraRef = useRef<CameraState | null>(null);
  const fitRef = useRef(false);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const moveToRef = useRef<(ids: string[]) => void>(() => {});

  const { graph, placement, kept, camera, resumeAt, reach } = useMemo(() => {
    const growing = growthRef.current;
    const reached = growing?.elapsed() ?? 0;
    growing?.finish();
    const restore = restoreRef.current;
    const saved = restore?.positions ?? (positions && positions !== appliedRef.current && positions.size > 0 ? positions : null);
    const shown = new Map<string, Point>();
    if (saved) {
      nodes.forEach(({ id }) => {
        const at = saved.get(id);
        if (at) shown.set(id, at);
      });
      frameRef.current = restore?.camera.frame ?? frameAround(saved.values());
    } else if (liveRef.current) {
      const ids = new Set(nodes.map(n => n.id));
      liveRef.current.forEachNode((id, attrs) => {
        const at = { x: attrs.x as number, y: attrs.y as number };
        rememberedRef.current.set(id, at);
        if (ids.has(id)) shown.set(id, at);
      });
    }
    if (shown.size === 0) {
      frameRef.current = STEADY_FRAME;
      rememberedRef.current.clear();
    }
    const unit = unitOf(frameRef.current);
    const next = shown.size === 0 ? layoutAll(nodes, edges, unit) : layoutKeeping(nodes, edges, shown, rememberedRef.current, unit);
    const mostlyNew = nodes.length > MAX_ANIMATED && shown.size * 2 < nodes.length;
    const moved = [...shown].some(([id, at]) => next.positions.get(id)?.x !== at.x || next.positions.get(id)?.y !== at.y);
    return {
      graph: buildGraphologyGraph(nodes, edges, { dark, positions: next.positions, nodeSize, notes: notesRef.current }),
      placement: next,
      kept: moved ? new Set<string>() : growing && shown.size === nodes.length ? growing.kept : new Set(shown.keys()),
      resumeAt: growing && !moved && shown.size === nodes.length ? reached : 0,
      reach: reachOf(frameRef.current, next.positions.values()),
      camera: restore?.camera ?? (shown.size === 0 || (mostlyNew && moved) ? 'opening' as const : null)
    };
  }, [nodes, edges, dark, positions, nodeSize]);

  useEffect(() => {
    graph.updateEachNodeAttributes((id, attrs) => ({ ...attrs, label: attrs.name + (notes?.get(id) ?? '') }), { attributes: ['label'] });
  }, [graph, notes]);

  const size = useCallback(() => ({
    width: containerRef.current?.clientWidth || 800,
    height: containerRef.current?.clientHeight || 600
  }), [containerRef]);

  const settle = useCallback(() => growthRef.current?.finish(), []);

  const applyFrame = useCallback((renderer: Sigma) => {
    const wide = reachRef.current;
    const { x, y, size: across } = widened(frameRef.current, wide);
    renderer.setCustomBBox({ x: [x, x + across], y: [y, y + across] });
    if (wide > 1) {
      renderer.setSettings({
        zoomToSizeRatioFunction: ratio => Math.sqrt(ratio * wide),
        ...nameSpacing(renderer.getSetting('labelGridCellSize'), renderer.getSetting('labelDensity'), wide)
      });
    }
  }, []);

  const attach = useCallback((renderer: Sigma): (() => void) => {
    const frame = frameRef.current;
    const { width, height } = size();
    reachRef.current = reach;
    applyFrame(renderer);
    renderer.refresh();
    const targets = [...placement.positions.values()];
    const wanted = camera && camera !== 'opening' ? camera : fitRef.current ? fittingCamera(frame, targets, width, height)
      : camera === 'opening' ? openingCamera(frame, targets, width, height) : cameraRef.current;
    if (wanted) renderer.getCamera().setState(toStage(wanted, reach));
    restoreRef.current = null;
    appliedRef.current = positions ?? null;
    liveRef.current = graph;

    if (!calm() && (!camera || camera === 'opening')) {
      growthRef.current = growIn(graph, growthPlan(placement, kept, planRef), kept, () => { growthRef.current = null; }, resumeAt);
    }
    const box = containerRef.current;
    const byHand = () => { fitRef.current = false; settle(); };
    box?.addEventListener('wheel', byHand, { capture: true, passive: true });
    box?.addEventListener('pointerdown', settle, { capture: true });
    renderer.on('moveBody', () => { if (renderer.getMouseCaptor().isMoving) fitRef.current = false; });
    window.addEventListener('keydown', settle);
    let before = { width, height };
    const onResize = () => {
      const after = renderer.getDimensions();
      if (after.width === before.width && after.height === before.height) return;
      if (Math.min(after.width, after.height) < MIN_USABLE) return;
      const now = renderer.getCamera().getState();
      const fitted = fitRef.current ? fittingCamera(frame, pointsOf(graph), after.width, after.height) : null;
      renderer.getCamera().setState(fitted ? toStage(fitted, reach) : pinnedCamera(now, before, after));
      before = after;
      const selected = selectedRef.current;
      if (!fitted && selected?.size === 1) requestAnimationFrame(() => moveToRef.current([...selected]));
    };
    renderer.on('resize', onResize);
    return () => {
      settle();
      cameraRef.current = fromStage(renderer.getCamera().getState(), reach);
      box?.removeEventListener('wheel', byHand, { capture: true });
      box?.removeEventListener('pointerdown', settle, { capture: true });
      window.removeEventListener('keydown', settle);
    };
  }, [graph, placement, kept, camera, resumeAt, reach, positions, containerRef, selectedRef, settle, size, applyFrame]);

  useEffect(() => () => settle(), [settle]);

  const cameraNow = useCallback((renderer: Sigma) => fromStage(renderer.getCamera().getState(), reachRef.current), []);

  const setCamera = useCallback((camera: CameraState) => {
    sigmaRef.current?.getCamera().setState(toStage(camera, reachRef.current));
  }, [sigmaRef]);

  const glide = useCallback((state: Partial<CameraState>) => {
    const renderer = sigmaRef.current;
    renderer?.getCamera().animate(toStage({ ...cameraNow(renderer), ...state }, reachRef.current), { duration: calm() ? 0 : 450 });
  }, [cameraNow, sigmaRef]);

  const centreOn = useCallback((point: Point) => {
    fitRef.current = false;
    glide(toCamera(frameRef.current, point));
  }, [glide]);

  const fitAll = useCallback(() => {
    if (!liveRef.current) return;
    settle();
    fitRef.current = true;
    const { width, height } = size();
    const fitted = fittingCamera(frameRef.current, pointsOf(liveRef.current), width, height);
    if (fitted) glide(fitted);
  }, [glide, settle, size]);

  const fitToNodes = useCallback((ids: string[]) => {
    if (!liveRef.current) return;
    settle();
    fitRef.current = false;
    const { width, height } = size();
    const fitted = fittingCamera(frameRef.current, pointsOf(liveRef.current, ids), width, height);
    if (fitted) glide(fitted);
  }, [glide, settle, size]);

  const moveTo = useCallback((ids: string[]) => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current) return;
    settle();
    const { width, height } = size();
    const found = pointsOf(liveRef.current, ids).map(point => ({ point, at: renderer.graphToViewport(point) }));
    if (found.length === 0) return;
    if (found.some(({ at }) => isInView(at, { width, height }))) return;
    const away = ({ at }: { at: Point }) => Math.hypot(at.x - width / 2, at.y - height / 2);
    const nearest = found.reduce((a, b) => (away(b) < away(a) ? b : a));
    const target = nudge(nearest.at, { width, height });
    centreOn(renderer.viewportToGraph({ x: width / 2 + nearest.at.x - target.x, y: height / 2 + nearest.at.y - target.y }));
  }, [centreOn, settle, sigmaRef, size]);
  moveToRef.current = moveTo;

  const zoomBy = useCallback((factor: number) => {
    if (!sigmaRef.current) return;
    fitRef.current = false;
    glide({ ratio: Math.max(0.02, Math.min(60, cameraNow(sigmaRef.current).ratio / factor)) });
  }, [cameraNow, glide, sigmaRef]);

  const reset = useCallback(() => {
    if (!liveRef.current) return;
    fitRef.current = false;
    const { width, height } = size();
    glide(openingCamera(frameRef.current, pointsOf(liveRef.current), width, height));
  }, [glide, size]);

  const getViewState = useCallback((): NetworkViewState | null => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current) return null;
    settle();
    const saved = new Map<string, Point>();
    liveRef.current.forEachNode((id, attrs) => saved.set(id, { x: attrs.x as number, y: attrs.y as number }));
    return { positions: saved, camera: { ...cameraNow(renderer), frame: frameRef.current } };
  }, [cameraNow, settle, sigmaRef]);

  return { graph, attach, applyFrame, cameraNow, setCamera, centreOn, fitAll, fitToNodes, moveTo, zoomBy, reset, getViewState, settle };
}
