import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { MapCanvas } from './MapCanvas';
import { paintMap, planMap, type MapPlan } from './overviewPaint';

interface Props {
  svgRef: React.RefObject<SVGSVGElement | null>;
  gRef: React.RefObject<SVGGElement | null>;
  zoomRef: React.RefObject<d3.ZoomBehavior<SVGSVGElement, unknown> | null>;
  simulationRef: React.RefObject<d3.Simulation<any, any> | null>;
  dark: boolean;
  moveMs: number;
  onMove: () => void;
}

export function DrawingMap({ svgRef, gRef, zoomRef, simulationRef, dark, moveMs, onMove }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const planRef = useRef<MapPlan | null>(null);
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    const drawing = gRef.current;
    if (!svg || !drawing) return;
    let frame: number | null = null;
    let followed: d3.Simulation<any, any> | null = null;
    const draw = () => {
      frame = null;
      const points = (simulationRef.current?.nodes() ?? []).filter(node => !node.__isChip && Number.isFinite(node.x) && Number.isFinite(node.y));
      const { clientWidth: width, clientHeight: height } = svg;
      const at = d3.zoomTransform(svg);
      const seen = { minX: at.invertX(0), maxX: at.invertX(width), minY: at.invertY(0), maxY: at.invertY(height) };
      planRef.current = planMap(points, seen, width, 'down');
      setNeeded(!!planRef.current);
      if (planRef.current && canvasRef.current) paintMap(canvasRef.current, planRef.current, dark);
    };
    const later = () => {
      if (simulationRef.current !== followed) {
        followed?.on('tick.map', null);
        followed = simulationRef.current;
        followed?.on('tick.map', later);
      }
      frame ??= requestAnimationFrame(draw);
    };
    const moves = new MutationObserver(later);
    moves.observe(drawing, { attributes: true, attributeFilter: ['transform'], childList: true });
    const sizes = new ResizeObserver(later);
    sizes.observe(svg);
    later();
    return () => {
      moves.disconnect();
      sizes.disconnect();
      followed?.on('tick.map', null);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [svgRef, gRef, simulationRef, dark]);

  const moveTo = (x: number, y: number) => {
    if (!svgRef.current || !zoomRef.current || !planRef.current) return;
    const to = planRef.current.toGraph(x, y);
    onMove();
    d3.select(svgRef.current).transition().duration(moveMs).ease(d3.easeCubicOut).call(zoomRef.current.translateTo as any, to.x, to.y);
  };

  return <MapCanvas canvasRef={canvasRef} shown={needed} dark={dark} onPick={moveTo} />;
}
