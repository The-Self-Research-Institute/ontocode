import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import type { OntologyEdge, OntologyNode } from '../types';
import { buildGraphologyGraph } from './graphAdapter';
import { growIn, type Growth } from './growIn';
import { fittingCamera, frameAround, openingCamera, pinnedCamera, STEADY_FRAME, toCamera, unitOf, type CameraState, type Frame } from './networkFrame';
import { layoutAll, layoutKeeping, type Point } from './steadyLayout';

export interface NetworkViewState {
  positions: Map<string, Point>;
  camera: CameraState & { frame?: Frame };
}

interface Options {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  dark: boolean;
  nodeSize?: number;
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

const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useSteadyNetwork({ nodes, edges, dark, nodeSize, positions, initialViewState, containerRef, sigmaRef, selectedRef }: Options) {
  const restoreRef = useRef(initialViewState);
  const appliedRef = useRef<Map<string, Point> | null>(null);
  const liveRef = useRef<Graph | null>(null);
  const growthRef = useRef<Growth | null>(null);
  const rememberedRef = useRef(new Map<string, Point>());
  const frameRef = useRef<Frame>(STEADY_FRAME);
  const cameraRef = useRef<CameraState | null>(null);
  const fitRef = useRef(false);
  const moveToRef = useRef<(ids: string[]) => void>(() => {});

  const { graph, placement, kept, camera } = useMemo(() => {
    growthRef.current?.finish();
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
    const moved = [...shown].some(([id, at]) => next.positions.get(id)?.x !== at.x || next.positions.get(id)?.y !== at.y);
    return {
      graph: buildGraphologyGraph(nodes, edges, { dark, positions: next.positions, nodeSize }),
      placement: next,
      kept: moved ? new Set<string>() : new Set(shown.keys()),
      camera: restore?.camera ?? (shown.size === 0 ? 'opening' as const : null)
    };
  }, [nodes, edges, dark, positions, nodeSize]);

  const size = useCallback(() => ({
    width: containerRef.current?.clientWidth || 800,
    height: containerRef.current?.clientHeight || 600
  }), [containerRef]);

  const settle = useCallback(() => growthRef.current?.finish(), []);

  const attach = useCallback((renderer: Sigma): (() => void) => {
    const frame = frameRef.current;
    const { width, height } = size();
    renderer.setCustomBBox({ x: [frame.x, frame.x + frame.size], y: [frame.y, frame.y + frame.size] });
    const targets = [...placement.positions.values()];
    const wanted = camera && camera !== 'opening' ? camera : fitRef.current ? fittingCamera(frame, targets, width, height)
      : camera === 'opening' ? openingCamera(frame, targets, width, height) : cameraRef.current;
    if (wanted) renderer.getCamera().setState({ x: wanted.x, y: wanted.y, ratio: wanted.ratio, angle: wanted.angle });
    restoreRef.current = null;
    appliedRef.current = positions ?? null;
    liveRef.current = graph;

    if (!calm() && (!camera || camera === 'opening')) {
      growthRef.current = growIn(graph, placement, kept, () => { growthRef.current = null; });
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
      renderer.getCamera().setState(fitted ?? pinnedCamera(now, before, after));
      before = after;
      const selected = selectedRef.current;
      if (!fitted && selected?.size === 1) requestAnimationFrame(() => moveToRef.current([...selected]));
    };
    renderer.on('resize', onResize);
    return () => {
      settle();
      cameraRef.current = renderer.getCamera().getState();
      box?.removeEventListener('wheel', byHand, { capture: true });
      box?.removeEventListener('pointerdown', settle, { capture: true });
      window.removeEventListener('keydown', settle);
    };
  }, [graph, placement, kept, camera, positions, containerRef, selectedRef, settle, size]);

  useEffect(() => () => settle(), [settle]);

  const glide = useCallback((state: Partial<CameraState>) => {
    sigmaRef.current?.getCamera().animate(state, { duration: calm() ? 0 : 450 });
  }, [sigmaRef]);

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
    if (found.some(({ at }) => at.x > 40 && at.x < width - 40 && at.y > 60 && at.y < height - 40)) return;
    const away = ({ at }: { at: Point }) => Math.hypot(at.x - width / 2, at.y - height / 2);
    const nearest = found.reduce((a, b) => (away(b) < away(a) ? b : a));
    fitRef.current = false;
    glide(toCamera(frameRef.current, nearest.point));
  }, [glide, settle, sigmaRef, size]);
  moveToRef.current = moveTo;

  const zoomBy = useCallback((factor: number) => {
    const current = sigmaRef.current?.getCamera();
    if (!current) return;
    fitRef.current = false;
    glide({ ratio: Math.max(0.02, Math.min(60, current.ratio / factor)) });
  }, [glide, sigmaRef]);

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
    const { x, y, ratio, angle } = renderer.getCamera().getState();
    return { positions: saved, camera: { x, y, ratio, angle, frame: frameRef.current } };
  }, [settle, sigmaRef]);

  const applyFrame = useCallback((renderer: Sigma) => {
    const { x, y, size: across } = frameRef.current;
    renderer.setCustomBBox({ x: [x, x + across], y: [y, y + across] });
  }, []);

  return { graph, attach, applyFrame, frameRef, fitAll, fitToNodes, moveTo, zoomBy, reset, getViewState };
}
