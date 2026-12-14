import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedWork } from "../utils/hasUnsavedWork";

const desktop = vi.hoisted(() => ({ on: false }));
const workingCopy = vi.hoisted(() => vi.fn());

vi.mock("../utils/desktop", () => ({ isDesktop: () => desktop.on, isRealVSCode: () => false }));
vi.mock("../services/healthReportService", () => ({ healthWorkingCopy: workingCopy }));

describe("hasUnsavedWork", () => {
  beforeEach(() => {
    desktop.on = false;
    workingCopy.mockReset();
  });

  it("is true when drafts are waiting, without asking the working copy", async () => {
    desktop.on = true;
    await expect(hasUnsavedWork("p1", 3)).resolves.toBe(true);
    expect(workingCopy).not.toHaveBeenCalled();
  });

  it("on web, follows the draft count and never asks the working copy", async () => {
    await expect(hasUnsavedWork("p1", 0)).resolves.toBe(false);
    await expect(hasUnsavedWork("p1", 2)).resolves.toBe(true);
    expect(workingCopy).not.toHaveBeenCalled();
  });

  it("on desktop, keeps Save on for edits that are not draft entries, such as shape rules", async () => {
    desktop.on = true;
    workingCopy.mockResolvedValue({ unsavedEdits: true, editsRevision: "r1" });
    await expect(hasUnsavedWork("p1", 0)).resolves.toBe(true);
    expect(workingCopy).toHaveBeenCalledWith("p1");
  });

  it("on desktop, is false when nothing is waiting and the working copy matches the file", async () => {
    desktop.on = true;
    workingCopy.mockResolvedValue({ unsavedEdits: false, editsRevision: null });
    await expect(hasUnsavedWork("p1", 0)).resolves.toBe(false);
  });

  it("on desktop, falls back to the draft count when the working copy cannot be read", async () => {
    desktop.on = true;
    workingCopy.mockRejectedValue(new Error("network"));
    await expect(hasUnsavedWork("p1", 0)).resolves.toBe(false);
  });

  it("treats a malformed working copy answer as no unsaved edits", async () => {
    desktop.on = true;
    workingCopy.mockResolvedValue(undefined);
    await expect(hasUnsavedWork("p1", 0)).resolves.toBe(false);
  });
});
