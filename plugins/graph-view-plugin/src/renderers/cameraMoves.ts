import type { RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import {
  fittingCamera, fromStage, isInView, isOnScreen, nudge, openingCamera, pinnedCamera, ratioAround, toCamera, toStage, zoomedAround, type CameraState, type Frame
} from './networkFrame';
import type { Point } from './steadyLayout';

const MOVE_MS = 450;
const MIN_USABLE = 160;
const CLOSEST = 0.02;
const FARTHEST = 60;

interface Goal { state: CameraState; again?: () => void }

interface Options {
  containerRef: RefObject<HTMLElement | null>;
  sigmaRef: RefObject<Sigma | null>;
  selectedRef: RefObject<Set<string> | undefined>;
  liveRef: RefObject<Graph | null>;
  placesRef: RefObject<ReadonlyMap<string, Point>>;
  frameRef: RefObject<Frame>;
  reachRef: RefObject<number>;
  settle: () => void;
}

export const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const pointsOf = (graph: Graph, ids: Iterable<string> = graph.nodes()): Point[] => {
  const points: Point[] = [];
  for (const id of ids) {
    if (graph.hasNode(id)) points.push({ x: graph.getNodeAttribute(id, 'x'), y: graph.getNodeAttribute(id, 'y') });
  }
  return points;
};

export function createCameraMoves({ containerRef, sigmaRef, selectedRef, liveRef, placesRef, frameRef, reachRef, settle }: Options) {
  let last: { camera: CameraState; isEmpty: boolean } | null = null;
  let goal: Goal | null = null;
  let isFitted = false;
  let isByHand = false;

  const size = () => ({ width: containerRef.current?.clientWidth || 800, height: containerRef.current?.clientHeight || 600 });
  const cameraNow = (renderer: Sigma): CameraState => fromStage(renderer.getCamera().getState(), reachRef.current);
  const heading = (renderer: Sigma): CameraState => goal?.state ?? cameraNow(renderer);

  const glide = (state: Partial<CameraState>, again?: () => void) => {
    const renderer = sigmaRef.current;
    if (!renderer) return;
    const mine: Goal = { state: { ...heading(renderer), ...state }, again };
    goal = mine;
    void renderer.getCamera().animate(toStage(mine.state, reachRef.current), { duration: calm() ? 0 : MOVE_MS }).then(() => {
      if (goal === mine) goal = null;
    });
  };

  const goOn = ({ again }: Goal, state: CameraState) => {
    goal = null;
    if (again) again();
    else glide(state);
  };

  const setCamera = (camera: CameraState) => {
    goal = null;
    sigmaRef.current?.getCamera().cancelAnimation().setState(toStage(camera, reachRef.current));
  };

  const centre = (point: Point, again?: () => void) => {
    isFitted = false;
    glide(toCamera(frameRef.current, point), again);
  };

  const centreOn = (point: Point) => {
    isByHand = true;
    centre(point);
  };

  const fitAll = (): void => {
    if (!liveRef.current) return;
    settle();
    isFitted = true;
    isByHand = true;
    const { width, height } = size();
    const fitted = fittingCamera(frameRef.current, pointsOf(liveRef.current), width, height);
    if (fitted) glide(fitted, fitAll);
  };

  const fitToNodes = (ids: string[]): void => {
    if (!liveRef.current) return;
    settle();
    isFitted = false;
    isByHand = false;
    const { width, height } = size();
    const fitted = fittingCamera(frameRef.current, pointsOf(liveRef.current, ids), width, height);
    if (fitted) glide(fitted, () => fitToNodes(ids));
  };

  const bringIntoView = (ids: string[], around: string[]) => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current || isByHand) return;
    settle();
    const cameraState = toStage(heading(renderer), reachRef.current);
    const isOutside = (point: Point) => !isInView(renderer.graphToViewport(point, { cameraState }), size());
    if (pointsOf(liveRef.current, ids).some(isOutside)) fitToNodes(around);
  };

  const moveTo = (ids: string[]): void => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current) return;
    settle();
    const { width, height } = size();
    const cameraState = toStage(heading(renderer), reachRef.current);
    const found = pointsOf(liveRef.current, ids).map(point => renderer.graphToViewport(point, { cameraState }));
    if (found.length === 0 || found.some(at => isInView(at, { width, height }))) return;
    const away = (at: Point) => Math.hypot(at.x - width / 2, at.y - height / 2);
    const nearest = found.reduce((a, b) => (away(b) < away(a) ? b : a));
    const target = nudge(nearest, { width, height });
    centre(renderer.viewportToGraph({ x: width / 2 + nearest.x - target.x, y: height / 2 + nearest.y - target.y }, { cameraState }), () => moveTo(ids));
  };

  const zoomBy = (factor: number) => {
    const renderer = sigmaRef.current;
    if (!renderer || !liveRef.current) return;
    settle();
    isFitted = false;
    isByHand = true;
    const now = heading(renderer);
    const cameraState = toStage(now, reachRef.current);
    const [chosen] = selectedRef.current?.size === 1 ? pointsOf(liveRef.current, selectedRef.current) : [];
    const isSeen = chosen && isOnScreen(renderer.graphToViewport(chosen, { cameraState }), size());
    glide(zoomedAround(now, isSeen ? toCamera(frameRef.current, chosen) : now, Math.max(CLOSEST, Math.min(FARTHEST, now.ratio / factor))));
  };

  const reset = (around?: string): void => {
    const live = liveRef.current;
    if (!live) return;
    isFitted = false;
    isByHand = true;
    const { width, height } = size();
    const places = placesRef.current;
    const frame = frameRef.current;
    const middle = around && live.hasNode(around) ? places.get(around) : undefined;
    const beside = middle ? live.neighbors(around).flatMap(id => places.get(id) ?? []) : [];
    const aim = middle && { ...toCamera(frame, middle), ratio: ratioAround(frame, middle, beside, width, height) };
    glide({ ...openingCamera(frame, pointsOf(live), width, height), ...aim }, () => reset(around));
  };

  const follow = (renderer: Sigma, graph: Graph, start: CameraState | 'opening' | null, targets: Point[], shift: Point): (() => void) => {
    const frame = frameRef.current;
    const reach = reachRef.current;
    const camera = renderer.getCamera();
    let before = size();
    const moved = (state: CameraState): CameraState => ({ ...state, x: state.x + shift.x, y: state.y + shift.y });
    const isEmpty = (state: CameraState, points: Point[]) => {
      const cameraState = toStage(state, reach);
      return !points.some(point => isOnScreen(renderer.graphToViewport(point, { cameraState }), before));
    };
    const first = (): CameraState | null => {
      if (start && start !== 'opening') return start;
      if (start && !isFitted) return openingCamera(frame, targets, before.width, before.height);
      const same = last && moved(last.camera);
      return !isFitted && same && (last?.isEmpty || !isEmpty(same, targets)) ? same : fittingCamera(frame, targets, before.width, before.height);
    };
    const wanted = first();
    if (wanted) camera.setState(toStage(wanted, reach));

    const box = containerRef.current;
    const letGo = () => { goal = null; settle(); };
    const byHand = () => { isFitted = false; isByHand = true; };
    const onWheel = () => { byHand(); letGo(); };
    const onPress = () => { letGo(); camera.cancelAnimation(); };
    box?.addEventListener('wheel', onWheel, { capture: true, passive: true });
    box?.addEventListener('pointerdown', onPress, { capture: true });
    renderer.on('moveBody', () => { if (renderer.getMouseCaptor().isMoving || renderer.getTouchCaptor().isMoving) byHand(); });
    renderer.on('resize', () => {
      const after = renderer.getDimensions();
      if (after.width === before.width && after.height === before.height) return;
      if (Math.min(after.width, after.height) < MIN_USABLE) return;
      const pinned = (state: CameraState) => pinnedCamera(state, before, after);
      const unfinished = goal;
      const goalNow = unfinished && fromStage(pinned(toStage(unfinished.state, reach)), reach);
      const fitted = !unfinished && isFitted ? fittingCamera(frame, pointsOf(graph), after.width, after.height) : null;
      camera.cancelAnimation().setState(fitted ? toStage(fitted, reach) : pinned(camera.getState()));
      before = after;
      if (unfinished && goalNow) return goOn(unfinished, goalNow);
      const selected = selectedRef.current;
      if (!fitted && selected?.size === 1) requestAnimationFrame(() => moveTo([...selected]));
    });
    if (goal?.again || !start) {
      if (goal) goOn(goal, moved(goal.state));
    } else goal = null;
    return () => {
      const now = cameraNow(renderer);
      last = { camera: now, isEmpty: isEmpty(now, pointsOf(graph)) };
      box?.removeEventListener('wheel', onWheel, { capture: true });
      box?.removeEventListener('pointerdown', onPress, { capture: true });
    };
  };

  return { cameraNow, heading, setCamera, centreOn, fitAll, fitToNodes, bringIntoView, moveTo, zoomBy, reset, follow };
}
