import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHealthRefreshAfterSave } from "../hooks/useHealthRefreshAfterSave";
import { pageToView, type HealthView } from "../utils/healthReportState";
import { page, running } from "./healthReportFixtures";
import { renderHook } from "./hookHarness";

const finished: HealthView = pageToView(page(), null);
const stale: HealthView = { ...(pageToView(page(), null) as Extract<HealthView, { kind: "report" }>), stale: true };
const scanning: HealthView = pageToView(running(), null);

function saved(projectId: string) {
  window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId } }));
}

function settle() {
  act(() => {
    vi.advanceTimersByTime(1500);
  });
}

interface Props {
  enabled: boolean;
  view: HealthView;
  projectId: string;
}

describe("useHealthRefreshAfterSave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(initial: Partial<Props> = {}) {
    const start = vi.fn();
    const hook = renderHook(
      (props: Props) => useHealthRefreshAfterSave({ ...props, start }),
      { enabled: true, view: finished, projectId: "p1", ...initial },
    );
    return { start, hook };
  }

  it("starts a new check after a save when a finished report is on screen", () => {
    const { start, hook } = setup();
    act(() => saved("p1"));
    settle();
    expect(start).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("also starts when the report on screen was already marked out of date", () => {
    const { start, hook } = setup({ view: stale });
    act(() => saved("p1"));
    settle();
    expect(start).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it.each([
    ["not checked yet", { kind: "notChecked" } as HealthView],
    ["still starting", { kind: "starting" } as HealthView],
    ["a check in progress", scanning],
    ["an error", { kind: "error", checks: [] } as HealthView],
    ["waiting for the saved copy", { kind: "waiting", reason: "SAVED_COPY", retryAt: null } as HealthView],
  ])("does nothing when the panel shows %s", (_label, view) => {
    const { start, hook } = setup({ view });
    act(() => saved("p1"));
    settle();
    expect(start).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("does nothing when refreshing is not enabled, such as a closed panel or web", () => {
    const { start, hook } = setup({ enabled: false });
    act(() => saved("p1"));
    settle();
    expect(start).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("ignores a save in another project", () => {
    const { start, hook } = setup();
    act(() => saved("other"));
    settle();
    expect(start).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("merges a quick burst of saves into one new check", () => {
    const { start, hook } = setup();
    act(() => {
      saved("p1");
      saved("p1");
    });
    settle();
    expect(start).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("does not start if a check began on its own before the delay ended", () => {
    const { start, hook } = setup();
    act(() => saved("p1"));
    hook.rerender({ enabled: true, view: scanning, projectId: "p1" });
    settle();
    expect(start).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("does not start once the panel was closed during the delay", () => {
    const { start, hook } = setup();
    act(() => saved("p1"));
    hook.rerender({ enabled: false, view: finished, projectId: "p1" });
    settle();
    expect(start).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("stops listening after unmount", () => {
    const { start, hook } = setup();
    hook.unmount();
    act(() => saved("p1"));
    settle();
    expect(start).not.toHaveBeenCalled();
  });
});
