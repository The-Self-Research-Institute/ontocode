import type Sigma from 'sigma';

const SOON_MS = 500;
const SAME_PLACE = 6;

interface Pointer { x: number; y: number; original: Event }
type Mouse = ReturnType<Sigma['getMouseCaptor']>;

export class NodeClicks {
  private last: { id: string; x: number; y: number; at: number } | null = null;

  secondOn(id: string | null, { x, y, original }: Pointer): string | null {
    const at = original.timeStamp;
    const before = this.last;
    this.last = null;
    if (before && at - before.at <= SOON_MS && Math.hypot(x - before.x, y - before.y) <= SAME_PLACE) return before.id;
    if (id !== null) this.last = { id, x, y, at };
    return null;
  }
}

export function heldPress({ isMouseDown, lastMouseX, lastMouseY, draggedEvents, isPanningStage, settings }: Mouse): Partial<Mouse> {
  const isDraggingAClass = !isPanningStage && draggedEvents >= settings.draggedEventsTolerance;
  return isMouseDown && !isDraggingAClass ? { isMouseDown, lastMouseX, lastMouseY, draggedEvents } : {};
}
