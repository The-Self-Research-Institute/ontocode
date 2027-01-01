import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import type { OntologyEdge, OntologyNode } from '../types';
import { calm, createCameraMoves } from './cameraMoves';
import { buildGraphologyGraph } from './graphAdapter';
import { growIn, MAX_ANIMATED, type Growth } from './growIn';
import { frameAround, nameSpacing, reachOf, STEADY_FRAME, unitOf, widened, type CameraState, type Frame } from './networkFrame';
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
  arrangement?: number;
  initialViewState: NetworkViewState | null;
  containerRef: RefObject<HTMLDivElement | null>;
  sigmaRef: RefObject<Sigma | null>;
  selectedRef: RefObject<Set<string> | undefined>;
}

const growthPlan = (next: Placement, kept: Set<string>, planRef: { current: Placement | null }): Placement => {
  const earlier = planRef.current;
  const same = earlier && kept.size + earlier.anchors.size > 0 && next.anchors.size < earlier.anchors.size && next.positions.size === earlier.positions.size;
  if (!same) planRef.current = next;
  return same ? { ...earlier, positions: next.positions } : next;
};

export function useSteadyNetwork({ nodes, edges, dark, nodeSize, notes, positions, arrangement = 0, initialViewState, containerRef, sigmaRef, selectedRef }: Options) {
  const restoreRef = useRef(initialViewState);
  const arrangedRef = useRef(arrangement);
  const appliedRef = useRef<Map<string, Point> | null>(null);
  const liveRef = useRef<Graph | null>(null);
  const placesRef = useRef<ReadonlyMap<string, Point>>(new Map());
  const growthRef = useRef<Growth | null>(null);
  const planRef = useRef<Placement | null>(null);
  const rememberedRef = useRef(new Map<string, Point>());
  const frameRef = useRef<Frame>(STEADY_FRAME);
  const reachRef = useRef(1);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  const { graph, placement, kept, before, start, resumeAt, reach } = useMemo(() => {
    const growing = growthRef.current;
    const reached = growing?.elapsed() ?? 0;
    growing?.finish();
    const afresh = arrangement !== arrangedRef.current;
    const restore = afresh ? null : restoreRef.current;
    const saved = restore?.positions ?? (!afresh && positions && positions !== appliedRef.current && positions.size > 0 ? positions : null);
    const shown = new Map<string, Point>();
    if (saved) {
      nodes.forEach(({ id }) => {
        const at = saved.get(id);
        if (at) shown.set(id, at);
      });
      frameRef.current = restore?.camera.frame ?? frameAround(saved.values());
    } else if (liveRef.current && !afresh) {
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
    const goesOn = growing && !moved && shown.size === nodes.length ? growing : null;
    return {
      graph: buildGraphologyGraph(nodes, edges, { dark, positions: next.positions, nodeSize, notes: notesRef.current }),
      placement: next,
      kept: goesOn?.kept ?? new Set(moved ? [] : shown.keys()),
      before: goesOn?.before ?? new Map(moved ? shown : []),
      resumeAt: goesOn ? reached : 0,
      reach: reachOf(frameRef.current, next.positions.values()),
      start: restore?.camera ?? (shown.size === 0 || (mostlyNew && moved) ? 'opening' as const : null)
    };
  }, [nodes, edges, dark, positions, nodeSize, arrangement]);

  useEffect(() => {
    graph.updateEachNodeAttributes((id, attrs) => ({ ...attrs, label: attrs.name + (notes?.get(id) ?? '') }), { attributes: ['label'] });
  }, [graph, notes]);

  const settle = useCallback(() => growthRef.current?.finish(), []);
  const [camera] = useState(() => createCameraMoves({ containerRef, sigmaRef, selectedRef, liveRef, placesRef, frameRef, reachRef, settle }));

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

  const shiftOfChosen = useCallback((): Point => {
    const [chosen] = selectedRef.current?.size === 1 ? selectedRef.current : [];
    const from = rememberedRef.current.get(chosen);
    const to = placement.positions.get(chosen);
    if (!from || !to) return { x: 0, y: 0 };
    rememberedRef.current.set(chosen, to);
    return { x: to.x - from.x, y: to.y - from.y };
  }, [placement, selectedRef]);

  const attach = useCallback((renderer: Sigma): (() => void) => {
    reachRef.current = reach;
    applyFrame(renderer);
    renderer.refresh();
    restoreRef.current = null;
    appliedRef.current = positions ?? null;
    arrangedRef.current = arrangement;
    liveRef.current = graph;
    placesRef.current = placement.positions;
    const shift = shiftOfChosen();
    if (!calm() && (!start || start === 'opening')) {
      const places = new Map([...before].map(([id, { x, y }]) => [id, { x: x + shift.x, y: y + shift.y }]));
      growthRef.current = growIn(graph, growthPlan(placement, kept, planRef), kept, () => { growthRef.current = null; }, resumeAt, places);
    }
    window.addEventListener('keydown', settle);
    const { size } = frameRef.current;
    const leave = camera.follow(renderer, graph, start, [...placement.positions.values()], { x: shift.x / size, y: shift.y / size });
    return () => {
      settle();
      leave();
      window.removeEventListener('keydown', settle);
    };
  }, [graph, placement, kept, before, start, resumeAt, reach, positions, arrangement, settle, applyFrame, camera, shiftOfChosen]);

  useEffect(() => () => settle(), [settle]);

  const getViewState = useCallback((): NetworkViewState | null => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current) return null;
    settle();
    const saved = new Map<string, Point>();
    liveRef.current.forEachNode((id, attrs) => saved.set(id, { x: attrs.x as number, y: attrs.y as number }));
    return { positions: saved, camera: { ...camera.heading(renderer), frame: frameRef.current } };
  }, [camera, settle, sigmaRef]);

  return { graph, kept, camera, attach, applyFrame, getViewState, settle };
}
