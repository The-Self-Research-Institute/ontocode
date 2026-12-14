import React, { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import HealthRulesNotice from "../components/healthReport/HealthRulesNotice";
import type { HealthRules } from "../hooks/useHealthRules";
import { mount } from "./hookHarness";

const rules = (change: HealthRules["change"], saved: string | null, edits: string | null): HealthRules => ({
  change,
  saved: { known: true, text: saved },
  edits: { known: true, text: edits },
});

const text = () => document.body.textContent ?? "";
const click = (element: Element | null | undefined) => act(() => (element as HTMLElement).click());
const button = (label: string) => [...document.body.querySelectorAll("button")].find((item) => item.textContent === label);
const tab = (label: string) => [...document.body.querySelectorAll("[role=tab]")].find((item) => item.textContent === label);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the notice about shape rules that are not saved", () => {
  it("shows nothing when the rules are the same or could not be compared", () => {
    const same = mount();
    same.render(<HealthRulesNotice rules={rules("SAME", "a", "a")} webDraft={false} />);
    expect(same.container.textContent).toBe("");
    same.unmount();
    const unknown = mount();
    unknown.render(<HealthRulesNotice rules={rules("UNKNOWN", "a", "b")} webDraft={false} />);
    expect(unknown.container.textContent).toBe("");
    unknown.unmount();
  });

  it("says the saved file keeps the old rules on desktop", () => {
    const mounted = mount();
    mounted.render(<HealthRulesNotice rules={rules("DIFFER", "a", "b")} webDraft={false} />);

    expect(text()).toContain("Shape rules changed, not saved to the file");
    expect(document.body.querySelector("[role=note]")?.children.length).toBe(2);
    click(button("See what changed"));
    expect(text()).toContain("The saved file keeps the old rules until you use File > Save.");
    mounted.unmount();
  });

  it("uses draft and published wording on the web", () => {
    const mounted = mount();
    mounted.render(<HealthRulesNotice rules={rules("DIFFER", "a", "b")} webDraft />);

    expect(text()).toContain("Shape rules changed in this draft, not published");
    click(button("See what changed"));
    expect(text()).toContain("The published version keeps the old rules until you publish your draft.");
    mounted.unmount();
  });

  it("opens a read-only view with the saved rules first, then the edits, then what changed", () => {
    const mounted = mount();
    mounted.render(<HealthRulesNotice rules={rules("DIFFER", ":S old .", ":S new .")} webDraft={false} />);
    click(button("See what changed"));

    expect(document.body.querySelector("pre")?.textContent).toBe(":S old .");
    click(tab("In your current edits"));
    expect(document.body.querySelector("pre")?.textContent).toBe(":S new .");
    click(tab("What changed"));
    const lines = [...document.body.querySelectorAll("[aria-label='Changed rule lines'] div")].map((line) => line.textContent);
    expect(lines).toEqual(["- :S old .", "+ :S new ."]);
    mounted.unmount();
  });

  it("says plainly when one side has no rules", () => {
    const mounted = mount();
    mounted.render(<HealthRulesNotice rules={rules("DIFFER", null, ":S new .")} webDraft={false} />);
    click(button("See what changed"));

    expect(document.body.querySelector("pre")?.textContent).toBe("No shape rules.");
    mounted.unmount();
  });

  it("closes with Escape and leaves the notice in place", () => {
    const mounted = mount();
    mounted.render(<HealthRulesNotice rules={rules("DIFFER", "a", "b")} webDraft={false} />);
    click(button("See what changed"));
    expect(document.body.querySelector("[role=tablist]")).not.toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(document.body.querySelector("[role=tablist]")).toBeNull();
    expect(button("See what changed")).toBeTruthy();
    mounted.unmount();
  });
});
