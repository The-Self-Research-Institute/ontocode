import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import HealthReport from "../components/healthReport/HealthReport";
import { emitCommittedChange } from "../utils/committedChange";
import { markHealthImportCompleted } from "../utils/healthImportMarker";
import { issue, notFound, page, problems } from "./healthReportFixtures";

let root: Root;
let host: HTMLDivElement;
const onOpenEntity = vi.fn();
const onOpenImports = vi.fn();

const wait = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const button = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!;
const dialog = () => document.querySelector<HTMLElement>("#health-report-panel");
const buttonsIn = (el: ParentNode) => Array.from(el.querySelectorAll("button"));
const byText = (el: ParentNode, text: string) => buttonsIn(el).find((b) => b.textContent?.includes(text));
const latestCalls = () => get.mock.calls.filter((call) => String(call[0]).endsWith("/latest")).length;

function render(props: Partial<React.ComponentProps<typeof HealthReport>> = {}) {
  return act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={onOpenEntity} onOpenImports={onOpenImports} {...props} />,
  ));
}

const openPanel = async () => {
  await act(async () => button().click());
  await wait();
};

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
  onOpenEntity.mockReset();
  onOpenImports.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Health button on an ordinary open", () => {
  it("looks up the latest report, shows Not checked yet and keeps the panel closed", async () => {
    get.mockRejectedValue(notFound());
    await render();
    await wait();
    expect(button().textContent).toContain("Health");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(dialog()).toBeNull();
    expect(post).not.toHaveBeenCalled();
    await openPanel();
    expect(dialog()?.textContent).toContain("Not checked yet.");
    post.mockResolvedValue(page());
    await act(async () => byText(dialog()!, "Check now")!.click());
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(button().textContent).toContain("Health · no problems");
  });

  it("sends nothing until the editor is ready", async () => {
    get.mockRejectedValue(notFound());
    await render({ ready: false });
    await wait();
    expect(get).not.toHaveBeenCalled();
    await render({ ready: true });
    await wait();
    expect(latestCalls()).toBe(1);
    await render({ ready: false });
    await render({ ready: true });
    await wait();
    expect(latestCalls()).toBe(1);
  });
});

describe("Health button after a completed import", () => {
  it("starts one check on the open that follows the import", async () => {
    post.mockResolvedValue(problems(2, 1));
    markHealthImportCompleted("p1");
    await render();
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(latestCalls()).toBe(0);
    expect(button().textContent).toContain("Health · 3");
    await render({ ready: false });
    await render({ ready: true });
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("starts a check when the import finishes while the project is open", async () => {
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render();
    await wait();
    await act(async () => {
      window.dispatchEvent(new CustomEvent("importStatusUpdate", { detail: { type: "IMPORT_COMPLETED", projectId: "p1" } }));
    });
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new CustomEvent("importStatusUpdate", { detail: { type: "IMPORT_COMPLETED", projectId: "other" } }));
    });
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("Health panel", () => {
  it("labels the saved version and explains private drafts", async () => {
    get.mockResolvedValue(problems(1, 0));
    await render({ draftMode: true });
    await wait();
    await openPanel();
    expect(dialog()?.textContent).toContain("Saved version");
    expect(dialog()?.textContent).toContain("You are editing a private draft.");
  });

  it("closes on Escape and returns focus to the Health button", async () => {
    get.mockResolvedValue(problems(1, 0));
    await render();
    await wait();
    await openPanel();
    expect(button().getAttribute("aria-expanded")).toBe("true");
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("opens below the editor header bar so its buttons stay usable", async () => {
    get.mockResolvedValue(problems(1, 0));
    host.className = "border-b";
    host.getBoundingClientRect = () => ({ bottom: 48 } as DOMRect);
    await render();
    await wait();
    await openPanel();
    expect(dialog()!.style.top).toBe("48px");
    expect(dialog()!.style.height).toBe("calc(100% - 48px)");
  });

  it("filters by severity with pressed state", async () => {
    get.mockResolvedValueOnce(problems(2, 1));
    await render();
    await wait();
    await openPanel();
    const group = dialog()!.querySelector("[role='group']")!;
    expect(buttonsIn(group).map((b) => b.textContent)).toEqual(["All 3", "2 Warnings", "1 Info"]);
    get.mockResolvedValueOnce(page({ issues: [issue("i0", { severity: "INFO", code: "ISOLATED_CLASS" })] }));
    await act(async () => byText(group, "1 Info")!.click());
    await wait();
    expect(byText(group, "1 Info")!.getAttribute("aria-pressed")).toBe("true");
    expect(get.mock.calls.at(-1)).toEqual(["/api/ontology/p1/health-report/r1", { limit: "50", severity: "INFO" }]);
  });

  it("marks the report out of date after an own saved edit, but not after a draft edit", async () => {
    get.mockResolvedValue(problems(1, 0));
    await render();
    await wait();
    await act(async () => { emitCommittedChange({ projectId: "p1", direction: "APPLY", draft: true }); });
    expect(button().textContent).toContain("Health · 1");
    await act(async () => { emitCommittedChange({ projectId: "p1", direction: "APPLY", draft: false }); });
    expect(button().textContent).toContain("Health · out of date");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("Opening a finding", () => {
  const withFindings = async () => {
    get.mockImplementation(async (url: string) => {
      if (url.endsWith("/latest")) {
        return problems(0, 0, {
          totalIssues: 3,
          totalsBySeverity: { WARNING: { count: 3, exact: true }, INFO: { count: 0, exact: true } },
          issues: [
            issue("cls", { navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/Sensor", entityType: "CLASS", entityLabel: "Sensor" } }),
            issue("imp", { code: "BROKEN_IMPORT", navigationTarget: { type: "ONTOLOGY_IMPORTS", importIri: "http://ex.org/ro.owl" } }),
            issue("gone", { navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/Gone", entityType: "CLASS", entityLabel: "Gone" } }),
          ],
        });
      }
      if (url.startsWith("/api/ontology/search/")) {
        return { groups: { CLASS: [{ id: "http://ex.org/Sensor", label: "Sensor", matches: [] }] }, classAncestors: [{ id: "http://ex.org/Device", depth: 1 }] };
      }
      throw notFound();
    });
    await render();
    await wait();
    await openPanel();
  };

  it("selects a class through the search path with its ancestors", async () => {
    await withFindings();
    await act(async () => byText(dialog()!, "Open class")!.click());
    await wait();
    expect(onOpenEntity).toHaveBeenCalledWith(
      { id: "http://ex.org/Sensor", label: "Sensor", matches: [], type: "CLASS" },
      [{ id: "http://ex.org/Device", depth: 1 }],
    );
  });

  it("opens Active Ontology › Imports for a broken import", async () => {
    await withFindings();
    await act(async () => byText(dialog()!, "Open Active Ontology › Imports")!.click());
    await wait();
    expect(onOpenImports).toHaveBeenCalledTimes(1);
  });

  it("says the item is unavailable instead of selecting a stub", async () => {
    await withFindings();
    const rows = Array.from(dialog()!.querySelectorAll("li"));
    const goneRow = rows.find((row) => row.textContent?.includes("Gone"))!;
    await act(async () => byText(goneRow, "Open class")!.click());
    await wait();
    expect(goneRow.textContent).toContain("Item unavailable in this view");
    expect(onOpenEntity).not.toHaveBeenCalled();
  });
});
