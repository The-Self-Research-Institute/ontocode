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
const chips = () => Array.from(dialog().querySelectorAll("[aria-label='Filter by problem'] button"));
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
    expect(chips().map((b) => b.textContent)).toEqual(["All 128", "Missing label 98", "Isolated class 30"]);
    expect(chip("All 128").getAttribute("aria-pressed")).toBe("true");
    expect(headings()).toEqual(["Missing label · 98", "Isolated class · 30"]);
    expect(rowNames()[0]).toContain("zebra");
    expect(rowNames()[1]).toContain("Apple");
    expect(dialog().textContent).toContain("Showing 3 of 128");
  });

  it("asks the server for one problem type and pages inside it with the server's cursor", async () => {
    await openWith(page({ totalIssues: 128, groups: GROUPS, nextCursor: "c2", issues: [named("m1", "MeatTopping"), named("i1", "Orphan", isolated)] }));
    get.mockResolvedValue(page({ totalIssues: 128, groups: GROUPS, nextCursor: "k1", issues: [named("i1", "Orphan", isolated)] }));
    await act(async () => chip("Isolated class 30").click());
    await wait();
    expect(get).toHaveBeenLastCalledWith("/api/ontology/p1/health-report/r1", { limit: "50", code: "ISOLATED_CLASS" });
    expect(chip("Isolated class 30").getAttribute("aria-pressed")).toBe("true");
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
    await act(async () => chip("All 128").click());
    await wait();
    expect(get).toHaveBeenLastCalledWith("/api/ontology/p1/health-report/r1", { limit: "50" });
    expect(dialog().textContent).toContain("MeatTopping");
  });

  it("shows no chips for a single problem type and no Show more without a cursor", async () => {
    await openWith(page({ totalIssues: 2, groups: [{ code: "MISSING_LABEL", severity: "WARNING", count: 2 }], issues: [named("m1", "A"), named("m2", "B")] }));
    expect(chips()).toEqual([]);
    expect(headings()).toEqual([]);
    expect(dialog().textContent).toContain("Showing 2 of 2");
    expect(moreButton()).toBeUndefined();
  });
});
