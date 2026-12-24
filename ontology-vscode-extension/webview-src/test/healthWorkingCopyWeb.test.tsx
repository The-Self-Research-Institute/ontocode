import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useHealthWorkingCopy } from "../hooks/useHealthWorkingCopy";
import { flush, renderHook } from "./hookHarness";

const { workingCopy, desktop } = vi.hoisted(() => ({ workingCopy: vi.fn(), desktop: vi.fn() }));

vi.mock("../services/healthReportService", () => ({ healthWorkingCopy: workingCopy }));
vi.mock("../utils/desktop", () => ({ isDesktop: desktop }));

beforeEach(() => {
  workingCopy.mockReset();
  desktop.mockReset();
});

describe("asking whether there are unsaved edits", () => {
  it("never calls the server in the web app or VS Code", async () => {
    desktop.mockReturnValue(false);
    workingCopy.mockResolvedValue({ unsavedEdits: true, editsRevision: "r" });
    const hook = renderHook(({ open }: { open: boolean }) => useHealthWorkingCopy("p", open), { open: true });
    await flush();

    expect(workingCopy).not.toHaveBeenCalled();
    expect(hook.result.current).toEqual({ unsavedEdits: false, editsRevision: null });
  });

  it("asks once when the desktop panel opens and reports what the server says", async () => {
    desktop.mockReturnValue(true);
    workingCopy.mockResolvedValue({ unsavedEdits: true, editsRevision: "r1" });
    const hook = renderHook(({ open }: { open: boolean }) => useHealthWorkingCopy("p", open), { open: true });
    await flush();

    expect(workingCopy).toHaveBeenCalledTimes(1);
    expect(workingCopy).toHaveBeenCalledWith("p");
    expect(hook.result.current).toEqual({ unsavedEdits: true, editsRevision: "r1" });
  });

  it("does not ask while the panel is closed and treats a failed answer as no unsaved edits", async () => {
    desktop.mockReturnValue(true);
    workingCopy.mockRejectedValue(new Error("down"));
    const closed = renderHook(({ open }: { open: boolean }) => useHealthWorkingCopy("p", open), { open: false });
    await flush();
    expect(workingCopy).not.toHaveBeenCalled();

    closed.rerender({ open: true });
    await flush();
    expect(workingCopy).toHaveBeenCalledTimes(1);
    expect(closed.result.current).toEqual({ unsavedEdits: false, editsRevision: null });
  });

  it("asks again after the file was saved, so the unsaved flag clears", async () => {
    desktop.mockReturnValue(true);
    workingCopy.mockResolvedValueOnce({ unsavedEdits: true, editsRevision: "r1" });
    workingCopy.mockResolvedValueOnce({ unsavedEdits: false, editsRevision: null });
    const hook = renderHook(({ open }: { open: boolean }) => useHealthWorkingCopy("saved-copy", open), { open: true });
    await flush();
    expect(hook.result.current.unsavedEdits).toBe(true);

    act(() => {
      window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId: "saved-copy" } }));
    });
    await flush();

    expect(workingCopy).toHaveBeenCalledTimes(2);
    expect(hook.result.current).toEqual({ unsavedEdits: false, editsRevision: null });
  });

  it("ignores a save in another project", async () => {
    desktop.mockReturnValue(true);
    workingCopy.mockResolvedValue({ unsavedEdits: true, editsRevision: "r1" });
    renderHook(({ open }: { open: boolean }) => useHealthWorkingCopy("saved-copy", open), { open: true });
    await flush();

    act(() => {
      window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId: "other" } }));
    });
    await flush();

    expect(workingCopy).toHaveBeenCalledTimes(1);
  });
});
