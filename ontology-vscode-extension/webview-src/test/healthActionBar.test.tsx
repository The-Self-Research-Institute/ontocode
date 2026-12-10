import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import HealthActionBar from "../components/healthReport/HealthActionBar";
import { pageToView, type HealthView } from "../utils/healthReportState";
import { page, running } from "./healthReportFixtures";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

interface Options {
  canCheck?: boolean;
  checksScreen?: boolean;
}

function show(view: HealthView, options: Options = {}) {
  const handlers = { onCheck: vi.fn(), onStop: vi.fn(), onDone: vi.fn() };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(<HealthActionBar view={view} canCheck={options.canCheck ?? true} checksScreen={options.checksScreen ?? false} {...handlers} />);
  });
  return { button: host.querySelector("button"), ...handlers };
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("bottom action bar", () => {
  it("shows a disabled Checking… button while a check starts", () => {
    const { button } = show({ kind: "starting" });
    expect(button?.textContent).toBe("Checking…");
    expect(button?.disabled).toBe(true);
  });

  it("shows a disabled Checking… button while waiting to retry", () => {
    const { button } = show({ kind: "busy", retryAt: 1000 } as HealthView);
    expect(button?.textContent).toBe("Checking…");
    expect(button?.disabled).toBe(true);
  });

  it("offers Check now before anything has run and calls onCheck", () => {
    const { button, onCheck } = show({ kind: "notChecked" } as HealthView);
    expect(button?.textContent).toBe("Check now");
    expect(button?.disabled).toBe(false);
    act(() => button!.click());
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it("offers Check again after an error, an expired report or a wait with no retry time", () => {
    expect(show({ kind: "error", checks: [] }).button?.textContent).toBe("Check again");
    act(() => root?.unmount());
    host?.remove();
    expect(show({ kind: "expired" }).button?.textContent).toBe("Check again");
    act(() => root?.unmount());
    host?.remove();
    expect(show({ kind: "busy", retryAt: null }).button?.textContent).toBe("Check again");
  });

  it("offers Check again on a finished report", () => {
    const { button } = show(pageToView(page(), null));
    expect(button?.textContent).toBe("Check again");
    expect(button?.disabled).toBe(false);
  });

  it("shows Stop while a report is running and calls onStop", () => {
    const { button, onStop, onCheck } = show(pageToView(running(), null));
    expect(button?.textContent).toBe("Stop");
    act(() => button!.click());
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onCheck).not.toHaveBeenCalled();
  });

  it("says Pick at least one check and is disabled when nothing is ticked", () => {
    const { button, onCheck } = show({ kind: "notChecked" } as HealthView, { canCheck: false });
    expect(button?.textContent).toBe("Pick at least one check");
    expect(button?.disabled).toBe(true);
    act(() => button!.click());
    expect(onCheck).not.toHaveBeenCalled();
  });

  it("keeps Stop usable even when nothing is ticked", () => {
    const { button } = show(pageToView(running(), null), { canCheck: false });
    expect(button?.textContent).toBe("Stop");
    expect(button?.disabled).toBe(false);
  });

  it("shows Done on the Choose checks screen and goes back without starting a check", () => {
    const { button, onDone, onCheck } = show(pageToView(page(), null), { checksScreen: true, canCheck: false });
    expect(button?.textContent).toBe("Done");
    expect(button?.disabled).toBe(false);
    act(() => button!.click());
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onCheck).not.toHaveBeenCalled();
  });

  it("renders nothing when there is no action", () => {
    expect(show({ kind: "idle" }).button).toBeNull();
    act(() => root?.unmount());
    host?.remove();
    expect(show({ kind: "noAccess" }).button).toBeNull();
  });
});
