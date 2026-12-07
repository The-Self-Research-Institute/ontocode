import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrollToEntityDetails } from "../utils/scrollToEntityDetails";

describe("scrolling to entity details", () => {
  let container: HTMLElement;
  let details: HTMLElement;
  let frames: Map<number, FrameRequestCallback>;
  let reducedMotion: boolean;

  function advance(time: number) {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(time));
  }

  beforeEach(() => {
    container = document.createElement("main");
    details = document.createElement("section");
    container.append(details);
    document.body.append(container);
    container.scrollTop = 100;
    Object.defineProperties(container, {
      scrollHeight: { value: 1500 },
      clientHeight: { value: 500 },
    });
    vi.spyOn(container, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 120));
    vi.spyOn(details, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 720));
    frames = new Map();
    let id = 0;
    reducedMotion = false;
    vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
      frames.set(++id, callback);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(frame => {
      frames.delete(frame);
    });
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("animates within the workspace and aligns the details at the top", () => {
    scrollToEntityDetails(container, details);
    advance(20);
    advance(170);
    expect(container.scrollTop).toBeGreaterThan(100);
    expect(container.scrollTop).toBeLessThan(700);
    advance(600);
    expect(container.scrollTop).toBe(700);
    expect(frames.size).toBe(0);
  });

  it.each(["pointerdown", "wheel"])("stops animating when the user takes over with %s", event => {
    scrollToEntityDetails(container, details);
    advance(20);
    advance(120);
    const position = container.scrollTop;
    container.dispatchEvent(new Event(event));
    advance(600);
    expect(container.scrollTop).toBe(position);
    expect(frames.size).toBe(0);
  });

  it("jumps directly to the details when reduced motion is enabled", () => {
    reducedMotion = true;
    scrollToEntityDetails(container, details);
    expect(container.scrollTop).toBe(700);
    expect(frames.size).toBe(0);
  });
});
