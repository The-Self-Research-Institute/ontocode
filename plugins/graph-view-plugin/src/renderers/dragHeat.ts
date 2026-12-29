const MOVED_PX = 4;

interface Heatable { alphaTarget(): number; alphaTarget(value: number): Heatable; restart(): unknown }
interface Point { x: number; y: number }

export function dragHeat(simulation: Heatable) {
  let pressed: Point = { x: 0, y: 0 };
  let dragging = false;
  return {
    press(at: Point) {
      pressed = { x: at.x, y: at.y };
      dragging = false;
    },
    move(at: Point, scale: number) {
      if (dragging || Math.hypot(at.x - pressed.x, at.y - pressed.y) * scale < MOVED_PX) return dragging;
      dragging = true;
      simulation.alphaTarget(0.3).restart();
      return true;
    },
    release() {
      if (dragging) simulation.alphaTarget(0);
      dragging = false;
    }
  };
}
