import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: vi.fn(), post: (...args: unknown[]) => post(...args), put: vi.fn() },
}));

import HealthShapeSummaryList from "../components/healthReport/HealthShapeSummaryList";
import { fetchShapeSummary } from "../services/healthShapesService";
import { shapeSummaryNote } from "../utils/healthReportLabels";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const URL = "/api/ontology/p1/health-shapes/summary";
const rule = (over: Record<string, unknown> = {}) => ({
  shape: "S", appliesTo: "Every Obs (including its subclasses)", path: "hasUnit", sentences: ["must have exactly one hasUnit value"],
  unsummarized: [], severity: "error", deactivated: false, message: null, ...over,
});
const complete = (...rules: unknown[]) => ({ status: "COMPLETE", reason: null, rules });
const withWarnings = (warnings: string[], ...rules: unknown[]) => ({ status: "COMPLETE", reason: null, rules, warnings });

let host: HTMLElement;
let root: Root;

const render = async (text: string | null) => {
  await act(async () => {
    root.render(<HealthShapeSummaryList projectId="p1" text={text} />);
  });
};
const settle = async (ms = 650) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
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

describe("fetchShapeSummary", () => {
  it("posts the text and returns the summary", async () => {
    post.mockResolvedValue({ data: complete(rule()) });
    const summary = await fetchShapeSummary("p1", "x");
    expect(post).toHaveBeenCalledWith(URL, { text: "x" });
    expect(summary.rules).toHaveLength(1);
  });

  it("rejects an answer that is not a summary", async () => {
    post.mockResolvedValue({ data: { nope: true } });
    await expect(fetchShapeSummary("p1", "x")).rejects.toBeTruthy();
  });
});

describe("HealthShapeSummaryList", () => {
  it("shows one line per rule with its severity", async () => {
    post.mockResolvedValue({ data: complete(rule(), rule({ path: "unit", severity: "warning", sentences: ["each unit value must be a Unit"] })) });
    await render("rules");
    expect(host.textContent).toContain("Reading the rules");
    await settle();
    expect(host.textContent).toContain("What these rules say");
    expect(host.textContent).toContain("must have exactly one hasUnit value");
    expect(host.textContent).toContain("Warning");
    expect(host.textContent).toContain("Error");
  });

  it("numbers the rules, groups them by subject and lets each group fold", async () => {
    post.mockResolvedValue({ data: complete(
      rule({ appliesTo: "Every Obs" }),
      rule({ appliesTo: "Every Obs", path: "unit", severity: "warning" }),
      rule({ appliesTo: "Every Unit", path: "symbol" }),
    ) });
    await render("rules");
    await settle();
    expect(host.textContent).toContain("What these rules say · 3 rules");
    const groups = host.querySelectorAll("details details");
    expect(groups).toHaveLength(2);
    expect(groups[0].textContent).toContain("Every Obs · 2 rules");
    expect(Array.from(host.querySelectorAll("[aria-label^=\"Rule \"]")).map((badge) => badge.textContent)).toEqual(["1", "2", "3"]);
  });

  it("shows a switched-off rule as switched off and struck through", async () => {
    post.mockResolvedValue({ data: complete(rule({ deactivated: true })) });
    await render("rules");
    await settle();
    expect(host.textContent).toContain("Switched off");
    expect((host.querySelector("li li[style*='line-through']") as HTMLElement | null)).not.toBeNull();
  });

  it("points to the rule text for anything it could not summarise", async () => {
    post.mockResolvedValue({ data: complete(rule({ sentences: [], unsummarized: ["sh:or"] })) });
    await render("rules");
    await settle();
    expect(host.textContent).toContain("Other rule: sh:or");
    expect(host.textContent).toContain("See the rule text");
  });

  it("explains a refusal instead of showing sentences", async () => {
    post.mockResolvedValue({ data: { status: "FAILED", reason: "SHAPES_UNSUPPORTED", rules: [] } });
    await render("rules");
    await settle();
    expect(host.textContent).toContain(shapeSummaryNote("SHAPES_UNSUPPORTED"));
  });

  it("says so quietly when the server cannot be reached", async () => {
    post.mockRejectedValue(new Error("down"));
    await render("rules");
    await settle();
    expect(host.textContent).toContain(shapeSummaryNote(null));
  });

  it("shows nothing when the check is off or there is no text", async () => {
    post.mockResolvedValue({ data: { status: "DISABLED", reason: null, rules: [] } });
    await render("rules");
    await settle();
    expect(host.textContent).toBe("");
    await render("   ");
    expect(post).toHaveBeenCalledTimes(1);
    expect(host.textContent).toBe("");
  });

  it("waits for typing to pause and sends only the last text", async () => {
    post.mockResolvedValue({ data: complete(rule()) });
    await render("a");
    await settle(300);
    await render("ab");
    await settle(300);
    await render("abc");
    expect(post).not.toHaveBeenCalled();
    await settle();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(URL, { text: "abc" });
  });

  it("ignores an older answer that arrives after a newer one", async () => {
    let finishOld: (value: unknown) => void = () => undefined;
    post.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    post.mockResolvedValueOnce({ data: complete(rule({ sentences: ["NEW answer"] })) });
    await render("old");
    await settle();
    await render("new");
    await settle();
    expect(host.textContent).toContain("NEW answer");
    await act(async () => {
      finishOld({ data: complete(rule({ sentences: ["OLD answer"] })) });
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(host.textContent).toContain("NEW answer");
    expect(host.textContent).not.toContain("OLD answer");
  });
});

describe("shapeSummaryNote", () => {
  it("has a plain sentence for each refusal", () => {
    expect(shapeSummaryNote("SHAPES_LIMIT")).toContain("size limit");
    expect(shapeSummaryNote("SHAPES_INVALID")).toContain("could not be read");
    expect(shapeSummaryNote(null)).toContain("Couldn't summarise");
  });

  it("lists likely mistakes above the rules and names each one", async () => {
    post.mockResolvedValue({ data: withWarnings(["sh:minCnt is not a SHACL term, so it has no effect. Check the spelling.", "sh:targetClas is not a SHACL term, so it has no effect. Check the spelling."], rule()) });
    await render("rules");
    await settle();
    const warnings = host.querySelector("section[aria-label='Check these']");
    expect(warnings).not.toBeNull();
    expect(warnings!.textContent).toContain("Check these");
    expect(warnings!.querySelectorAll("li")).toHaveLength(2);
    expect(warnings!.textContent).toContain("sh:minCnt is not a SHACL term");
    expect(host.textContent).toContain("What these rules say");
  });

  it("says Check this for a single warning", async () => {
    post.mockResolvedValue({ data: withWarnings(["sh:minCnt is not a SHACL term, so it has no effect. Check the spelling."], rule()) });
    await render("rules");
    await settle();
    expect(host.querySelector("section[aria-label='Check these'] h4")?.textContent).toBe("Check this");
  });

  it("shows no warning box when there are none, or when the server sends none at all", async () => {
    post.mockResolvedValue({ data: withWarnings([], rule()) });
    await render("rules");
    await settle();
    expect(host.querySelector("section[aria-label='Check these']")).toBeNull();
    post.mockResolvedValue({ data: complete(rule()) });
    await render("rules again");
    await settle();
    expect(host.querySelector("section[aria-label='Check these']")).toBeNull();
  });
});
