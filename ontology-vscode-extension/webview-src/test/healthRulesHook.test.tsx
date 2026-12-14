import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useHealthRules, type HealthRulesMode } from "../hooks/useHealthRules";
import { flush, renderHook } from "./hookHarness";

const { saved, read } = vi.hoisted(() => ({ saved: vi.fn(), read: vi.fn() }));

vi.mock("../services/healthShapesService", () => ({ fetchSavedShapes: saved, readShapes: read }));

type Props = { open: boolean; mode: HealthRulesMode };
const run = (props: Props) => renderHook(({ open, mode }: Props) => useHealthRules("p", open, mode), props);

beforeEach(() => {
  saved.mockReset();
  read.mockReset();
});

describe("noticing that shape rules differ from the saved ones", () => {
  it("asks nothing and reports no change when there is no mode or the panel is closed", async () => {
    const off = run({ open: true, mode: null });
    const closed = run({ open: false, mode: "FILE" });
    await flush();

    expect(saved).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(off.result.current.change).toBe("SAME");
    expect(closed.result.current.change).toBe("SAME");
  });

  it("on desktop compares the rules in the saved file with the rules in the open edits", async () => {
    saved.mockResolvedValue({ known: true, text: "old" });
    read.mockResolvedValue(["new"]);
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(read).toHaveBeenCalledWith("p", false);
    expect(hook.result.current).toEqual({ change: "DIFFER", saved: { known: true, text: "old" }, edits: { known: true, text: "new" } });
  });

  it("reports no change when both sides have the same rules", async () => {
    saved.mockResolvedValue({ known: true, text: "same\r\n" });
    read.mockResolvedValue(["same"]);
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(hook.result.current.change).toBe("SAME");
  });

  it("treats a saved file with no rules and edits with rules as a difference", async () => {
    saved.mockResolvedValue({ known: true, text: null });
    read.mockResolvedValue(["new"]);
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(hook.result.current.change).toBe("DIFFER");
    expect(hook.result.current.saved.text).toBeNull();
  });

  it("does not guess when the saved file could not be read", async () => {
    saved.mockResolvedValue(null);
    read.mockResolvedValue(["new"]);
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(hook.result.current.change).toBe("UNKNOWN");
  });

  it("does not guess when there are two rule texts", async () => {
    saved.mockResolvedValue({ known: true, text: "a" });
    read.mockResolvedValue(["a", "b"]);
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(hook.result.current.change).toBe("UNKNOWN");
  });

  it("in a web draft compares the published rules with the draft rules and never asks for the saved file", async () => {
    read.mockImplementation((_id: string, draft: boolean) => Promise.resolve(draft ? ["draft rules"] : ["published rules"]));
    const hook = run({ open: true, mode: "DRAFT" });
    await flush();

    expect(saved).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledWith("p", true);
    expect(read).toHaveBeenCalledWith("p", false);
    expect(hook.result.current.change).toBe("DIFFER");
    expect(hook.result.current.edits.text).toBe("draft rules");
  });

  it("reports unknown instead of an error when reading the rules fails", async () => {
    saved.mockResolvedValue({ known: true, text: "a" });
    read.mockRejectedValue(new Error("down"));
    const hook = run({ open: true, mode: "FILE" });
    await flush();

    expect(hook.result.current.change).toBe("UNKNOWN");
  });

  it("reads the rules again after the file was saved, so a changed-rules notice clears", async () => {
    saved.mockResolvedValueOnce({ known: true, text: "old" });
    read.mockResolvedValueOnce(["new"]);
    saved.mockResolvedValueOnce({ known: true, text: "new" });
    read.mockResolvedValueOnce(["new"]);
    const hook = renderHook(() => useHealthRules("saved-rules", true, "FILE"), undefined);
    await flush();
    expect(hook.result.current.change).toBe("DIFFER");

    act(() => {
      window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId: "saved-rules" } }));
    });
    await flush();

    expect(saved).toHaveBeenCalledTimes(2);
    expect(hook.result.current.change).toBe("SAME");
  });

  it("does not read again for a save in another project", async () => {
    saved.mockResolvedValue({ known: true, text: "old" });
    read.mockResolvedValue(["new"]);
    renderHook(() => useHealthRules("saved-rules", true, "FILE"), undefined);
    await flush();

    act(() => {
      window.dispatchEvent(new CustomEvent("ontologyChangesSaved", { detail: { projectId: "other" } }));
    });
    await flush();

    expect(saved).toHaveBeenCalledTimes(1);
  });
});
