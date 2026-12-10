import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import HealthShapeStatusCard, { unmatchedLine } from "../components/healthReport/HealthShapeStatusCard";
import type { HealthCheckResult } from "../services/healthReportTypes";
import { pageToView, type HealthView } from "../utils/healthReportState";
import { shapeCardState, type ShapeCardState } from "../utils/healthShapeCard";
import { CHECK_CODES, page, running } from "./healthReportFixtures";

const withShapes = (check: HealthCheckResult, groupCount?: number): HealthView => {
  const base = page({
    checks: [...CHECK_CODES.map((code) => ({ code, status: "COMPLETE", reason: null })), check],
    groups: groupCount === undefined ? [] : [{ code: "SHACL_RESULT", severity: "WARNING", count: groupCount, items: groupCount }],
  });
  return pageToView(base, null);
};

describe("shape rules card state", () => {
  it("is waiting before any report and when the check is not part of the report", () => {
    expect(shapeCardState({ kind: "notChecked" })).toEqual({ kind: "waiting" });
    expect(shapeCardState({ kind: "idle" })).toEqual({ kind: "waiting" });
    expect(shapeCardState(pageToView(page(), null))).toEqual({ kind: "waiting" });
  });

  it("is waiting when the user did not pick the shape check", () => {
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "NOT_RUN", reason: null }))).toEqual({ kind: "waiting" });
  });

  it("is checking while the shape check is pending or running", () => {
    const view = pageToView(running({ checks: [{ code: "SHACL_SHAPES", status: "RUNNING", reason: null }] }), null);
    expect(shapeCardState(view)).toEqual({ kind: "checking" });
  });

  it("is empty when there are no shape rules yet", () => {
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "SKIPPED", reason: "NO_SHAPES" }))).toEqual({ kind: "empty" });
  });

  it("counts the problems the rules found, or says all passing", () => {
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "COMPLETE", reason: null }, 2))).toEqual({ kind: "problems", count: 2, unmatched: [] });
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "COMPLETE", reason: null }, 0))).toEqual({ kind: "passing", unmatched: [] });
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "COMPLETE", reason: null }))).toEqual({ kind: "passing", unmatched: [] });
  });

  it("carries the names of rules that matched no items", () => {
    const check = { code: "SHACL_SHAPES", status: "COMPLETE", reason: null, unmatchedRules: ["Ghost rules", "Other"] };
    expect(shapeCardState(withShapes(check, 2))).toEqual({ kind: "problems", count: 2, unmatched: ["Ghost rules", "Other"] });
    expect(shapeCardState(withShapes(check, 0))).toEqual({ kind: "passing", unmatched: ["Ghost rules", "Other"] });
  });

  it("treats a missing or null list as no unmatched rules", () => {
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "COMPLETE", reason: null, unmatchedRules: null }, 0)))
      .toEqual({ kind: "passing", unmatched: [] });
  });

  it("explains why the rules could not be checked", () => {
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "FAILED", reason: "SHAPES_LIMIT" })))
      .toEqual({ kind: "failed", text: "Shape rules exceed the size limit" });
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "FAILED", reason: "SHAPES_UNSUPPORTED" })))
      .toEqual({ kind: "failed", text: "Shape rules use a feature Health doesn't support" });
    expect(shapeCardState(withShapes({ code: "SHACL_SHAPES", status: "FAILED", reason: "SHAPES_INVALID" })))
      .toEqual({ kind: "failed", text: "Shape rules could not be read" });
  });
});

describe("shape rules card", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  function show(state: ShapeCardState, editable: boolean) {
    const onOpen = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<HealthShapeStatusCard title="Shape rules" state={state} editable={editable} onOpen={onOpen} />));
    return { text: () => host!.textContent ?? "", button: host.querySelector("button"), onOpen };
  }

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it("shows the problem count and opens the rules", () => {
    const { text, button, onOpen } = show({ kind: "problems", count: 2, unmatched: [] }, true);
    expect(text()).toContain("2 problems found");
    expect(button?.textContent).toBe("View and edit rules");
    act(() => button!.click());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("uses the singular for one problem", () => {
    expect(show({ kind: "problems", count: 1, unmatched: [] }, true).text()).toContain("1 problem found");
  });

  it("says all passing", () => {
    expect(show({ kind: "passing", unmatched: [] }, true).text()).toContain("All passing");
  });

  it("invites the first rule when there are none and the user can edit", () => {
    const { text, button } = show({ kind: "empty" }, true);
    expect(text()).toContain("No rules yet");
    expect(button?.textContent).toBe("Add shape rules");
  });

  it("offers no button when there are no rules and the user cannot edit", () => {
    const { text, button } = show({ kind: "empty" }, false);
    expect(text()).toContain("No rules yet");
    expect(button).toBeNull();
  });

  it("offers View rules to a read-only user", () => {
    expect(show({ kind: "problems", count: 3, unmatched: [] }, false).button?.textContent).toBe("View rules");
  });

  it("names the reason when the rules could not be checked", () => {
    expect(show({ kind: "failed", text: "Shape rules exceed the size limit" }, true).text())
      .toContain("Couldn't check: Shape rules exceed the size limit");
  });

  it("words the rules that matched no items, with at most three names", () => {
    expect(unmatchedLine([])).toBeNull();
    expect(unmatchedLine(["A"])).toBe("1 rule matched no items: A. Check the class or property names.");
    expect(unmatchedLine(["A", "B"])).toBe("2 rules matched no items: A, B. Check the class or property names.");
    expect(unmatchedLine(["A", "B", "C", "D", "E"])).toBe("5 rules matched no items: A, B, C and 2 more. Check the class or property names.");
  });

  it("shows the unmatched rules on the card next to the result", () => {
    const failing = show({ kind: "problems", count: 2, unmatched: ["Ghost rules"] }, true).text();
    expect(failing).toContain("2 problems found");
    expect(failing).toContain("1 rule matched no items: Ghost rules.");
    act(() => root?.unmount());
    host?.remove();
    const passing = show({ kind: "passing", unmatched: ["Ghost rules", "Other"] }, true).text();
    expect(passing).toContain("All passing");
    expect(passing).toContain("2 rules matched no items: Ghost rules, Other.");
  });

  it("shows no unmatched line when every rule matched something", () => {
    expect(show({ kind: "passing", unmatched: [] }, true).text()).not.toContain("matched no items");
  });

  it("shows the neutral line while waiting and while checking", () => {
    expect(show({ kind: "waiting" }, true).text()).toContain("The checks your data must pass");
    act(() => root?.unmount());
    host?.remove();
    expect(show({ kind: "checking" }, true).text()).toContain("Checking the rules…");
  });
});
