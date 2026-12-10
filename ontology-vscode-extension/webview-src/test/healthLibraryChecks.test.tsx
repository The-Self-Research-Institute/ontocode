import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args), delete: vi.fn() },
}));

import LibraryHealthCheckAll from "../components/healthReport/LibraryHealthCheckAll";
import { HEALTH_CHECK_ORDER, loadCheckChoice, saveCheckChoice } from "../utils/healthCheckChoice";
import { libraryChecksLine } from "../utils/healthLibraryChecksText";

const EIGHT = [...HEALTH_CHECK_ORDER, "SHACL_SHAPES"];

describe("library checks sentence", () => {
  it("says all of them will run, in words", () => {
    expect(libraryChecksLine(EIGHT, EIGHT, 12, 50)).toEqual({
      kind: "all",
      text: "Runs all 8 health checks on 12 files, one after another.",
    });
  });

  it("uses the singular for one file and for a single available check", () => {
    expect(libraryChecksLine(EIGHT, EIGHT, 1, 50).text).toBe("Runs all 8 health checks on 1 file, one after another.");
    expect(libraryChecksLine(["MISSING_LABEL"], ["MISSING_LABEL"], 3, 50).text).toBe("Runs the health check on 3 files, one after another.");
  });

  it("names the checks that are switched off", () => {
    const picked = EIGHT.filter((code) => !["IMPORT_RESOLUTION", "ISOLATED_CLASS", "SHACL_SHAPES"].includes(code));
    expect(libraryChecksLine(EIGHT, picked, 12, 50)).toEqual({
      kind: "some",
      text: "Runs 5 of 8 health checks (not: Broken imports, Isolated classes, Shape rules) on 12 files, one after another.",
    });
  });

  it("shortens a long list of switched off checks", () => {
    const text = libraryChecksLine(EIGHT, ["MISSING_LABEL", "SUBCLASS_CYCLE"], 4, 50).text;
    expect(text).toBe("Runs 2 of 8 health checks (not: Broken imports, Deprecated but used, Unused properties and 3 more) on 4 files, one after another.");
  });

  it("says when only the first files will be checked", () => {
    expect(libraryChecksLine(EIGHT, EIGHT, 70, 50).text).toBe("Runs all 8 health checks on the first 50 of 70 files, one after another.");
  });

  it("says there is nothing to run when nothing is selected", () => {
    expect(libraryChecksLine(EIGHT, [], 12, 50)).toEqual({ kind: "none", text: "No checks selected, so there is nothing to run." });
  });
});

describe("library check all files: choosing checks", () => {
  let root: Root;
  let host: HTMLDivElement;
  const flush = () => act(async () => {
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
  });
  const button = (label: string, scope: ParentNode = document) =>
    [...scope.querySelectorAll("button")].find((item) => item.textContent?.includes(label)) as HTMLButtonElement | undefined;
  const dialog = () => document.querySelector<HTMLElement>("[role='dialog'][aria-label='Choose checks']");

  async function render(fileIds = ["a", "b", "c"]) {
    await act(async () => root.render(<LibraryHealthCheckAll projectId="p" userId="u1" fileIds={fileIds} />));
    await flush();
  }

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    get.mockReset();
    post.mockReset();
    localStorage.clear();
    get.mockImplementation(async (url: string) => (url.endsWith("/checks") ? { checks: EIGHT } : ""));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("shows what will run in words, with no fold-away", async () => {
    await render();
    expect(host.textContent).toContain("Runs all 8 health checks on 3 files, one after another.");
    expect(host.textContent).not.toContain("Health checks to run");
    expect(host.querySelectorAll("details")).toHaveLength(0);
    expect(button("Choose checks ›", host)).toBeDefined();
  });

  it("opens a dialog with the list, and Done closes it and puts focus back on the link", async () => {
    await render();
    const link = button("Choose checks ›", host)!;
    link.focus();
    await act(async () => link.click());
    expect(dialog()).not.toBeNull();
    expect(dialog()!.textContent).toContain("8 of 8 selected");
    expect(dialog()!.querySelectorAll("input[type=checkbox]")).toHaveLength(8);
    await act(async () => button("Done", dialog()!)!.click());
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(link);
  });

  it("closes with Escape", async () => {
    await render();
    await act(async () => button("Choose checks ›", host)!.click());
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
  });

  it("updates the sentence and saves the choice when a check is switched off", async () => {
    await render();
    await act(async () => button("Choose checks ›", host)!.click());
    await act(async () => dialog()!.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[2].click());
    expect(dialog()!.textContent).toContain("7 of 8 selected");
    await act(async () => button("Done", dialog()!)!.click());
    expect(host.textContent).toContain("Runs 7 of 8 health checks (not: Broken imports) on 3 files, one after another.");
    expect(loadCheckChoice("u1")).toHaveLength(7);
  });

  it("starts with only the ticked checks", async () => {
    saveCheckChoice("u1", ["MISSING_LABEL", "SUBCLASS_CYCLE"]);
    post.mockResolvedValue({ batchId: "b1", state: "WAITING", batchesAhead: 0, items: [] });
    await render();
    await act(async () => button("Check all files", host)!.click());
    await flush();
    expect(post.mock.calls[0][1]).toMatchObject({ projectIds: ["p--a", "p--b", "p--c"], checks: ["SUBCLASS_CYCLE", "MISSING_LABEL"] });
  });

  it("disables the button and warns when nothing is selected", async () => {
    saveCheckChoice("u1", []);
    await render();
    expect(host.textContent).toContain("No checks selected, so there is nothing to run.");
    expect(button("Check all files", host)!.disabled).toBe(true);
    expect(button("Choose checks ›", host)).toBeDefined();
  });

  it("states the 50 file limit", async () => {
    await render(Array.from({ length: 70 }, (_, i) => `f${i}`));
    expect(host.textContent).toContain("on the first 50 of 70 files");
  });

  it("hides the sentence and the link while a check of all files is running", async () => {
    get.mockImplementation(async (url: string) => (url.endsWith("/checks")
      ? { checks: EIGHT }
      : { batchId: "b1", state: "RUNNING", batchesAhead: 0, items: [{ projectId: "p--a", state: "CHECKING", reason: null }, { projectId: "p--b", state: "WAITING", reason: null }] }));
    await render(["a", "b"]);
    expect(host.textContent).toContain("Checking 1 of 2");
    expect(host.textContent).not.toContain("Choose checks");
    expect(host.textContent).not.toContain("Runs all");
  });
});
