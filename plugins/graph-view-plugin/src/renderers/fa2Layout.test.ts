import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Graph from 'graphology';
import { startFA2Layout, WORKER_GRACE_MS } from './fa2Layout';

const { supervisors } = vi.hoisted(() => ({ supervisors: [] as FakeSupervisor[] }));

interface FakeSupervisor {
  graph: Graph;
  worker: EventTarget;
  started: boolean;
  stopped: boolean;
  killed: boolean;
  report(): void;
}

vi.mock('graphology-layout-forceatlas2/worker', () => ({
  default: class implements FakeSupervisor {
    worker = new EventTarget();
    started = false;
    stopped = false;
    killed = false;
    constructor(public graph: Graph) {
      supervisors.push(this);
    }
    start() { this.started = true; }
    stop() { this.stopped = true; }
    kill() { this.killed = true; }
    report() { this.graph.updateEachNodeAttributes((_n, a) => ({ ...a, x: a.x + 1 })); }
  }
}));

const triangle = () => {
  const graph = new Graph({ type: 'directed' });
  graph.addNode('a', { x: 0, y: 0, size: 5 });
  graph.addNode('b', { x: 1, y: 0, size: 5 });
  graph.addNode('c', { x: 0, y: 1, size: 5 });
  graph.addEdge('b', 'a');
  graph.addEdge('c', 'a');
  return graph;
};

const positions = (graph: Graph) => graph.mapNodes((_n, a) => [a.x, a.y]);
const runMs = (graph: Graph) => 1500 + graph.order * 3;

describe('startFA2Layout', () => {
  beforeEach(() => {
    supervisors.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps a worker whose first output arrives after a long main-thread block', () => {
    const graph = triangle();
    startFA2Layout(graph);
    const supervisor = supervisors[0];
    expect(supervisor.started).toBe(true);

    vi.advanceTimersByTime(1200);
    expect(supervisor.killed).toBe(false);

    supervisor.report();
    vi.advanceTimersByTime(runMs(graph) - 1);
    expect(supervisor.stopped).toBe(false);
    vi.advanceTimersByTime(1);
    expect(supervisor.stopped).toBe(true);
    expect(supervisor.killed).toBe(false);
  });

  it('gives the worker its full run time counted from its first output', () => {
    const graph = triangle();
    startFA2Layout(graph);
    vi.advanceTimersByTime(WORKER_GRACE_MS - 1);
    supervisors[0].report();
    vi.advanceTimersByTime(runMs(graph) - 1);
    expect(supervisors[0].stopped).toBe(false);
    expect(supervisors[0].killed).toBe(false);
  });

  it('falls back to the main thread when the worker never reports', () => {
    const graph = triangle();
    const before = positions(graph);
    startFA2Layout(graph);

    vi.advanceTimersByTime(WORKER_GRACE_MS - 1);
    expect(supervisors[0].killed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(supervisors[0].killed).toBe(true);

    vi.advanceTimersByTime(200);
    expect(positions(graph)).not.toEqual(before);
  });

  it('falls back at once when the worker fails to load', () => {
    const graph = triangle();
    const before = positions(graph);
    startFA2Layout(graph);

    supervisors[0].worker.dispatchEvent(new Event('error'));
    expect(supervisors[0].killed).toBe(true);

    vi.advanceTimersByTime(200);
    expect(positions(graph)).not.toEqual(before);
  });

  it('stops listening and kills the worker on cleanup', () => {
    const graph = triangle();
    const cleanup = startFA2Layout(graph);
    cleanup();
    expect(supervisors[0].killed).toBe(true);

    supervisors[0].report();
    vi.advanceTimersByTime(WORKER_GRACE_MS + runMs(graph));
    expect(supervisors[0].stopped).toBe(false);
    expect(graph.listenerCount('eachNodeAttributesUpdated')).toBe(0);
  });
});
