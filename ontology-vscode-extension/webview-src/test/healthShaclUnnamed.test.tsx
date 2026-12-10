import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HealthFindingRow from "../components/healthReport/HealthFindingRow";
import HealthFindingsList from "../components/healthReport/HealthFindingsList";
import HealthShapeItemCard from "../components/healthReport/HealthShapeItemCard";
import type { HealthIssue, HealthNavigationTarget } from "../services/healthReportTypes";
import { issueTitle, openLabel, shaclDetail } from "../utils/healthReportLabels";
import { issue } from "./healthReportFixtures";

const none = (over: Partial<Extract<HealthNavigationTarget, { type: "NONE" }>> = {}): HealthNavigationTarget =>
  ({ type: "NONE", entityIri: null, entityType: null, entityLabel: null, ...over });

const shacl = (over: Record<string, unknown> = {}) =>
  ({ shapeIri: null, shapeLabel: null, path: "http://ex.org/hasCaloricContent", value: null, constraint: "MinCountConstraintComponent", ...over });

const shapeIssue = (id: string, over: Partial<HealthIssue> = {}): HealthIssue =>
  issue(id, { code: "SHACL_RESULT", message: "Every pizza should have a caloric content.", navigationTarget: none(), shacl: shacl(), ...over });

describe("shape rule findings with missing information", () => {
  it("names a rule that has no name instead of failing", () => {
    expect(shaclDetail(shapeIssue("a"))).toBe("Shape: unnamed rule · property: hasCaloricContent");
  });

  it("prefers the rule's label, then the end of its IRI", () => {
    expect(shaclDetail(shapeIssue("a", { shacl: shacl({ shapeLabel: "Pizza rules" }) }))).toBe("Shape: Pizza rules · property: hasCaloricContent");
    expect(shaclDetail(shapeIssue("a", { shacl: shacl({ shapeIri: "http://ex.org/s#PizzaShape" }) }))).toBe("Shape: PizzaShape · property: hasCaloricContent");
  });

  it("titles an item with no type by its label, its IRI name, or as unnamed", () => {
    expect(issueTitle(shapeIssue("a", { navigationTarget: none({ entityLabel: "Margherita" }) }))).toEqual({ name: "Margherita", kind: "Item" });
    expect(issueTitle(shapeIssue("a", { navigationTarget: none({ entityIri: "http://ex.org/pizza#Rex" }) }))).toEqual({ name: "Rex", kind: "Item" });
    expect(issueTitle(shapeIssue("a"))).toEqual({ name: "Unnamed item", kind: "Item" });
  });

  it("offers no Open label for an item that cannot be opened", () => {
    expect(openLabel(shapeIssue("a"))).toBe("");
  });

  it("still titles typed items and imports as before", () => {
    expect(issueTitle(issue("t", { navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/A", entityType: "CLASS", entityLabel: "A" } }))).toEqual({ name: "A", kind: "Class" });
    expect(issueTitle(issue("i", { navigationTarget: { type: "ONTOLOGY_IMPORTS", importIri: "http://ex.org/o.owl" } }))).toEqual({ name: "o.owl", kind: "Import" });
  });
});

describe("rendering shape rule findings with missing information", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const buttons = () => Array.from(host.querySelectorAll("button")).map((b) => b.textContent);

  it("shows a single finding on an untyped item without failing and without an Open button", () => {
    act(() => root.render(<ul><HealthFindingRow issue={shapeIssue("a")} dimmed={false} draftMode={false} onOpenTarget={vi.fn()} /></ul>));
    expect(host.textContent).toContain("Unnamed item");
    expect(host.textContent).toContain("Shape: unnamed rule · property: hasCaloricContent");
    expect(host.textContent).toContain("Every pizza should have a caloric content.");
    expect(buttons().filter((label) => label?.startsWith("Open"))).toEqual([]);
  });

  it("shows grouped findings for one untyped item without failing and without an Open button", () => {
    const issues = [shapeIssue("a", { navigationTarget: none({ entityIri: "http://ex.org/pizza#Rex" }) }), shapeIssue("b", { navigationTarget: none({ entityIri: "http://ex.org/pizza#Rex" }) })];
    act(() => root.render(<ul><HealthShapeItemCard issues={issues} dimmed={false} statusOf={() => null} onOpenTarget={vi.fn()} /></ul>));
    expect(host.textContent).toContain("Rex");
    expect(host.textContent).toContain("2 problems");
    expect(buttons().filter((label) => label?.startsWith("Open"))).toEqual([]);
  });

  it("shows a whole list that mixes typed items, untyped items and unnamed rules", () => {
    const typed = issue("t", { code: "SHACL_RESULT", navigationTarget: { type: "ENTITY", entityIri: "http://ex.org/A", entityType: "CLASS", entityLabel: "A" }, shacl: shacl({ shapeIri: "http://ex.org/s#S" }) });
    const issues = [typed, shapeIssue("u1"), shapeIssue("u2", { navigationTarget: none({ entityLabel: "Margherita" }), shacl: shacl({ shapeLabel: "Pizza rules" }) })];
    act(() => root.render(
      <HealthFindingsList issues={issues} groups={[]} code={null} total={3} stale={false} settled soFar="" draftMode={false}
        compared={null} nextCursor={null} onShowMore={vi.fn()} onCode={vi.fn()} onOpenTarget={vi.fn()} />,
    ));
    expect(host.textContent).toContain("Margherita");
    expect(host.textContent).toContain("Unnamed item");
    expect(buttons().filter((label) => label?.startsWith("Open"))).toEqual(["Open class"]);
  });
});
