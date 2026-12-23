import React, { useEffect, useRef, useState, type RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import { boxOf, toCamera, type Frame } from './networkFrame';

const WIDTH = 150;
const HEIGHT = 104;
const MARGIN = 6;
const MIN_STAGE = 640;

interface Props {
  graph: Graph;
  renderer: Sigma | null;
  frameRef: RefObject<Frame>;
  dark: boolean;
}

export function OverviewMap({ graph, renderer, frameRef, dark }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toGraphRef = useRef<(x: number, y: number) => { x: number; y: number }>(() => ({ x: 0, y: 0 }));
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    if (!renderer || renderer.getGraph() !== graph) return;
    let frame: number | null = null;
    const draw = () => {
      frame = null;
      const points = graph.mapNodes((_id, attrs) => ({ x: attrs.x as number, y: attrs.y as number }));
      const box = boxOf(points);
      const { width, height } = renderer.getDimensions();
      if (!box || width < MIN_STAGE) {
        setNeeded(false);
        return;
      }
      const a = renderer.viewportToGraph({ x: 0, y: 0 });
      const b = renderer.viewportToGraph({ x: width, y: height });
      const view = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
      const allShown = view.minX <= box.minX && view.maxX >= box.maxX && view.minY <= box.minY && view.maxY >= box.maxY;
      setNeeded(!allShown);
      const pen = canvasRef.current?.getContext('2d');
      if (allShown || !pen) return;

      const scale = Math.min((WIDTH - 2 * MARGIN) / Math.max(1e-9, box.maxX - box.minX), (HEIGHT - 2 * MARGIN) / Math.max(1e-9, box.maxY - box.minY));
      const middle = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
      const across = (x: number) => WIDTH / 2 + (x - middle.x) * scale;
      const down = (y: number) => HEIGHT / 2 - (y - middle.y) * scale;
      toGraphRef.current = (x, y) => ({ x: middle.x + (x - WIDTH / 2) / scale, y: middle.y - (y - HEIGHT / 2) / scale });
      const sharp = window.devicePixelRatio || 1;
      pen.canvas.width = WIDTH * sharp;
      pen.canvas.height = HEIGHT * sharp;
      pen.scale(sharp, sharp);
      pen.fillStyle = dark ? '#93c5fd' : '#3b82f6';
      points.forEach(point => pen.fillRect(across(point.x) - 1, down(point.y) - 1, 2, 2));
      pen.strokeStyle = dark ? '#fbbf24' : '#d97706';
      pen.lineWidth = 1.5;
      const left = Math.max(1, across(view.minX));
      const top = Math.max(1, down(view.maxY));
      pen.strokeRect(left, top, Math.min(WIDTH - 1, across(view.maxX)) - left, Math.min(HEIGHT - 1, down(view.minY)) - top);
    };
    const later = () => { frame ??= requestAnimationFrame(draw); };
    renderer.on('afterRender', later);
    later();
    return () => {
      renderer.off('afterRender', later);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [graph, dark, renderer, needed]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="graph-overview-map"
      role="img"
      aria-label="Overview map of the whole graph. Click to move there."
      onClick={e => {
        const area = e.currentTarget.getBoundingClientRect();
        const point = toGraphRef.current(e.clientX - area.left, e.clientY - area.top);
        renderer?.getCamera().animate(toCamera(frameRef.current, point), { duration: 300 });
      }}
      style={{
        display: needed ? 'block' : 'none',
        position: 'absolute',
        right: 16,
        bottom: 60,
        zIndex: 15,
        width: WIDTH,
        height: HEIGHT,
        borderRadius: 8,
        cursor: 'pointer',
        border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
        backgroundColor: dark ? '#111827e6' : '#ffffffe6'
      }}
    />
  );
}
