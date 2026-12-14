import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUnsavedFromWorkingCopy } from "../hooks/useUnsavedFromWorkingCopy";
import { flush, renderHook } from "./hookHarness";

const unsaved = vi.hoisted(() => vi.fn());
vi.mock("../utils/hasUnsavedWork", () => ({ hasUnsavedWork: unsaved }));

describe("useUnsavedFromWorkingCopy", () => {
  beforeEach(() => {
    unsaved.mockReset();
  });

  function setup(projectId: string | undefined) {
    const setUnsaved = vi.fn();
    const hook = renderHook(
      (props: { id: string | undefined }) => useUnsavedFromWorkingCopy(props.id, setUnsaved),
      { id: projectId },
    );
    return { setUnsaved, hook };
  }

  it("turns the unsaved flag on when the opened project already has unsaved edits", async () => {
    unsaved.mockResolvedValue(true);
    const { setUnsaved, hook } = setup("p1");
    await flush();
    expect(unsaved).toHaveBeenCalledWith("p1", 0);
    expect(setUnsaved).toHaveBeenCalledWith(true);
    hook.unmount();
  });

  it("never turns the flag off", async () => {
    unsaved.mockResolvedValue(false);
    const { setUnsaved, hook } = setup("p1");
    await flush();
    expect(setUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("does nothing before a project is open", async () => {
    const { setUnsaved, hook } = setup(undefined);
    await flush();
    expect(unsaved).not.toHaveBeenCalled();
    expect(setUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("ignores an answer that arrives after the project changed", async () => {
    let resolveFirst: (value: boolean) => void = () => undefined;
    unsaved.mockImplementationOnce(() => new Promise<boolean>((resolve) => { resolveFirst = resolve; }));
    unsaved.mockResolvedValueOnce(false);
    const setUnsaved = vi.fn();
    const hook = renderHook((props: { id: string }) => useUnsavedFromWorkingCopy(props.id, setUnsaved), { id: "p1" });
    hook.rerender({ id: "p2" });
    await flush();
    await act(async () => {
      resolveFirst(true);
    });
    await flush();
    expect(setUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("ignores an answer that arrives after unmount", async () => {
    let resolveLate: (value: boolean) => void = () => undefined;
    unsaved.mockImplementationOnce(() => new Promise<boolean>((resolve) => { resolveLate = resolve; }));
    const { setUnsaved, hook } = setup("p1");
    hook.unmount();
    await act(async () => {
      resolveLate(true);
    });
    await flush();
    expect(setUnsaved).not.toHaveBeenCalled();
  });
});
