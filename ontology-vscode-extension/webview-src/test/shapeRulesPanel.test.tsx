import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: vi.fn(), post: (...args: unknown[]) => post(...args), put: vi.fn() },
}));

import ShapeRulesPanel from "../components/healthReport/ShapeRulesPanel";
import HealthSummaryTiles from "../components/healthReport/HealthSummaryTiles";
import { page } from "./healthReportFixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rule = (over: Record<string, unknown> = {}) => ({
  shape: "S", appliesTo: "Every Observation (including its subclasses)", path: "has unit", sentences: ["must have exactly one value for has unit"],
  unsummarized: [], severity: "error", deactivated: false, message: "Needs a unit", ...over,
});

let host: HTMLElement;
let root: Root;
const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
};
const render = async (node: React.ReactElement) => {
  await act(async () => root.render(node));
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  post.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("ShapeRulesPanel", () => {
  const rules = [
    rule(),
    rule({ path: "unit", severity: "warning", sentences: ["each unit value must not be a Placeholder unit"], message: null }),
    rule({ appliesTo: "Every Blood pressure observation (including its subclasses)", path: "has value", sentences: ["each has value must be a decimal number"] }),
  ];

  it("shows counts, a group list and one numbered card per rule", async () => {
    post.mockResolvedValue({ data: { status: "COMPLETE", reason: null, rules } });
    await render(<ShapeRulesPanel projectId="p1" text="rules" />);
    const text = host.textContent ?? "";
    expect(text).toContain("3 rules");
    expect(text).toContain("2 errors");
    expect(text).toContain("1 warning");
    expect(text).toContain("All rules understood");
    expect(host.querySelectorAll("nav[aria-label='Rule groups'] button")).toHaveLength(2);
    expect(Array.from(host.querySelectorAll("span[aria-label^='Rule ']")).map((badge) => badge.textContent)).toEqual(["1", "2", "3"]);
  });

  it("renders a rule without a target or shape name", async () => {
    const rules = [rule({ shape: null, appliesTo: null })];
    post.mockResolvedValue({ data: { status: "COMPLETE", reason: null, rules } });
    await render(<ShapeRulesPanel projectId="p1" text="rules" />);
    expect(host.querySelector("nav[aria-label='Rule groups'] button")?.textContent).toContain("Unnamed shape");
    expect(host.textContent).toContain("Needs a unit");
  });

  it("filters by severity and by search text without renumbering", async () => {
    post.mockResolvedValue({ data: { status: "COMPLETE", reason: null, rules } });
    await render(<ShapeRulesPanel projectId="p1" text="rules" />);
    const warnings = Array.from(host.querySelectorAll("[aria-label='Filter rules by severity'] button")).find((b) => b.textContent === "Warnings") as HTMLButtonElement;
    await act(async () => warnings.click());
    expect(Array.from(host.querySelectorAll("span[aria-label^='Rule ']")).map((badge) => badge.textContent)).toEqual(["2"]);
    const all = Array.from(host.querySelectorAll("[aria-label='Filter rules by severity'] button")).find((b) => b.textContent === "All") as HTMLButtonElement;
    await act(async () => all.click());
    const search = host.querySelector("input[type='search']") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "decimal");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(Array.from(host.querySelectorAll("span[aria-label^='Rule ']")).map((badge) => badge.textContent)).toEqual(["3"]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "zzz");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("No rules match.");
  });

  it("says how many rules are not fully translated", async () => {
    post.mockResolvedValue({ data: { status: "COMPLETE", reason: null, rules: [rule({ unsummarized: ["sh:or"] })] } });
    await render(<ShapeRulesPanel projectId="p1" text="rules" />);
    expect(host.textContent).toContain("1 not fully translated");
  });

  it("collapses and expands every group", async () => {
    post.mockResolvedValue({ data: { status: "COMPLETE", reason: null, rules } });
    await render(<ShapeRulesPanel projectId="p1" text="rules" />);
    const toggle = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Collapse all") as HTMLButtonElement;
    await act(async () => toggle.click());
    expect(Array.from(host.querySelectorAll("details")).every((d) => !d.open)).toBe(true);
    expect(host.textContent).toContain("Expand all");
  });
});

describe("HealthSummaryTiles", () => {
  it("shows errors, warnings and the number of items with shape-rule problems", async () => {
    const report = page({
      totalsBySeverity: { ERROR: { count: 10, exact: true }, WARNING: { count: 1, exact: true }, INFO: { count: 0, exact: true } },
      groups: [{ code: "SHACL_RESULT", severity: "ERROR", count: 11, items: 8 }],
    });
    await render(<HealthSummaryTiles page={report} />);
    const text = host.textContent ?? "";
    expect(text).toContain("10errors");
    expect(text).toContain("1warning");
    expect(text).toContain("8items affected");
  });

  it("shows nothing when there is nothing to count", async () => {
    await render(<HealthSummaryTiles page={page()} />);
    expect(host.textContent).toBe("");
  });
});
