import React, { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HealthProblemFilter, { type ProblemRow } from "../components/healthReport/HealthProblemFilter";
import HealthViewControl from "../components/healthReport/HealthViewControl";
import { mount } from "./hookHarness";

const ROWS: ProblemRow[] = [
  { code: null, name: "All problems", count: "141", share: null },
  { code: "MISSING_LABEL", name: "Missing label", count: "119", share: 100 },
  { code: "SHACL_RESULT", name: "Shape rule", count: "13", share: 11 },
];

const header = () => document.body.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
const rows = () => [...document.body.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")];
const press = (label: string) => act(() => rows().find((row) => row.textContent?.startsWith(label))!.click());

afterEach(() => {
  document.body.innerHTML = "";
});

describe("filter by problem", () => {
  it("is one closed line that names what is shown and how many", () => {
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed={null} onCode={vi.fn()} />);

    expect(header().getAttribute("aria-expanded")).toBe("false");
    expect(header().textContent).toContain("Problem type");
    expect(header().textContent).toContain("All problems");
    expect(header().textContent).toContain("141");
    expect(rows()).toHaveLength(0);
    mounted.unmount();
  });

  it("shows the chosen problem on the closed line", () => {
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed="SHACL_RESULT" onCode={vi.fn()} />);

    expect(header().textContent).toContain("Shape rule");
    expect(header().textContent).toContain("13");
    mounted.unmount();
  });

  it("opens to every problem with its count, marks the current one and draws a bar for each real problem", () => {
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed="MISSING_LABEL" onCode={vi.fn()} />);
    act(() => header().click());

    expect(header().getAttribute("aria-expanded")).toBe("true");
    expect(rows().map((row) => row.textContent)).toEqual(["All problems141", "Missing label119", "Shape rule13"]);
    expect(rows().map((row) => row.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    expect(rows().map((row) => row.querySelector("[aria-hidden=true]") !== null)).toEqual([false, true, true]);
    mounted.unmount();
  });

  it("picks a problem, tells the list and closes again", () => {
    const onCode = vi.fn();
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed={null} onCode={onCode} />);
    act(() => header().click());
    press("Shape rule");

    expect(onCode).toHaveBeenCalledWith("SHACL_RESULT");
    expect(header().getAttribute("aria-expanded")).toBe("false");
    mounted.unmount();
  });

  it("goes back to all problems from the All row", () => {
    const onCode = vi.fn();
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed="SHACL_RESULT" onCode={onCode} />);
    act(() => header().click());
    press("All problems");

    expect(onCode).toHaveBeenCalledWith(null);
    mounted.unmount();
  });

  it("closes with Escape and gives focus back to the header", () => {
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed={null} onCode={vi.fn()} />);
    act(() => header().click());
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(header().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(header());
    mounted.unmount();
  });

  it("closes without choosing when the header is pressed again", () => {
    const onCode = vi.fn();
    const mounted = mount();
    mounted.render(<HealthProblemFilter rows={ROWS} pressed={null} onCode={onCode} />);
    act(() => header().click());
    act(() => header().click());

    expect(header().getAttribute("aria-expanded")).toBe("false");
    expect(onCode).not.toHaveBeenCalled();
    mounted.unmount();
  });
});

describe("view control", () => {
  it("shows both choices and marks the current one", () => {
    const mounted = mount();
    mounted.render(<HealthViewControl grouped onChange={vi.fn()} />);

    expect(rows().map((row) => [row.textContent, row.getAttribute("aria-pressed")])).toEqual([["By item", "true"], ["One per finding", "false"]]);
    mounted.unmount();
  });

  it("switches in both directions without flipping its own labels", () => {
    const onChange = vi.fn();
    const mounted = mount();
    mounted.render(<HealthViewControl grouped={false} onChange={onChange} />);
    expect(rows().map((row) => row.textContent)).toEqual(["By item", "One per finding"]);
    press("By item");
    expect(onChange).toHaveBeenLastCalledWith(true);
    press("One per finding");
    expect(onChange).toHaveBeenLastCalledWith(false);
    mounted.unmount();
  });
});
