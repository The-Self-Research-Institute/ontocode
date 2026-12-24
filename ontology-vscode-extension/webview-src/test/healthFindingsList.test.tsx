import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import HealthReport from "../components/healthReport/HealthReport";
import { issue, page } from "./healthReportFixtures";

const named = (id: string, label: string, overrides = {}) =>
  issue(id, { navigationTarget: { type: "ENTITY", entityIri: `http://ex.org/z/${id}`, entityType: "CLASS", entityLabel: label }, ...overrides });
const isolated = { code: "ISOLATED_CLASS", severity: "INFO" as const };

let root: Root;
let host: HTMLDivElement;
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const dialog = () => document.querySelector<HTMLElement>("#health-report-panel")!;
const filterHeader = () => dialog().querySelector<HTMLButtonElement>("[aria-label='Filter by problem'] > button[aria-expanded]");
const openFilter = async () => {
  if (filterHeader()?.getAttribute("aria-expanded") !== "true") {
    await act(async () => filterHeader()!.click());
  }
};
const chips = () => Array.from(dialog().querySelectorAll("[aria-label='Filter by problem'] > div button"));
const chip = (text: string) => chips().find((b) => b.textContent === text) as HTMLButtonElement;
const headings = () => Array.from(dialog().querySelectorAll("[aria-label='Findings'] > li[role='presentation']")).map((li) => li.textContent);
const rowNames = () => Array.from(dialog().querySelectorAll("[aria-label='Findings'] > li:not([role='presentation'])")).map((li) => li.textContent);
const moreButton = () => Array.from(dialog().querySelectorAll("button")).find((b) => b.textContent === "Show more");

async function openWith(report: ReturnType<typeof page>) {
  get.mockResolvedValue(report);
  await act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={() => undefined} onOpenImports={() => undefined} />,
  ));
  await wait();
  await act(async () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!.click());
  await wait();
}

const GROUPS = [
  { code: "MISSING_LABEL", severity: "WARNING" as const, count: 98 },
  { code: "ISOLATED_CLASS", severity: "INFO" as const, count: 30 },
];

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

describe("findings list in the panel", () => {
  it("builds chips and headings from the server's groups and keeps the server's order", async () => {
    await openWith(page({
      totalIssues: 128,
      groups: GROUPS,
      nextCursor: "c2",
      issues: [named("m1", "zebra"), named("m2", "Apple"), named("i1", "Orphan", isolated)],
    }));
    expect(get).toHaveBeenCalledWith("/api/ontology/p1/health-report/latest");
    expect(filterHeader()!.textContent).toContain("All problems");
    expect(filterHeader()!.textContent).toContain("128");
    expect(filterHeader()!.getAttribute("aria-expanded")).toBe("false");
    await openFilter();
    expect(chips().map((b) => b.textContent)).toEqual(["All problems128", "Missing label98", "Isolated class30"]);
    expect(chip("All problems128").getAttribute("aria-pressed")).toBe("true");
    expect(headings()).toEqual(["Missing label · 98", "Isolated class · 30"]);
    expect(rowNames()[0]).toContain("zebra");
    expect(rowNames()[1]).toContain("Apple");
    expect(dialog().textContent).toContain("Showing 3 of 128");
  });

  it("shows the problem filter with a so-far count while the check is still running", async () => {
    await openWith(page({ status: "RUNNING", totalIssues: 40, groups: GROUPS, issues: [] }));
    expect(filterHeader()).not.toBeNull();
    expect(filterHeader()!.textContent).toContain("128 so far");
  });

  it("asks the server for one problem type and pages inside it with the server's cursor", async () => {
    await openWith(page({ totalIssues: 128, groups: GROUPS, nextCursor: "c2", issues: [named("m1", "MeatTopping"), named("i1", "Orphan", isolated)] }));
    get.mockResolvedValue(page({ totalIssues: 128, groups: GROUPS, nextCursor: "k1", issues: [named("i1", "Orphan", isolated)] }));
    await openFilter();
    await act(async () => chip("Isolated class30").click());
    await wait();
    expect(get).toHaveBeenLastCalledWith("/api/ontology/p1/health-report/r1", { limit: "50", code: "ISOLATED_CLASS" });
    expect(filterHeader()!.textContent).toContain("Isolated class");
    expect(filterHeader()!.getAttribute("aria-expanded")).toBe("false");
    await openFilter();
    expect(chip("Isolated class30").getAttribute("aria-pressed")).toBe("true");
    await act(async () => filterHeader()!.click());
    expect(headings()).toEqual([]);
    expect(dialog().textContent).not.toContain("MeatTopping");
    expect(dialog().textContent).toContain("Showing 1 of 30");

    get.mockResolvedValue(page({ totalIssues: 128, groups: GROUPS, nextCursor: null, issues: [named("i2", "Lonely", isolated)] }));
    await act(async () => moreButton()!.click());
    await wait();
    expect(get).toHaveBeenLastCalledWith("/api/ontology/p1/health-report/r1", { limit: "50", code: "ISOLATED_CLASS", cursor: "k1" });
    expect(dialog().textContent).toContain("Lonely");
    expect(dialog().textContent).toContain("Showing 2 of 30");
    expect(moreButton()).toBeUndefined();

    get.mockResolvedValue(page({ totalIssues: 128, groups: GROUPS, nextCursor: "c2", issues: [named("m1", "MeatTopping")] }));
    await openFilter();
    await act(async () => chip("All problems128").click());
    await wait();
    expect(get).toHaveBeenLastCalledWith("/api/ontology/p1/health-report/r1", { limit: "50" });
    expect(dialog().textContent).toContain("MeatTopping");
  });

  it("shows no chips for a single problem type and no Show more without a cursor", async () => {
    await openWith(page({ totalIssues: 2, groups: [{ code: "MISSING_LABEL", severity: "WARNING", count: 2 }], issues: [named("m1", "A"), named("m2", "B")] }));
    expect(filterHeader()).toBeNull();
    expect(headings()).toEqual([]);
    expect(dialog().textContent).toContain("Showing 2 of 2");
    expect(moreButton()).toBeUndefined();
  });
});

describe("shape-rule findings of one item", () => {
  const shape = (id: string, iri: string, label: string, constraint: string, severity: "ERROR" | "WARNING" = "ERROR") =>
    issue(id, {
      code: "SHACL_RESULT",
      severity,
      message: `message ${id}`,
      navigationTarget: { type: "ENTITY", entityIri: iri, entityType: "INDIVIDUAL", entityLabel: label },
      shacl: { shapeIri: "http://ex.org/s#S", shapeLabel: null, path: "http://ex.org/hasUnit", value: null, constraint },
    });
  const SHAPE_GROUP = [{ code: "SHACL_RESULT", severity: "ERROR" as const, count: 4, items: 3 }, { code: "ISOLATED_CLASS", severity: "INFO" as const, count: 1 }];

  it("shows one card per item with a line per problem, and keeps single findings as they are", async () => {
    await openWith(page({
      totalIssues: 4,
      groups: SHAPE_GROUP,
      issues: [
        shape("a1", "http://ex.org/a", "Alpha", "MinCountConstraintComponent"),
        shape("a2", "http://ex.org/a", "Alpha", "DatatypeConstraintComponent", "WARNING"),
        shape("b1", "http://ex.org/b", "Beta", "InConstraintComponent"),
        shape("c1", "http://ex.org/c", "Gamma", "InConstraintComponent"),
      ],
    }));
    const list = dialog().querySelector("[aria-label='Findings']")!;
    const cards = Array.from(list.querySelectorAll(":scope > li.health-finding"));
    expect(cards).toHaveLength(3);
    expect(cards[0].textContent).toContain("Alpha");
    expect(cards[0].textContent).toContain("2 problems");
    expect(cards[0].textContent).toContain("Missing value");
    expect(cards[0].textContent).toContain("Wrong type");
    expect(cards[0].querySelectorAll("button")).toHaveLength(1);
    expect(cards[1].textContent).not.toContain("problems");
    expect(headings()[0]).toContain("3 items");
  });

  it("does not merge two items that only share a label", async () => {
    await openWith(page({
      totalIssues: 2,
      groups: [{ code: "SHACL_RESULT", severity: "ERROR" as const, count: 2, items: 2 }],
      issues: [
        shape("x1", "http://ex.org/x", "Same", "InConstraintComponent"),
        shape("y1", "http://ex.org/y", "Same", "InConstraintComponent"),
      ],
    }));
    expect(dialog().querySelectorAll("[aria-label='Findings'] > li.health-finding")).toHaveLength(2);
    expect(dialog().querySelector("[aria-label='Findings']")!.textContent).not.toContain("2 problems");
  });

  it("shows a structure finding with its fix text and no open button", async () => {
    const message = "Reserved name used as a class. Type statements: 24. Class declarations: 1. To fix: delete these type statements and class declarations in Code view.";
    await openWith(page({
      totalIssues: 1,
      groups: [{ code: "STRUCTURAL_INTEGRITY", severity: "WARNING" as const, count: 1 }],
      issues: [issue("s1", {
        code: "STRUCTURAL_INTEGRITY",
        message,
        navigationTarget: { type: "NONE", entityIri: "http://www.w3.org/1999/02/22-rdf-syntax-ns#rest", entityType: null, entityLabel: "rdf:rest" },
      })],
    }));
    const row = dialog().querySelector("[aria-label='Findings'] > li.health-finding")!;
    expect(row.textContent).toContain("rdf:rest");
    expect(row.textContent).toContain("To fix: delete these type statements");
    expect(row.querySelectorAll("button")).toHaveLength(0);
    expect(row.textContent).toContain("Structural warning");
    expect(row.textContent).not.toContain("Item");
  });
});
