import { describe, expect, it } from "vitest";
import { comparedVersions, compareReports, comparisonSummary, groupLabel } from "../utils/healthReportCompare";
import { issue, page } from "./healthReportFixtures";

type Entry = [id: string, code: string];

const coded = (entries: Entry[], complete = true) => ({
  ids: entries.map(([id, code]) => ({ id, code, severity: "WARNING" as const })),
  complete,
});

const checks = (status: Record<string, string>) =>
  Object.entries(status).map(([code, state]) => ({ code, status: state, reason: state === "COMPLETE" ? null : "timed out" }));

const BOTH_FINISHED = checks({ MISSING_LABEL: "COMPLETE", SHACL_SHAPES: "COMPLETE" });

describe("a grouped finding whose count changes", () => {
  const STRUCTURE = checks({ STRUCTURAL_INTEGRITY: "COMPLETE" });
  const counted = (occurrences: number | null) => ({
    ids: [{ id: "rest", code: "STRUCTURAL_INTEGRITY", severity: "WARNING" as const, occurrences }],
    complete: true,
  });
  const run = (before: number | null, after: number | null) =>
    compareReports(page({ reportId: "s", checks: STRUCTURE }), counted(before), page({ reportId: "d", scope: "DRAFT", checks: STRUCTURE }), counted(after));

  it("is new in the draft when the draft has more occurrences than the saved version", () => {
    const result = run(24, 100);
    expect([...result.newIds]).toEqual(["rest"]);
    expect([...result.alreadyIds]).toEqual([]);
  });

  it("stays already there when the count is the same or lower", () => {
    expect([...run(24, 24).alreadyIds]).toEqual(["rest"]);
    expect([...run(24, 10).alreadyIds]).toEqual(["rest"]);
  });

  it("stays already there when either side has no count", () => {
    expect([...run(null, 100).alreadyIds]).toEqual(["rest"]);
    expect([...run(24, null).alreadyIds]).toEqual(["rest"]);
  });
});

describe("comparing the saved file with the current edits", () => {
  it("names the groups for current edits and counts new, existing and resolved", () => {
    const saved = page({ reportId: "s", checks: BOTH_FINISHED });
    const edits = page({ reportId: "e", scope: "EDITS", checks: BOTH_FINISHED });
    const result = compareReports(
      saved,
      coded([["label-a", "MISSING_LABEL"], ["rule-1", "SHACL_SHAPES"]]),
      edits,
      coded([["label-a", "MISSING_LABEL"], ["rule-2", "SHACL_SHAPES"]]),
      "EDITS",
    );

    expect([...result.newIds]).toEqual(["rule-2"]);
    expect([...result.alreadyIds]).toEqual(["label-a"]);
    expect([...(result.fixedIds ?? [])]).toEqual(["rule-1"]);
    expect(result.soFar).toBe(false);
    expect(comparisonSummary(result)).toBe("1 new in current edits · 1 already there · 1 resolved in current edits");
    expect(groupLabel(result, issue("rule-2"))).toBe("New in current edits");
    expect(groupLabel(result, issue("label-a"))).toBe("Already there");
  });

  it("never calls a finding resolved when its check did not finish in the current edits", () => {
    const saved = page({ reportId: "s", checks: BOTH_FINISHED });
    const edits = page({
      reportId: "e",
      scope: "EDITS",
      status: "INCOMPLETE",
      checks: checks({ MISSING_LABEL: "COMPLETE", SHACL_SHAPES: "INCOMPLETE" }),
    });
    const result = compareReports(
      saved,
      coded([["label-a", "MISSING_LABEL"], ["rule-1", "SHACL_SHAPES"]]),
      edits,
      coded([["label-b", "MISSING_LABEL"]]),
      "EDITS",
    );

    expect([...(result.fixedIds ?? [])]).toEqual(["label-a"]);
    expect(result.fixedIds?.has("rule-1")).toBe(false);
    expect([...result.newIds]).toEqual(["label-b"]);
    expect(result.notCompared).toEqual(["SHACL_SHAPES"]);
    expect(result.soFar).toBe(true);
    expect(comparisonSummary(result)).toBe(
      "1 new in current edits · 0 already there · 1 resolved in current edits · not compared: SHACL_SHAPES did not finish in both versions",
    );
  });

  it("does the same when the check was incomplete in the saved report instead", () => {
    const saved = page({ reportId: "s", status: "INCOMPLETE", checks: checks({ MISSING_LABEL: "COMPLETE", SHACL_SHAPES: "SKIPPED" }) });
    const edits = page({ reportId: "e", scope: "EDITS", checks: BOTH_FINISHED });
    const result = compareReports(saved, coded([["label-a", "MISSING_LABEL"]]), edits, coded([["rule-9", "SHACL_SHAPES"]]), "EDITS");

    expect([...result.newIds]).toEqual([]);
    expect([...(result.fixedIds ?? [])]).toEqual(["label-a"]);
    expect(result.notCompared).toEqual(["SHACL_SHAPES"]);
  });

  it("claims nothing when no check finished in both versions", () => {
    const saved = page({ reportId: "s", checks: checks({ MISSING_LABEL: "FAILED" }) });
    const edits = page({ reportId: "e", scope: "EDITS", checks: checks({ MISSING_LABEL: "COMPLETE" }) });
    const result = compareReports(saved, coded([["a", "MISSING_LABEL"]]), edits, coded([["b", "MISSING_LABEL"]]), "EDITS");

    expect(result.fixedIds).toBeNull();
    expect(result.newIds.size).toBe(0);
    expect(result.soFar).toBe(true);
  });

  it("claims nothing when a list of findings was cut short", () => {
    const saved = page({ reportId: "s", checks: BOTH_FINISHED });
    const edits = page({ reportId: "e", scope: "EDITS", checks: BOTH_FINISHED });
    const cut = compareReports(saved, coded([["a", "MISSING_LABEL"]], false), edits, coded([["b", "MISSING_LABEL"]]), "EDITS");
    const cutEdits = compareReports(saved, coded([["a", "MISSING_LABEL"]]), edits, coded([["b", "MISSING_LABEL"]], false), "EDITS");

    for (const result of [cut, cutEdits]) {
      expect(result.fixedIds).toBeNull();
      expect(result.newIds.size).toBe(0);
      expect(result.soFar).toBe(true);
    }
  });

  it("falls back to whole-report completeness when the server sends no check code", () => {
    const plain = (...list: string[]) => ({ ids: list.map((id) => ({ id, severity: "WARNING" as const })), complete: true });
    const saved = page({ reportId: "s" });
    const edits = page({ reportId: "e", scope: "EDITS", status: "INCOMPLETE" });
    const result = compareReports(saved, plain("a", "b"), edits, plain("b", "c"), "EDITS");

    expect(result.fixedIds).toBeNull();
    expect(result.newIds.size).toBe(0);
    expect([...result.alreadyIds]).toEqual(["b"]);
    expect(comparisonSummary(result)).toBe("1 already there · new and fixed not known until both checks finish");
  });

  it("uses whole-report completeness when a report lists no checks", () => {
    const saved = page({ reportId: "s", checks: [] });
    const edits = page({ reportId: "e", scope: "EDITS", checks: BOTH_FINISHED });
    const result = compareReports(saved, coded([["a", "MISSING_LABEL"]]), edits, coded([]), "EDITS");

    expect([...(result.fixedIds ?? [])]).toEqual(["a"]);
  });
});

describe("telling apart fixes from rule changes", () => {
  const saved = page({ reportId: "s", checks: BOTH_FINISHED });
  const edits = page({ reportId: "e", scope: "EDITS", checks: BOTH_FINISHED });

  it("adds no note when only ontology findings changed", () => {
    const result = compareReports(saved, coded([["label-a", "MISSING_LABEL"]]), edits, coded([]), "EDITS");

    expect(result.ruleChanges).toBe(0);
    expect(comparisonSummary(result)).toBe("0 new in current edits · 0 already there · 1 resolved in current edits");
  });

  it("still counts the shape-rule findings among the changes but no longer blames the rules, since both versions use the same ones", () => {
    const result = compareReports(
      saved,
      coded([["label-a", "MISSING_LABEL"], ["rule-1", "SHACL_SHAPES"], ["rule-2", "SHACL_SHAPES"]]),
      edits,
      coded([["rule-3", "SHACL_SHAPES"]]),
      "EDITS",
    );

    expect(result.ruleChanges).toBe(3);
    expect(comparisonSummary(result)).not.toContain("come from shape rules");
  });

  it("does not count shape-rule findings that are unchanged", () => {
    const result = compareReports(saved, coded([["rule-1", "SHACL_SHAPES"]]), edits, coded([["rule-1", "SHACL_SHAPES"]]), "EDITS");

    expect(result.ruleChanges).toBe(0);
    expect(comparisonSummary(result)).not.toContain("shape rules");
  });

  it("leaves the web Draft and pull request wording exactly as it was", () => {
    const draft = compareReports(saved, coded([["rule-1", "SHACL_SHAPES"]]), edits, coded([]), "DRAFT");
    const pr = compareReports(saved, coded([["rule-1", "SHACL_SHAPES"]]), edits, coded([]), "PR");

    expect(comparisonSummary(draft)).toBe("0 new in my draft · 0 already there · 1 fixed in my draft");
    expect(comparisonSummary(pr)).toBe("0 new in this PR · 0 already there · 1 fixed by this PR");
  });
});

describe("naming the two versions that were compared", () => {
  it("says the saved file was compared with the current edits using the same shape rules", () => {
    const text = comparedVersions("EDITS")!;
    expect(text).toContain("Last saved file");
    expect(text).toContain("Current edits");
    expect(text).toContain("Both versions use the same shape rules");
  });

  it("says your current rules were used on both versions when the rules were not saved yet", () => {
    const text = comparedVersions("EDITS", true)!;
    expect(text).toContain("Last saved file with your current shape rules");
    expect(text).toContain("The same shape rules were used on both versions");
    expect(text).toContain("only from your ontology edits");
  });

  it("names the saved version and the draft for web", () => {
    const text = comparedVersions("DRAFT")!;
    expect(text).toContain("Saved version");
    expect(text).toContain("My draft");
  });

  it("adds nothing for a pull request comparison", () => {
    expect(comparedVersions("PR")).toBeNull();
  });
});
