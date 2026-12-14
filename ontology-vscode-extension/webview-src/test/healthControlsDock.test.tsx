import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import HealthControlsDock from "../components/healthReport/HealthControlsDock";
import { HEALTH_DOCK, clampDockHeight } from "../hooks/useHealthDockHeight";
import { mount } from "./hookHarness";

const FULL = 130;
const KEY = "ontocode.healthDockHeight";

const grip = () => document.body.querySelector<HTMLElement>("[role=separator]")!;
const body = () => document.body.querySelector<HTMLElement>(".health-dock-body")!;
const press = (key: string) => act(() => {
  grip().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
});
const pointer = (type: string, clientY: number, pointerId = 1) => {
  const event = new MouseEvent(type, { bubbles: true, clientY, button: 0 });
  Object.defineProperty(event, "pointerId", { value: pointerId });
  return event;
};
const drag = (to: number, from = 500) => {
  act(() => { grip().dispatchEvent(pointer("pointerdown", from)); });
  act(() => { grip().dispatchEvent(pointer("pointermove", to)); });
};
const release = (at: number) => act(() => { grip().dispatchEvent(pointer("pointerup", at)); });

beforeEach(() => {
  window.localStorage.clear();
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => FULL });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get() {
      const wanted = Number.parseInt((this as HTMLElement).style.maxHeight, 10);
      return (this as HTMLElement).classList.contains("health-dock-body") && Number.isFinite(wanted) ? Math.min(wanted, FULL) : FULL;
    },
  });
});

afterEach(() => {
  document.body.innerHTML = "";
  delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
  delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
});

function show(children: React.ReactNode = <p>Notice and picker</p>) {
  const mounted = mount();
  mounted.render(<HealthControlsDock>{children}</HealthControlsDock>);
  return mounted;
}

describe("clampDockHeight", () => {
  it("keeps the height between the minimum and the full content height", () => {
    expect(clampDockHeight(10, FULL)).toBe(HEALTH_DOCK.min);
    expect(clampDockHeight(500, FULL)).toBe(FULL);
    expect(clampDockHeight(77.4, FULL)).toBe(77);
    expect(clampDockHeight(500, 0)).toBe(HEALTH_DOCK.min);
  });
});

describe("the resizable controls area", () => {
  it("shows its content at full height with a named handle", () => {
    const mounted = show();

    expect(body().textContent).toBe("Notice and picker");
    expect(body().style.maxHeight).toBe("");
    expect(grip().getAttribute("aria-label")).toBe("Resize the version and rules area");
    expect(grip().getAttribute("aria-valuenow")).toBe(String(FULL));
    expect(grip().getAttribute("aria-valuemax")).toBe(String(FULL));
    mounted.unmount();
  });

  it("makes the area smaller with the arrow keys and remembers it", () => {
    const mounted = show();
    press("ArrowDown");

    expect(body().style.maxHeight).toBe(`${FULL - HEALTH_DOCK.step}px`);
    expect(window.localStorage.getItem(KEY)).toBe(String(FULL - HEALTH_DOCK.step));
    expect(grip().getAttribute("aria-valuenow")).toBe(String(FULL - HEALTH_DOCK.step));
    mounted.unmount();
  });

  it("goes back to the full height by growing past it, Home or a double click", () => {
    const mounted = show();
    press("ArrowDown");
    press("ArrowUp");
    expect(body().style.maxHeight).toBe("");
    expect(window.localStorage.getItem(KEY)).toBeNull();

    press("End");
    expect(body().style.maxHeight).toBe(`${HEALTH_DOCK.min}px`);
    press("Home");
    expect(body().style.maxHeight).toBe("");

    press("End");
    act(() => { grip().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(body().style.maxHeight).toBe("");
    expect(window.localStorage.getItem(KEY)).toBeNull();
    mounted.unmount();
  });

  it("never goes below the minimum", () => {
    const mounted = show();
    for (let step = 0; step < 10; step += 1) {
      press("ArrowDown");
    }

    expect(body().style.maxHeight).toBe(`${HEALTH_DOCK.min}px`);
    mounted.unmount();
  });

  it("follows the pointer while dragging down and keeps the height on release", () => {
    const mounted = show();
    drag(560);
    expect(body().style.maxHeight).toBe(`${FULL - 60}px`);
    release(560);

    expect(body().style.maxHeight).toBe(`${FULL - 60}px`);
    expect(window.localStorage.getItem(KEY)).toBe(String(FULL - 60));
    mounted.unmount();
  });

  it("drags up past the full height back to automatic", () => {
    window.localStorage.setItem(KEY, "70");
    const mounted = show();
    expect(body().style.maxHeight).toBe("70px");
    drag(300);
    release(300);

    expect(body().style.maxHeight).toBe("");
    expect(window.localStorage.getItem(KEY)).toBeNull();
    mounted.unmount();
  });

  it("puts the height back when the drag is cancelled", () => {
    const mounted = show();
    drag(580);
    act(() => { grip().dispatchEvent(pointer("pointercancel", 580)); });

    expect(body().style.maxHeight).toBe("");
    expect(window.localStorage.getItem(KEY)).toBeNull();
    mounted.unmount();
  });

  it("ignores another pointer while one drag is running", () => {
    const mounted = show();
    drag(560);
    act(() => { grip().dispatchEvent(pointer("pointermove", 590, 2)); });

    expect(body().style.maxHeight).toBe(`${FULL - 60}px`);
    release(560);
    mounted.unmount();
  });

  it("ignores keys that are not resize keys", () => {
    const mounted = show();
    press("a");

    expect(body().style.maxHeight).toBe("");
    mounted.unmount();
  });

  it("ignores a stored height that is too small to be real", () => {
    window.localStorage.setItem(KEY, "3");
    const mounted = show();

    expect(body().style.maxHeight).toBe("");
    mounted.unmount();
  });
});
