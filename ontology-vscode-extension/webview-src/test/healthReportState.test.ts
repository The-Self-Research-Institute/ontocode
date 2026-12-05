import { describe, expect, it } from "vitest";
import { classifyHealthError } from "../services/healthReportService";
import { checkStatusText, issueName, issueTitle, openLabel, unfinishedSummary } from "../utils/healthReportLabels";
import {
  buttonLabel,
  buttonTone,
  errorToView,
  formatCheckedAgo,
  mergeIssues,
  pageToView,
  type HealthView,
} from "../utils/healthReportState";
import { healthMessage } from "../components/healthReport/HealthStatusMessage";
import { apiError, issue, page, problems, running } from "./healthReportFixtures";

const NOW = Date.parse("2026-12-05T10:05:00Z");

describe("health report button and message per state", () => {
  const cases: Array<[string, HealthView, string]> = [
    ["lookup pending", { kind: "idle" }, "Health"],
    ["not checked yet", { kind: "notChecked" }, "Health"],
    ["waiting for import", errorToView("IMPORT_NOT_READY", NOW + 3000), "Health · waiting for import"],
    ["waiting for saved copy", errorToView("SAVED_GRAPH_NOT_READY", null), "Health · waiting for saved copy"],
    ["starting", { kind: "starting" }, "Health · checking…"],
    ["running", pageToView(running(), null), "Health · checking…"],
    ["busy", errorToView("BUSY", NOW + 5000), "Health · server busy"],
    ["failed report", pageToView(page({ status: "FAILED" }), null), "Health · couldn't check"],
    ["network error", errorToView("FAILED", null), "Health · couldn't check"],
    ["clean", pageToView(page(), null), "Health · no problems"],
    ["problems", pageToView(problems(9, 3), null), "Health · 12"],
    ["expired", errorToView("NOT_FOUND", null), "Health · check again"],
    ["no access", errorToView("NO_ACCESS", null), "Health"],
  ];

  it.each(cases)("%s", (_name, view, label) => {
    expect(buttonLabel(view)).toBe(label);
  });

  it("a partial report names the time limit, the unfinished and unpicked checks, and is never clean", () => {
    const incomplete = page({
      status: "INCOMPLETE",
      totalIssues: null,
      totalsBySeverity: { WARNING: { count: 0, exact: false }, INFO: { count: 0, exact: false } },
      checks: [
        { code: "SUBCLASS_CYCLE", status: "NOT_RUN", reason: "TIME_LIMIT" },
        { code: "MISSING_LABEL", status: "COMPLETE", reason: null },
        { code: "ISOLATED_CLASS", status: "NOT_RUN", reason: null },
        { code: "UNUSED_PROPERTY", status: "FAILED", reason: "TOO_MANY" },
      ],
    });
    const view = pageToView(incomplete, null);
    expect(buttonLabel(view)).toBe("Health · 0 (partial)");
    expect(buttonTone(view)).not.toBe("ok");
    const message = healthMessage(view, NOW);
    expect(message?.title).toBe("Time limit reached: 1 of 4 checks finished.");
    expect(message?.detail).toContain("Each finished check lists everything it found.");
    expect(message?.detail).toContain("Subclass loops (time limit reached)");
    expect(message?.detail).toContain("Unused properties (too many issues to list)");
    expect(message?.detail).not.toContain("Isolated classes");
    expect(message?.detail).toContain("1 not picked.");
    expect(message?.detail).toContain("Use Retry on a check");
  });

  it("a run without the time limit is called partial", () => {
    const view = pageToView(page({
      status: "INCOMPLETE",
      checks: [
        { code: "MISSING_LABEL", status: "COMPLETE", reason: null },
        { code: "ISOLATED_CLASS", status: "NOT_RUN", reason: "STOPPED" },
      ],
    }), null);
    expect(healthMessage(view, NOW)?.title).toBe("Partial: 1 of 2 checks finished.");
    expect(healthMessage(view, NOW)?.detail).toContain("Isolated classes (stopped)");
  });

  it("uses severity totals for incomplete counts, not the page length", () => {
    const view = pageToView(page({
      status: "INCOMPLETE",
      issues: [issue("a")],
      totalIssues: null,
      totalsBySeverity: { WARNING: { count: 6, exact: false }, INFO: { count: 3, exact: false } },
    }), null);
    expect(buttonLabel(view)).toBe("Health · 9 (partial)");
  });

  it("an out-of-date report says so and stops showing counts on the button", () => {
    const view = { ...(pageToView(problems(2, 0), null) as Extract<HealthView, { kind: "report" }>), stale: true };
    expect(buttonLabel(view)).toBe("Health · out of date");
    expect(healthMessage(view, NOW)?.title).toBe("The saved ontology changed after this check.");
  });

  it("a running report shows no rows or counts", () => {
    const view = pageToView(running({ issues: [issue("x")], nextCursor: "c" }), null);
    expect(view.kind === "report" && view.issues).toEqual([]);
    expect(view.kind === "report" && view.nextCursor).toBeNull();
  });

  it("states clean wording with the number of checks", () => {
    expect(healthMessage(pageToView(page(), null), NOW)).toMatchObject({
      title: "No problems found.",
      detail: "All 5 checks finished on the saved version.",
    });
  });

  it("shows the next attempt countdown only while a retry is scheduled", () => {
    expect(healthMessage(errorToView("BUSY", NOW + 4200), NOW)?.detail).toBe("Next attempt in 5 seconds.");
    expect(healthMessage(errorToView("BUSY", null), NOW)?.detail).toBe("Use Check again in a moment.");
    expect(healthMessage(errorToView("IMPORT_NOT_READY", NOW + 1000), NOW)?.title).toBe("Waiting for the import to finish.");
  });

  it("says already up to date with the check time", () => {
    const view = pageToView(problems(1, 0), null, true);
    expect(healthMessage(view, NOW)?.title).toBe("Already up to date · checked 5 min ago");
  });
});

describe("health report helpers", () => {
  it("formats the check time only when the server sent one", () => {
    expect(formatCheckedAgo(null, NOW)).toBeNull();
    expect(formatCheckedAgo("2026-12-05T10:04:40Z", NOW)).toBe("checked just now");
    expect(formatCheckedAgo("2026-12-05T08:00:00Z", NOW)).toBe("checked 2 h ago");
  });

  it("merges pages without duplicates", () => {
    expect(mergeIssues([issue("a"), issue("b")], [issue("b"), issue("c")]).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("names the target and the open action", () => {
    const broken = issue("b", {
      code: "BROKEN_IMPORT",
      navigationTarget: { type: "ONTOLOGY_IMPORTS", importIri: "http://purl.obolibrary.org/obo/ro.owl" },
    });
    expect(issueTitle(broken)).toEqual({ name: "ro.owl", kind: "Import" });
    expect(openLabel(broken)).toBe("Open Active Ontology › Imports");
    const unchecked = issue("u", {
      code: "IMPORT_NOT_CHECKED",
      severity: "INFO",
      navigationTarget: { type: "ONTOLOGY_IMPORTS", importIri: "http://purl.obolibrary.org/obo/doid/obo/ext.owl" },
    });
    expect(issueName(unchecked.code)).toBe("Import not checked");
    expect(issueTitle(unchecked)).toEqual({ name: "ext.owl", kind: "Import" });
    expect(openLabel(unchecked)).toBe("Open Active Ontology › Imports");
    const property = issue("p", {
      navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/hasCode", entityType: "DATA_PROPERTY", entityLabel: "has serial code" },
    });
    expect(issueTitle(property)).toEqual({ name: "has serial code", kind: "Data property" });
    expect(openLabel(property)).toBe("Open data property");
  });

  it("describes check outcomes in plain words", () => {
    expect(checkStatusText({ code: "IMPORT_RESOLUTION", status: "UNAVAILABLE", reason: "IMPORT_RESOLUTION_UNVERIFIED" })).toBe("Could not be verified");
    expect(unfinishedSummary([{ code: "MISSING_LABEL", status: "COMPLETE", reason: null }])).toBe("");
  });

  it("classifies server answers by their body code", () => {
    expect(classifyHealthError(apiError(409, { code: "IMPORT_NOT_READY", retryAfterSeconds: 3 }))).toEqual({ kind: "IMPORT_NOT_READY", retryAfterSeconds: 3 });
    expect(classifyHealthError(apiError(409, { code: "SAVED_GRAPH_NOT_READY" }))).toEqual({ kind: "SAVED_GRAPH_NOT_READY", retryAfterSeconds: null });
    expect(classifyHealthError(apiError(409, { code: "STALE_REPORT" })).kind).toBe("STALE");
    expect(classifyHealthError(apiError(429, {})).kind).toBe("BUSY");
    expect(classifyHealthError(apiError(403, { code: "REPORT_NOT_FOUND" })).kind).toBe("NO_ACCESS");
    expect(classifyHealthError(apiError(401)).kind).toBe("NO_ACCESS");
    expect(classifyHealthError(apiError(500)).kind).toBe("FAILED");
    expect(classifyHealthError(new Error("Network error")).kind).toBe("FAILED");
  });
});
