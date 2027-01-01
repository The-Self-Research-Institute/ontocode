import React, { useEffect, useRef, useState } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import { MapCanvas } from './MapCanvas';
import { paintMap, planMap, type MapPlan } from './overviewPaint';
import type { Point } from './steadyLayout';

interface Props {
  graph: Graph;
  renderer: Sigma | null;
  onPick: (point: Point) => void;
  dark: boolean;
}

export function OverviewMap({ graph, renderer, onPick, dark }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const planRef = useRef<MapPlan | null>(null);
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    if (!renderer || renderer.getGraph() !== graph) return;
    let frame: number | null = null;
    const draw = () => {
      frame = null;
      const points = graph.mapNodes((_id, attrs) => ({ x: attrs.x as number, y: attrs.y as number }));
      const { width, height } = renderer.getDimensions();
      const a = renderer.viewportToGraph({ x: 0, y: 0 });
      const b = renderer.viewportToGraph({ x: width, y: height });
      const seen = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
      planRef.current = planMap(points, seen, width, 'up');
      setNeeded(!!planRef.current);
      if (planRef.current && canvasRef.current) paintMap(canvasRef.current, planRef.current, dark);
    };
    const later = () => { frame ??= requestAnimationFrame(draw); };
    renderer.on('afterRender', later);
    later();
    return () => {
      renderer.off('afterRender', later);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [graph, dark, renderer]);

  return <MapCanvas canvasRef={canvasRef} shown={needed} dark={dark} onPick={(x, y) => { if (planRef.current) onPick(planRef.current.toGraph(x, y)); }} />;
}
