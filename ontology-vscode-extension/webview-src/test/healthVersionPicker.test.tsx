import React, { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HealthVersionPicker, { VERSION_ACTION } from "../components/healthReport/HealthVersionPicker";
import { useHealthVersionRun } from "../hooks/useHealthVersionRun";
import type { HealthView } from "../utils/healthReportState";
import { flush, mount, renderHook } from "./hookHarness";
import { page } from "./healthReportFixtures";

const machine = () => ({ start: vi.fn(), stop: vi.fn() }) as never as { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
const finished = (): HealthView => ({ kind: "report", report: page({ reportId: "s" }), stale: false } as never);
const running = (): HealthView => ({ kind: "report", report: page({ reportId: "s", status: "RUNNING" }), stale: false } as never);
const idle = { kind: "notChecked" } as HealthView;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("version picker", () => {
  it("shows the three choices, the button wording and a no-auto-run note", () => {
    const mounted = mount();
    const onChange = vi.fn();
    mounted.render(<HealthVersionPicker version="EDITS" disabled={false} onChange={onChange} />);

    const radios = [...mounted.container.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    expect(radios.map((radio) => radio.value)).toEqual(["SAVED", "EDITS", "BOTH"]);
    expect(radios.map((radio) => radio.checked)).toEqual([false, true, false]);
    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual(["Last saved file", "Current edits", "Compare both versions"]);
    expect(mounted.container.textContent).toContain("Saved file");
    expect(mounted.container.textContent).toContain("Compare");
    expect(mounted.container.textContent).toContain("Your file stays as it is.");
    expect(mounted.container.textContent).toContain("Nothing runs until you press the button.");
    expect(VERSION_ACTION).toEqual({ SAVED: "Check saved file", EDITS: "Check current edits", BOTH: "Compare both versions" });

    act(() => radios[2].click());
    expect(onChange).toHaveBeenCalledWith("BOTH");
    mounted.unmount();
  });

  it("says which rules each choice uses only when the rules changed", () => {
    const mounted = mount();
    mounted.render(<HealthVersionPicker version="BOTH" disabled={false} onChange={() => undefined} rulesChanged />);
    expect(mounted.container.textContent).toContain("Your current rules on both versions.");

    mounted.render(<HealthVersionPicker version="EDITS" disabled={false} onChange={() => undefined} rulesChanged />);
    expect(mounted.container.textContent).toContain("Your new rules, not saved yet.");

    mounted.render(<HealthVersionPicker version="EDITS" disabled={false} onChange={() => undefined} />);
    expect(mounted.container.textContent).not.toContain("Your new rules, not saved yet");
    mounted.unmount();
  });

  it("is disabled while a scan runs", () => {
    const mounted = mount();
    mounted.render(<HealthVersionPicker version="SAVED" disabled onChange={() => undefined} />);

    expect(mounted.container.querySelector("fieldset")?.disabled).toBe(true);
    mounted.unmount();
  });
});

describe("running the chosen version", () => {
  const args = (over: Record<string, unknown> = {}) => {
    const saved = { view: idle, machine: machine() };
    const edits = { view: idle, machine: machine() };
    return { saved, edits, props: { projectId: "p", version: "SAVED", editsAvailable: true, saved, edits, picked: ["MISSING_LABEL"], request: null, ...over } };
  };

  it("checks only the saved file for Last saved file", () => {
    const { saved, edits, props } = args();
    const hook = renderHook(useHealthVersionRun as never, props as never) as never as { result: { current: { run: () => void } } };
    hook.result.current.run();

    expect(saved.machine.start).toHaveBeenCalledTimes(1);
    expect(edits.machine.start).not.toHaveBeenCalled();
  });

  it("checks only the snapshot for Current edits", () => {
    const { saved, edits, props } = args({ version: "EDITS" });
    const hook = renderHook(useHealthVersionRun as never, props as never) as never as { result: { current: { run: () => void } } };
    hook.result.current.run();

    expect(edits.machine.start).toHaveBeenCalledTimes(1);
    expect(saved.machine.start).not.toHaveBeenCalled();
  });

  it("falls back to the saved file when there are no unsaved edits", () => {
    const { saved, edits, props } = args({ version: "EDITS", editsAvailable: false });
    const hook = renderHook(useHealthVersionRun as never, props as never) as never as { result: { current: { run: () => void } } };
    hook.result.current.run();

    expect(saved.machine.start).toHaveBeenCalledTimes(1);
    expect(edits.machine.start).not.toHaveBeenCalled();
  });

  it("reuses a fresh complete saved report and checks only the snapshot", () => {
    const base = args({ version: "BOTH" });
    base.saved.view = finished();
    const hook = renderHook(useHealthVersionRun as never, base.props as never) as never as { result: { current: { run: () => void } } };
    hook.result.current.run();

    expect(base.saved.machine.start).not.toHaveBeenCalled();
    expect(base.edits.machine.start).toHaveBeenCalledTimes(1);
  });

  it("runs the saved check first and the snapshot only after it finishes, never both at once", async () => {
    const base = args({ version: "BOTH" });
    const hook = renderHook(useHealthVersionRun as never, base.props as never) as never as {
      result: { current: { run: () => void; checkingSaved: boolean } };
      rerender: (props: never) => void;
    };
    act(() => hook.result.current.run());

    expect(base.saved.machine.start).toHaveBeenCalledTimes(1);
    expect(base.edits.machine.start).not.toHaveBeenCalled();
    expect(hook.result.current.checkingSaved).toBe(true);

    hook.rerender({ ...base.props, saved: { ...base.saved, view: running() } } as never);
    await flush();
    expect(base.edits.machine.start).not.toHaveBeenCalled();

    hook.rerender({ ...base.props, saved: { ...base.saved, view: finished() } } as never);
    await flush();
    expect(base.edits.machine.start).toHaveBeenCalledTimes(1);
    expect(hook.result.current.checkingSaved).toBe(false);
  });

  it("stopping during the saved step stops it and never starts the snapshot", async () => {
    const base = args({ version: "BOTH" });
    const hook = renderHook(useHealthVersionRun as never, base.props as never) as never as {
      result: { current: { run: () => void; stop: () => void } };
      rerender: (props: never) => void;
    };
    act(() => hook.result.current.run());
    act(() => hook.result.current.stop());
    hook.rerender({ ...base.props, saved: { ...base.saved, view: finished() } } as never);
    await flush();

    expect(base.saved.machine.stop).toHaveBeenCalledTimes(1);
    expect(base.edits.machine.start).not.toHaveBeenCalled();
  });

  it("does not start the snapshot when the saved check fails", async () => {
    const base = args({ version: "BOTH" });
    const hook = renderHook(useHealthVersionRun as never, base.props as never) as never as {
      result: { current: { run: () => void; checkingSaved: boolean } };
      rerender: (props: never) => void;
    };
    act(() => hook.result.current.run());
    hook.rerender({ ...base.props, saved: { ...base.saved, view: { kind: "error" } } } as never);
    await flush();

    expect(base.edits.machine.start).not.toHaveBeenCalled();
    expect(hook.result.current.checkingSaved).toBe(false);
  });
});
