import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import HealthReport from "../components/healthReport/HealthReport";
import PrHealthStrip, { PrHealthWarning, newProblemsText, prHealthVersion, stripState } from "../components/healthReport/PrHealthStrip";
import { healthMessage } from "../components/healthReport/HealthStatusMessage";
import { classifyHealthError, healthReportIds, readHealthReport } from "../services/healthReportService";
import type { HealthIssue, HealthReportPage } from "../services/healthReportTypes";
import { apiError, issue, notFound, page, running } from "./healthReportFixtures";

const BASE = "/api/ontology/p1/health-report";
const PR_PARAMS = { scope: "PR", prId: "pr1" };
const LATEST_PR = `${BASE}/latest?scope=PR&prId=pr1`;

let root: Root;
let host: HTMLDivElement;

const wait = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const byText = (el: ParentNode, text: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
const dialog = () => document.querySelector<HTMLElement>("#health-report-panel");

type Ids = { ids: Array<{ id: string; severity: string }>; complete: boolean };
const ids = (list: Array<[string, string?]>, complete = true): Ids => ({ ids: list.map(([id, severity]) => ({ id, severity: severity ?? "WARNING" })), complete });

const prReport = (list: HealthIssue[], overrides: Partial<HealthReportPage> = {}) => page({
  reportId: "pr-r",
  scope: "PR",
  issues: list,
  totalIssues: list.length,
  totalsBySeverity: { WARNING: { count: list.length, exact: true } },
  comparisonBaselineReportId: "base-r",
  ...overrides,
});

function serve(latest: () => unknown, idsById: Record<string, Ids> = {}) {
  get.mockImplementation((url: string) => {
    if (url === LATEST_PR) {
      return latest();
    }
    if (url === `${BASE}/latest`) {
      return Promise.reject(notFound());
    }
    const match = /\/health-report\/([^/]+)\/ids$/.exec(url);
    if (match && idsById[match[1]]) {
      return Promise.resolve(idsById[match[1]]);
    }
    return Promise.reject(notFound());
  });
}

const renderStrip = (extra?: React.ReactNode, version = "v1") => act(async () => root.render(
  <>
    <PrHealthStrip projectId="p1" prId="pr1" version={version} />
    <PrHealthWarning prId="pr1" />
    {extra}
  </>,
));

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

describe("PR health strip", () => {
  it("looks up the last PR check on open and never starts one by itself", async () => {
    serve(() => Promise.reject(notFound()));
    await renderStrip();
    await wait();
    expect(get).toHaveBeenCalledWith(LATEST_PR);
    expect(post).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Health · Not checked yet");
    expect(byText(host, "Check this PR")).toBeDefined();
  });

  it("starts one check on click and compares with the starting version", async () => {
    serve(() => Promise.reject(notFound()), { "base-r": ids([["a"], ["b"]]), "pr-r": ids([["b"], ["c"]]) });
    post.mockResolvedValue(prReport([issue("b"), issue("c")]));
    await renderStrip();
    await wait();
    await act(async () => byText(host, "Check this PR")!.click());
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(`${BASE}?scope=PR&prId=pr1`, { retryFailed: true });
    expect(get).toHaveBeenCalledWith(`${BASE}/base-r/ids`, PR_PARAMS);
    expect(get).toHaveBeenCalledWith(`${BASE}/pr-r/ids`, PR_PARAMS);
    expect(host.textContent).toContain("Health · 1 new in this PR · 1 already there · 1 fixed by this PR");
    expect(host.textContent).toContain("This pull request adds 1 new problem. You can still approve.");
  });

  it("shows only already there when an id list is cut short", async () => {
    serve(() => Promise.resolve(prReport([issue("b"), issue("c")])), { "base-r": ids([["a"], ["b"]], false), "pr-r": ids([["b"], ["c"]]) });
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("1 already there · new and fixed not known until both checks finish");
  });

  it("says when the comparison is not available", async () => {
    serve(() => Promise.resolve(prReport([issue("b"), issue("c")], { comparisonBaselineReportId: null })));
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("Health · 2 problems · comparison not available");
  });

  it("reports a clean pull request", async () => {
    serve(() => Promise.resolve(prReport([], { totalsBySeverity: { WARNING: { count: 0, exact: true } } })), { "base-r": ids([]), "pr-r": ids([]) });
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("No problems found in this pull request");
  });

  it("warns near Approve for every new problem and names the errors among them", async () => {
    serve(() => Promise.resolve(prReport([issue("c", { severity: "ERROR" }), issue("d"), issue("e")])),
      { "base-r": ids([["e"]]), "pr-r": ids([["c", "ERROR"], ["d"], ["e"]]) });
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("This pull request adds 2 new problems (1 error). You can still approve.");
    act(() => root.unmount());
    root = createRoot(host);
    serve(() => Promise.resolve(prReport([issue("d")])), { "base-r": ids([["d"], ["f"]]), "pr-r": ids([["d"]]) });
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("1 fixed by this PR");
    expect(host.textContent).not.toContain("You can still approve");
  });

  it("words the warning for one or several problems and errors", () => {
    expect(newProblemsText({ total: 1, errors: 0 })).toBe("This pull request adds 1 new problem. You can still approve.");
    expect(newProblemsText({ total: 3, errors: 2 })).toBe("This pull request adds 3 new problems (2 errors). You can still approve.");
  });

  it("hides itself without access", async () => {
    serve(() => Promise.reject(apiError(403, { code: "FORBIDDEN" })));
    await renderStrip();
    await wait();
    expect(host.textContent).toBe("");
  });

  it("explains a missing snapshot without offering a check", async () => {
    serve(() => Promise.reject(apiError(409, { code: "PR_SNAPSHOT_UNAVAILABLE", status: "UNAVAILABLE" })));
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("This pull request's snapshot is no longer available");
    expect(host.querySelector("button")).toBeNull();
  });

  it("marks the check out of date when the PR changed", async () => {
    serve(() => Promise.resolve(prReport([issue("b")])));
    get.mockImplementation((url: string) => (url === LATEST_PR
      ? Promise.resolve(prReport([issue("b")]))
      : Promise.reject(apiError(409, { code: "STALE_REPORT", status: "STALE" }))));
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("This check is out of date. The pull request has changed.");
    expect(byText(host, "Check again")).toBeDefined();
  });

  it("forgets the old check and warning when the PR gets a new snapshot", async () => {
    serve(() => Promise.resolve(prReport([issue("c", { severity: "ERROR" })])), { "base-r": ids([]), "pr-r": ids([["c", "ERROR"]]) });
    await renderStrip();
    await wait();
    expect(host.textContent).toContain("You can still approve");
    serve(() => Promise.reject(notFound()));
    await renderStrip(undefined, "v2");
    await wait();
    expect(get.mock.calls.filter((call) => call[0] === LATEST_PR)).toHaveLength(2);
    expect(host.textContent).toContain("Health · Not checked yet");
    expect(host.textContent).not.toContain("You can still approve");
  });

  it("builds the version from the snapshot, count and change ids", () => {
    expect(prHealthVersion({ snapshotKey: "pr-snapshot-1", changeCount: 2, submittedChangeIds: ["a", "b"] })).toBe("pr-snapshot-1|2|a|b");
    expect(prHealthVersion({ changeCount: 0 })).toBe("|0");
  });

  it("names the changed version in the out-of-date message", () => {
    const stale = { kind: "report" as const, report: page(), issues: [], nextCursor: null, code: null, stale: true, upToDate: false, loadingRows: false };
    expect(healthMessage(stale, Date.now(), "DRAFT")?.title).toBe("Your draft changed after this check.");
    expect(healthMessage(stale, Date.now(), "PR")?.title).toBe("This pull request changed after this check.");
    expect(healthMessage(stale, Date.now())?.title).toBe("The saved ontology changed after this check.");
  });

  it("keeps a checking line while the baseline is still running", () => {
    const view = { kind: "report" as const, report: running({ scope: "PR" }), issues: [], nextCursor: null, code: null, stale: false, upToDate: false, loadingRows: false };
    expect(stripState(view, null)?.text).toBe("Checking this pull request…");
    expect(stripState({ kind: "busy", retryAt: 1000 }, null)?.text).toBe("Checking this pull request…");
    expect(stripState({ kind: "busy", retryAt: null }, null)?.button?.label).toBe("Try again");
    expect(stripState({ kind: "error", checks: [] }, null)?.text).toBe("Couldn't check this pull request");
  });
});

describe("View details", () => {
  it("opens the Health panel for this pull request with no Fix", async () => {
    const fixable = issue("c", { fixAvailable: true });
    serve(() => Promise.resolve(prReport([issue("b"), fixable])), { "base-r": ids([["a"], ["b"]]), "pr-r": ids([["b"], ["c"]]) });
    await renderStrip(
      <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={() => undefined} onOpenImports={() => undefined} />,
    );
    await wait();
    await act(async () => byText(host, "View details")!.click());
    await wait();
    const panel = dialog()!;
    expect(panel.textContent).toContain("This pull request");
    expect(panel.textContent).toContain("1 new in this PR · 1 already there · 1 fixed by this PR");
    expect(panel.textContent).toContain("New in this PR");
    expect(byText(panel, "Add label")).toBeUndefined();
    expect(byText(panel, "Open")).toBeUndefined();
    expect(panel.textContent).toContain("Fixed by this PR (1)");
    expect(panel.textContent).toContain("They were found in the version this pull request started from.");
    expect(panel.textContent).not.toContain("my draft");
    expect(panel.textContent).not.toContain("Shape rules");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("PR scope in the service", () => {
  it("sends scope and prId on reads and id lists", async () => {
    get.mockResolvedValue(page({ reportId: "x" }));
    await readHealthReport("p1", "x", { scope: { scope: "PR", prId: "pr1" }, cursor: "c1" });
    expect(get).toHaveBeenCalledWith(`${BASE}/x`, { limit: "50", scope: "PR", prId: "pr1", cursor: "c1" });
    get.mockResolvedValue({ ids: [], complete: true });
    await healthReportIds("p1", "x", { scope: "PR", prId: "pr1" });
    expect(get).toHaveBeenLastCalledWith(`${BASE}/x/ids`, PR_PARAMS);
  });

  it("classifies a missing PR snapshot", () => {
    expect(classifyHealthError(apiError(409, { code: "PR_SNAPSHOT_UNAVAILABLE" })).kind).toBe("SNAPSHOT_UNAVAILABLE");
  });
});
