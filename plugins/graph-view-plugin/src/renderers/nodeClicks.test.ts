import { describe, expect, it } from 'vitest';
import { heldPress, NodeClicks } from './nodeClicks';

const at = (x: number, timeStamp = 0) => ({ x, y: 0, original: { timeStamp } as Event });

describe('a second click on a class', () => {
  it('means the class that was clicked first, also when the picture moved in between', () => {
    const clicks = new NodeClicks();
    expect(clicks.secondOn('a', at(10))).toBeNull();
    expect(clicks.secondOn(null, at(12, 480))).toBe('a');
    clicks.secondOn('a', at(10));
    expect(clicks.secondOn('b', at(10))).toBe('a');
  });

  it('counts a third click as a new first one', () => {
    const clicks = new NodeClicks();
    clicks.secondOn('a', at(10));
    clicks.secondOn('a', at(10));
    expect(clicks.secondOn('a', at(10))).toBeNull();
  });

  it('is only a new click when it comes late or elsewhere', () => {
    const clicks = new NodeClicks();
    clicks.secondOn('a', at(10));
    expect(clicks.secondOn('a', at(10, 501))).toBeNull();
    expect(clicks.secondOn('b', at(17, 510))).toBeNull();
  });
});

describe('a mouse button that is held while the picture is drawn again', () => {
  const mouse = (changes: object) => ({ isMouseDown: true, lastMouseX: 5, lastMouseY: 6, draggedEvents: 0, isPanningStage: false, settings: { draggedEventsTolerance: 3 }, ...changes }) as any;

  it('stays held for a click and for moving the picture', () => {
    expect(heldPress(mouse({ draggedEvents: 2 }))).toEqual({ isMouseDown: true, lastMouseX: 5, lastMouseY: 6, draggedEvents: 2 });
    expect(heldPress(mouse({ draggedEvents: 9, isPanningStage: true })).isMouseDown).toBe(true);
  });

  it('is let go when it was dragging a class or was not held', () => {
    expect(heldPress(mouse({ draggedEvents: 3 }))).toEqual({});
    expect(heldPress(mouse({ isMouseDown: false }))).toEqual({});
  });
});
