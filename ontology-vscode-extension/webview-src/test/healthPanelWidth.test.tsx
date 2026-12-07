import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: vi.fn() },
}));

import HealthReport from "../components/healthReport/HealthReport";
import { HEALTH_PANEL, healthPanelLayout } from "../hooks/useHealthPanelWidth";
import { issue, page } from "./healthReportFixtures";

let root: Root;
let host: HTMLDivElement;
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const panel = () => document.querySelector<HTMLElement>("#health-report-panel");
const handle = () => panel()?.querySelector<HTMLElement>("[role='separator']") ?? null;
const docked = () => document.body.classList.contains("health-docked");
const widthVar = () => document.body.style.getPropertyValue("--health-panel-width");

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

async function open(width: number) {
  setViewport(width);
  get.mockResolvedValue(page({ totalIssues: 1, issues: [issue("m1")] }));
  await act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={() => undefined} onOpenImports={() => undefined} />,
  ));
  await wait();
  await act(async () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!.click());
  await wait();
}

function pointer(type: string, clientX: number, pointerId = 1) {
  const event = new MouseEvent(type, { bubbles: true, clientX, button: 0 });
  Object.defineProperty(event, "pointerId", { value: pointerId });
  return event;
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setViewport(1024);
});

describe("panel layout by window width", () => {
  it("docks on a wide window and keeps at least the main minimum for the page", () => {
    expect(healthPanelLayout(420, 1440)).toMatchObject({ width: 420, docked: true, full: false, max: 720 });
    expect(healthPanelLayout(900, 1440).width).toBe(1440 - HEALTH_PANEL.mainMin);
    expect(healthPanelLayout(100, 1440).width).toBe(HEALTH_PANEL.min);
  });

  it("floats over the page when docking would squeeze it", () => {
    expect(healthPanelLayout(420, 1000)).toMatchObject({ width: 420, docked: false, full: false, max: 760 });
    expect(healthPanelLayout(760, 700).width).toBe(652);
  });

  it("takes the full width on a phone", () => {
    expect(healthPanelLayout(420, 375)).toMatchObject({ width: 375, docked: false, full: true });
  });
});

describe("resizing the open panel", () => {
  it("docks on a wide window, shows a handle and undocks on close", async () => {
    await open(1440);
    expect(docked()).toBe(true);
    expect(widthVar()).toBe("420px");
    expect(handle()!.getAttribute("aria-valuenow")).toBe("420");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(docked()).toBe(false);
  });

  it("does not dock on a narrow window and drops the handle on a phone", async () => {
    await open(1000);
    expect(docked()).toBe(false);
    expect(handle()).not.toBeNull();
    await act(async () => { setViewport(375); window.dispatchEvent(new Event("resize")); });
    expect(handle()).toBeNull();
    expect(panel()!.style.width).toBe("100%");
    expect(panel()!.style.top).toBe("0px");
    expect(panel()!.getAttribute("aria-modal")).toBe("true");
    await act(async () => panel()!.querySelector<HTMLButtonElement>('[aria-label="Back to workspace"]')!.click());
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(host.querySelector("button[aria-haspopup='dialog']"));
  });

  it("drags to a new width, stays inside the limits and remembers it", async () => {
    await open(1440);
    const bar = handle()!;
    bar.setPointerCapture = vi.fn();
    await act(async () => {
      bar.dispatchEvent(pointer("pointerdown", 1020));
      bar.dispatchEvent(pointer("pointermove", 1440 - 500));
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    });
    expect(widthVar()).toBe("500px");
    await act(async () => {
      bar.dispatchEvent(pointer("pointermove", 100));
      bar.dispatchEvent(pointer("pointerup", 100));
    });
    expect(widthVar()).toBe("720px");
    expect(window.localStorage.getItem("ontocode.healthPanelWidth")).toBe("720");
    expect(handle()!.getAttribute("aria-valuenow")).toBe("720");
  });

  it("ignores other pointers and restores the width if capture is lost", async () => {
    await open(1440);
    const bar = handle()!;
    bar.setPointerCapture = vi.fn();
    await act(async () => {
      bar.dispatchEvent(pointer("pointerdown", 1018));
      bar.dispatchEvent(pointer("pointermove", 938));
      bar.dispatchEvent(pointer("pointerup", 700, 2));
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    });
    expect(widthVar()).toBe("500px");
    expect(bar.getAttribute("aria-valuenow")).toBe("500");
    await act(async () => bar.dispatchEvent(pointer("lostpointercapture", 938)));
    expect(widthVar()).toBe("420px");
    expect(window.localStorage.getItem("ontocode.healthPanelWidth")).toBeNull();
    expect(document.body.classList.contains("health-panel-dragging")).toBe(false);
  });

  it("keeps the preferred width through a temporary narrow layout", async () => {
    window.localStorage.setItem("ontocode.healthPanelWidth", "560");
    await open(1440);
    expect(widthVar()).toBe("560px");
    await act(async () => { setViewport(1040); window.dispatchEvent(new Event("resize")); });
    expect(widthVar()).toBe("320px");
    await act(async () => { setViewport(1440); window.dispatchEvent(new Event("resize")); });
    expect(widthVar()).toBe("560px");
  });

  it("resizes from the keyboard and resets on double-click", async () => {
    await open(1440);
    await act(async () => handle()!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    expect(widthVar()).toBe(`${420 + HEALTH_PANEL.step}px`);
    await act(async () => handle()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
    expect(widthVar()).toBe(`${HEALTH_PANEL.min}px`);
    await act(async () => handle()!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(widthVar()).toBe("420px");
  });
});
