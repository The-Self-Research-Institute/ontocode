import { describe, expect, it } from "vitest";
import { summaryText } from "../components/healthReport/LibraryHealthBadge";
import { suggestLabel, isValidLanguageTag } from "../utils/healthLabelSuggestion";
import { compareReports, comparisonSummary, groupLabel } from "../utils/healthReportCompare";
import { checkStatusText, isSettledCheck, severityWord, shaclCheckWord, shaclDetail } from "../utils/healthReportLabels";
import { buttonLabel, buttonTone, pageToView } from "../utils/healthReportState";
import { canFixIssue } from "../components/healthReport/HealthFindingRow";
import { healthMessage } from "../components/healthReport/HealthStatusMessage";
import { issue, page } from "./healthReportFixtures";

const ids = (...list: string[]) => ({ ids: list.map((id) => ({ id, severity: "WARNING" as const })), complete: true });

describe("label suggestions for the Fix", () => {
  it.each([
    ["http://ex.org/onto#BloodPressure", "Blood Pressure"],
    ["http://ex.org/heart_rate", "heart rate"],
    ["http://ex.org/HTTPServer2", "HTTP Server2"],
    ["urn:x:has%20code", "has code"],
  ])("%s -> %s", (iri, label) => {
    expect(suggestLabel(iri)).toBe(label);
  });

  it("accepts empty or well-formed language tags only", () => {
    expect(isValidLanguageTag("")).toBe(true);
    expect(isValidLanguageTag("en-GB")).toBe(true);
    expect(isValidLanguageTag("english!")).toBe(false);
  });

  it("offers Fix only for server-flagged missing labels on entities", () => {
    expect(canFixIssue(issue("a", { fixAvailable: true }))).toBe(true);
    expect(canFixIssue(issue("b"))).toBe(false);
    expect(canFixIssue(issue("c", { fixAvailable: true, code: "ISOLATED_CLASS" }))).toBe(false);
    expect(canFixIssue(issue("d", { fixAvailable: true, navigationTarget: { type: "ONTOLOGY_IMPORTS", importIri: "x" } }))).toBe(false);
  });
});

describe("draft comparison", () => {
  it("groups new, already there and fixed when both checks finished", () => {
    const result = compareReports(page({ reportId: "s" }), ids("a", "b"), page({ reportId: "d", scope: "DRAFT" }), ids("b", "c"));
    expect([...result.newIds]).toEqual(["c"]);
    expect([...result.alreadyIds]).toEqual(["b"]);
    expect([...(result.fixedIds ?? [])]).toEqual(["a"]);
    expect(comparisonSummary(result)).toBe("1 new in my draft · 1 already there · 1 fixed in my draft");
    expect(groupLabel(result, issue("c"))).toBe("New in my draft");
    expect(groupLabel(result, issue("b"))).toBe("Already there");
  });

  it("claims only already there when either check is incomplete or an id list is not complete", () => {
    const incomplete = compareReports(page(), ids("a", "b"), page({ status: "INCOMPLETE" }), ids("b", "c"));
    expect(incomplete.fixedIds).toBeNull();
    expect([...incomplete.newIds]).toEqual([]);
    expect([...incomplete.alreadyIds]).toEqual(["b"]);
    expect(comparisonSummary(incomplete)).toBe("1 already there · new and fixed not known until both checks finish");
    const cut = compareReports(page(), { ...ids("a"), complete: false }, page(), ids("c"));
    expect(cut.fixedIds).toBeNull();
    expect(cut.newIds.size).toBe(0);
    const missing = compareReports(page(), { ids: [] } as never, page(), ids("c"));
    expect(missing.fixedIds).toBeNull();
  });
});

describe("shape rules and errors", () => {
  const shapeIssue = issue("s", {
    code: "SHACL_RESULT",
    severity: "ERROR",
    shacl: { shapeIri: "http://ex.org/shapes#PersonShape", shapeLabel: null, path: "http://ex.org/name", value: "42", constraint: "DatatypeConstraintComponent" },
  });

  it("describes the shape, property and value", () => {
    expect(shaclDetail(shapeIssue)).toBe("Shape: PersonShape · property: name · value: 42");
    expect(shaclDetail(issue("plain"))).toBeNull();
  });

  it("says in plain words which check failed", () => {
    expect(shaclCheckWord(shapeIssue)).toBe("Wrong type");
    const missing = issue("m", { shacl: { shapeIri: "http://ex.org/s#A", shapeLabel: null, path: null, value: null, constraint: "MinCountConstraintComponent" } });
    expect(shaclCheckWord(missing)).toBe("Missing value");
    const unknown = issue("u", { shacl: { shapeIri: "http://ex.org/s#A", shapeLabel: null, path: null, value: null, constraint: "Constraint" } });
    expect(shaclCheckWord(unknown)).toBeNull();
    expect(shaclCheckWord(issue("plain"))).toBeNull();
  });

  it("counts errors and uses the error tone", () => {
    const view = pageToView(page({
      totalIssues: 3,
      totalsBySeverity: { ERROR: { count: 1, exact: true }, WARNING: { count: 2, exact: true }, INFO: { count: 0, exact: true } },
    }), null);
    expect(buttonLabel(view)).toBe("Health · 3");
    expect(buttonTone(view)).toBe("error");
    expect(severityWord("ERROR", 2)).toBe("Errors");
  });

  it("strips angle brackets from a shape path", () => {
    const wrapped = issue("w", { shacl: { shapeIri: "http://ex.org/shapes#NameShape", shapeLabel: null, path: "<http://ex.org/name>", value: null, constraint: "MinCountConstraintComponent" } });
    expect(shaclDetail(wrapped)).toBe("Shape: NameShape · property: name");
  });

  it("treats a project without shape rules as clean, not unfinished", () => {
    const checks = [
      { code: "MISSING_LABEL", status: "COMPLETE", reason: null },
      { code: "SHACL_SHAPES", status: "SKIPPED", reason: "NO_SHAPES" },
    ];
    const view = pageToView(page({ totalIssues: 0, issues: [], totalsBySeverity: { WARNING: { count: 0, exact: true } }, checks }), null);
    expect(buttonLabel(view)).toBe("Health · no problems");
    expect(checkStatusText({ code: "SHACL_SHAPES", status: "SKIPPED", reason: "NO_SHAPES" })).toBe("No shape rules yet");
  });

  it("explains a project without shape rules", () => {
    expect(checkStatusText({ code: "SHACL_SHAPES", status: "COMPLETE", reason: "NO_SHAPES" })).toBe("No shape rules yet");
    expect(checkStatusText({ code: "SHACL_SHAPES", status: "FAILED", reason: "SHAPES_INVALID" })).toBe("Shape rules could not be read");
  });

  it.each([
    ["FAILED", "SHAPES_LIMIT", "Shape rules exceed the size limit"],
    ["FAILED", "SHAPES_UNSUPPORTED", "Shape rules use a feature Health doesn't support"],
    ["FAILED", "SHACL_DATA_LIMIT", "Too big for shape rules"],
    ["FAILED", "SHACL_DATA_FORMAT", "Couldn't read this file for shape rules"],
    ["UNAVAILABLE", "SHACL_DATA_UNAVAILABLE", "Couldn't read the ontology for shape rules"],
  ])("says why shape rules did not run: %s %s", (status, reason, text) => {
    expect(checkStatusText({ code: "SHACL_SHAPES", status, reason })).toBe(text);
    expect(isSettledCheck({ code: "SHACL_SHAPES", status, reason })).toBe(false);
  });

  it("says when the file's graphs could not be read", () => {
    expect(checkStatusText({ code: "MISSING_LABEL", status: "FAILED", reason: "SAVED_GRAPH_SCOPE_UNVERIFIED" }))
      .toBe("Couldn't read this file's graphs");
  });
});

describe("library badge text", () => {
  const base = { projectId: "p", reportId: "r", revision: "1", exact: true, checkedAt: null };
  it.each([
    [{ ...base, status: "COMPLETE" as const, warnings: 0, info: 0 }, "Health · no problems"],
    [{ ...base, status: "COMPLETE" as const, warnings: 9, info: 3 }, "Health · 12"],
    [{ ...base, status: "INCOMPLETE" as const, warnings: 2, info: 1, exact: false }, "Health · 3 (partial)"],
    [{ ...base, status: "RUNNING" as const, warnings: 0, info: 0 }, "Health · checking…"],
    [{ ...base, status: "FAILED" as const, warnings: 0, info: 0 }, "Health · couldn't check"],
  ])("%#", (summary, label) => {
    expect(summaryText(summary).label).toBe(label);
  });

  it("names severities in words in the tooltip", () => {
    const incomplete = summaryText({ ...base, status: "INCOMPLETE", errors: 0, warnings: 0, info: 0 });
    expect(incomplete.label).toBe("Health · incomplete");
    expect(incomplete.tone).toBe("var(--warning)");
    expect(summaryText({ ...base, status: "COMPLETE", errors: 1, warnings: 2, info: 0 }).title).toBe("Saved version: 1 error, 2 warnings");
  });
});

describe("draft wording", () => {
  it("names the draft instead of the saved version", () => {
    const view = pageToView(page({ scope: "DRAFT", totalIssues: 2, totalsBySeverity: { WARNING: { count: 2, exact: true } } }), null);
    expect(healthMessage(view, Date.now(), "DRAFT")?.title).toBe("2 problems found on your draft.");
    expect(healthMessage({ kind: "starting" }, Date.now(), "DRAFT")?.title).toBe("Checking your draft…");
    expect(healthMessage({ kind: "starting" }, Date.now())?.title).toBe("Checking the saved version…");
  });
});
