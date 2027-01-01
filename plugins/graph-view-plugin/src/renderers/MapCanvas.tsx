import React from 'react';
import { MAP } from './networkFrame';

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  shown: boolean;
  dark: boolean;
  onPick: (x: number, y: number) => void;
}

export function MapCanvas({ canvasRef, shown, dark, onPick }: Props) {
  return (
    <canvas
      ref={canvasRef}
      data-testid="graph-overview-map"
      role="img"
      aria-label="Overview map of the whole graph. Click to move there."
      onClick={e => {
        const area = e.currentTarget.getBoundingClientRect();
        onPick(e.clientX - area.left, e.clientY - area.top);
      }}
      style={{
        display: shown ? 'block' : 'none',
        position: 'absolute',
        right: MAP.right,
        bottom: MAP.bottom,
        zIndex: 15,
        width: MAP.width,
        height: MAP.height,
        borderRadius: 8,
        cursor: 'pointer',
        border: `1px solid ${dark ? '#374151' : '#d1d5db'}`,
        backgroundColor: dark ? '#111827e6' : '#ffffffe6'
      }}
    />
  );
}
