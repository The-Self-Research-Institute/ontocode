import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import HealthReport from "../components/healthReport/HealthReport";
import { subscribeCommittedChange, type CommittedChange } from "../utils/committedChange";
import LibraryHealthBadge from "../components/healthReport/LibraryHealthBadge";
import { useLibraryHealthSummaries } from "../hooks/useLibraryHealthSummaries";
import { issue, page, problems } from "./healthReportFixtures";

let root: Root;
let host: HTMLDivElement;

const wait = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const dialog = () => document.querySelector<HTMLElement>("#health-report-panel");
const byText = (el: ParentNode, text: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
const healthButton = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!;
const setInput = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

function render(props: Partial<React.ComponentProps<typeof HealthReport>> = {}) {
  return act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1"
      onOpenEntity={() => undefined} onOpenImports={() => undefined} {...props} />,
  ));
}

const missingLabel = () => problems(0, 0, {
  totalIssues: 1,
  totalsBySeverity: { WARNING: { count: 1, exact: true }, INFO: { count: 0, exact: true } },
  issues: [issue("bp", {
    fixAvailable: true,
    navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/BloodPressure", entityType: "CLASS", entityLabel: null },
  })],
});

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Fix: add a missing label", () => {
  const submitLabel = async (value?: string) => {
    await act(async () => healthButton().click());
    await act(async () => byText(dialog()!, "Add label")!.click());
    if (value !== undefined) {
      await act(async () => setInput(dialog()!.querySelector<HTMLInputElement>("form input")!, value));
    }
    await act(async () => dialog()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await wait();
  };
  const startCalls = () => post.mock.calls.filter((call) => call[0] === "/api/ontology/p1/health-report");

  it("sends the label to the report's Fix route and announces the committed change", async () => {
    get.mockResolvedValue(missingLabel());
    post.mockResolvedValue({ applied: true, scope: "SAVED", revision: "8", undoable: true, changeSetId: "cs1" });
    const changes: CommittedChange[] = [];
    const unsubscribe = subscribeCommittedChange((change) => changes.push(change));
    await render();
    await wait();
    await submitLabel("blood pressure");
    unsubscribe();
    expect(post).toHaveBeenCalledWith("/api/ontology/p1/health-report/r1/issues/bp/fix", { value: "blood pressure" });
    expect(changes).toEqual([expect.objectContaining({ projectId: "p1", changeSetId: "cs1", draft: false, entityIRIs: ["http://ex.org/BloodPressure"] })]);
    expect(dialog()!.textContent).toContain("Label added");
    expect(healthButton().textContent).toContain("Health · out of date");
    expect(startCalls()).toHaveLength(0);
  });

  it("sends the language tag only when one is given", async () => {
    get.mockResolvedValue(missingLabel());
    post.mockResolvedValue({ applied: true, scope: "SAVED", revision: "8", undoable: true });
    await render();
    await wait();
    await act(async () => healthButton().click());
    await act(async () => byText(dialog()!, "Add label")!.click());
    const inputs = dialog()!.querySelectorAll<HTMLInputElement>("form input");
    await act(async () => setInput(inputs[1], "en"));
    await act(async () => dialog()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await wait();
    expect(post.mock.calls[0][1]).toEqual({ value: "Blood Pressure", language: "en" });
  });

  it("marks the report out of date on STALE_REPORT without starting a check", async () => {
    get.mockResolvedValue(missingLabel());
    post.mockRejectedValue(Object.assign(new Error("Conflict"), { status: 409, data: { code: "STALE_REPORT", status: "STALE" } }));
    await render();
    await wait();
    await submitLabel();
    expect(dialog()!.querySelector("[role='alert']")?.textContent).toContain("This report is out of date");
    expect(dialog()!.textContent).not.toContain("Label added");
    expect(healthButton().textContent).toContain("Health · out of date");
    expect(startCalls()).toHaveLength(0);
  });

  it("shows the server's refusal in the row", async () => {
    get.mockResolvedValue(missingLabel());
    post.mockRejectedValue(Object.assign(new Error("You can view this project only."), { status: 403, data: {} }));
    await render();
    await wait();
    await submitLabel();
    expect(dialog()!.querySelector("[role='alert']")?.textContent).toBe("You can view this project only.");
    expect(dialog()!.textContent).not.toContain("Label added");
  });

  it("explains a label already added in the unsaved working copy and hides Fix", async () => {
    const report = missingLabel();
    report.issues = [{ ...report.issues[0], fixAvailable: false, fixUnavailableReason: "LABEL_IN_UNSAVED_COPY" }];
    get.mockResolvedValue(report);
    await render();
    await wait();
    await act(async () => healthButton().click());
    expect(dialog()!.textContent).toContain("Label added in your working copy. Save to update the report.");
    expect(byText(dialog()!, "Add label")).toBeUndefined();
  });

  it("asks to retry when the server is still loading the ontology", async () => {
    get.mockResolvedValue(missingLabel());
    post.mockRejectedValue(Object.assign(new Error("Conflict"), { status: 409, data: { code: "SAVED_GRAPH_NOT_READY" } }));
    await render();
    await wait();
    await submitLabel();
    expect(dialog()!.querySelector("[role='alert']")?.textContent).toBe("Loading the ontology. Try again in a moment.");
    expect(healthButton().textContent).toContain("Health · 1");
  });

  it.each([
    ["people who cannot edit", { canEdit: false }],
    ["the saved view while editing a private draft", { draftMode: true }],
  ])("hides Fix for %s", async (_name, props) => {
    get.mockResolvedValue(missingLabel());
    await render(props);
    await wait();
    await act(async () => healthButton().click());
    expect(byText(dialog()!, "Add label")).toBeUndefined();
  });
});

describe("Compare my draft with the saved version", () => {
  it("checks the draft on request and groups findings", async () => {
    get.mockImplementation(async (url: string, params?: Record<string, string>) => {
      if (url === "/api/ontology/p1/health-report/latest") {
        return problems(0, 0, { reportId: "s1", totalIssues: 2, issues: [issue("a"), issue("b")],
          totalsBySeverity: { WARNING: { count: 2, exact: true }, INFO: { count: 0, exact: true } } });
      }
      if (url === "/api/ontology/p1/health-report/latest?scope=DRAFT") {
        return page({ reportId: "d1", scope: "DRAFT", revision: "draft-3", totalIssues: 2, issues: [issue("b"), issue("c")],
          totalsBySeverity: { WARNING: { count: 2, exact: true }, INFO: { count: 0, exact: true } } });
      }
      if (url.endsWith("/s1/ids")) {
        return { ids: [{ id: "a", severity: "WARNING" }, { id: "b", severity: "WARNING" }], complete: true };
      }
      if (url.endsWith("/d1/ids") && params?.scope === "DRAFT") {
        return { ids: [{ id: "b", severity: "WARNING" }, { id: "c", severity: "WARNING" }], complete: true };
      }
      throw new Error(`unexpected ${url}`);
    });
    await render({ draftMode: true });
    await wait();
    await act(async () => healthButton().click());
    expect(get.mock.calls.some((call) => String(call[0]).includes("scope=DRAFT"))).toBe(false);
    await act(async () => byText(dialog()!.querySelector("[aria-label='Which version to check']")!, "My draft")!.click());
    await wait();
    await wait();
    const text = dialog()!.textContent ?? "";
    expect(text).toContain("This report checks your private draft.");
    expect(text).toContain("1 new in my draft · 1 already there · 1 fixed in my draft");
    expect(text).toContain("New in my draft");
    expect(text).toContain("Fixed in my draft (1)");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("Fix in my private draft", () => {
  const draftLabel = issue("dl", {
    fixAvailable: true,
    navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/HeartRate", entityType: "CLASS", entityLabel: null },
  });

  beforeEach(() => {
    get.mockImplementation(async (url: string) => {
      if (url === "/api/ontology/p1/health-report/latest") {
        return missingLabel();
      }
      if (url === "/api/ontology/p1/health-report/latest?scope=DRAFT") {
        return page({ reportId: "d1", scope: "DRAFT", revision: "draft-3", totalIssues: 1, issues: [draftLabel],
          totalsBySeverity: { WARNING: { count: 1, exact: true }, INFO: { count: 0, exact: true } } });
      }
      if (url.endsWith("/ids")) {
        return { ids: [], complete: false };
      }
      throw new Error(`unexpected ${url}`);
    });
  });

  it("writes to the draft report with draft=true and keeps the saved view read-only", async () => {
    post.mockResolvedValue({ applied: true, scope: "DRAFT", revision: "draft-4", undoable: true, changeSetId: "dcs1" });
    const changes: CommittedChange[] = [];
    const unsubscribe = subscribeCommittedChange((change) => changes.push(change));
    await render({ draftMode: true });
    await wait();
    await act(async () => healthButton().click());
    expect(byText(dialog()!, "Add label")).toBeUndefined();
    await act(async () => byText(dialog()!.querySelector("[aria-label='Which version to check']")!, "My draft")!.click());
    await wait();
    await act(async () => byText(dialog()!, "Add label")!.click());
    await act(async () => dialog()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await wait();
    unsubscribe();
    expect(post).toHaveBeenCalledWith("/api/ontology/p1/health-report/d1/issues/dl/fix?draft=true", { value: "Heart Rate" });
    expect(changes).toEqual([expect.objectContaining({ changeSetId: "dcs1", draft: true })]);
    expect(dialog()!.textContent).toContain("Added in your draft");
    expect(healthButton().textContent).toContain("Health · 1");
  });

  it("asks to retry when the draft is not ready", async () => {
    post.mockRejectedValue(Object.assign(new Error("Conflict"), { status: 409, data: { code: "DRAFT_NOT_READY" } }));
    await render({ draftMode: true });
    await wait();
    await act(async () => healthButton().click());
    await act(async () => byText(dialog()!.querySelector("[aria-label='Which version to check']")!, "My draft")!.click());
    await wait();
    await act(async () => byText(dialog()!, "Add label")!.click());
    await act(async () => dialog()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await wait();
    expect(dialog()!.querySelector("[role='alert']")?.textContent).toBe("Your draft is not ready yet. Try again in a moment.");
  });
});

describe("Library card badge", () => {
  function Cards({ ids }: { ids: string[] }) {
    const summaries = useLibraryHealthSummaries(ids);
    return <div>{ids.map((id) => <LibraryHealthBadge key={id} summary={summaries[id]} onOpen={() => undefined} />)}</div>;
  }

  it("loads summaries in one call and shows a pill only for projects with a report", async () => {
    get.mockResolvedValue({ summaries: [{ projectId: "lib--f1", reportId: "r", status: "COMPLETE", revision: "1", warnings: 2, info: 0, exact: true, checkedAt: null }] });
    await act(async () => root.render(<Cards ids={["lib--f1", "lib--f2"]} />));
    await wait();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/api/ontology/health-report/summaries", { projectIds: "lib--f1,lib--f2" });
    const pills = host.querySelectorAll("button");
    expect(pills).toHaveLength(1);
    expect(pills[0].textContent).toContain("Health · 2");
    await act(async () => root.render(<Cards ids={["lib--f2", "lib--f1"]} />));
    await wait();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
