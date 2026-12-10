import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
}));

import HealthReport from "../components/healthReport/HealthReport";
import { loadCheckChoice, saveCheckChoice } from "../utils/healthCheckChoice";
import { apiError, notFound, page, problems } from "./healthReportFixtures";

let root: Root;
let host: HTMLDivElement;

const wait = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const healthButton = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!;
const panel = () => document.querySelector<HTMLElement>("#health-report-panel");
const byText = (text: string, scope: ParentNode = panel()!) =>
  Array.from(scope.querySelectorAll("button")).find((item) => item.textContent?.includes(text));
const heading = () => panel()?.querySelector("h2")?.textContent;

function render(props: Partial<React.ComponentProps<typeof HealthReport>> = {}) {
  return act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={vi.fn()} onOpenImports={vi.fn()} {...props} />,
  ));
}

const open = async () => {
  await act(async () => healthButton().click());
  await wait();
};

const close = async () => {
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
};

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("automatic first check", () => {
  it("starts one check with every ticked check on the first open", async () => {
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render();
    await wait();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
    expect((post.mock.calls[0][1] as { checks?: string[] } | undefined)?.checks).toBeUndefined();
  });

  it("sends only the ticked checks", async () => {
    saveCheckChoice("u1", ["MISSING_LABEL"]);
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render();
    await wait();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toMatchObject({ checks: ["MISSING_LABEL"] });
  });

  it("does not start again when the panel is closed and opened again", async () => {
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render();
    await wait();
    await open();
    await close();
    await open();
    await close();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("does not start when a report already exists", async () => {
    get.mockResolvedValue(problems(2, 0));
    await render();
    await wait();
    await open();
    expect(post).not.toHaveBeenCalled();
  });

  it("does not start before the ontology is ready", async () => {
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render({ ready: false });
    await wait();
    await open();
    expect(post).not.toHaveBeenCalled();
    await render({ ready: true });
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("does not start when no check is ticked and shows the disabled button instead", async () => {
    saveCheckChoice("u1", []);
    get.mockRejectedValue(notFound());
    await render();
    await wait();
    await open();
    expect(post).not.toHaveBeenCalled();
    expect(byText("Pick at least one check")?.hasAttribute("disabled")).toBe(true);
  });

  it("does not retry by itself when the server is busy", async () => {
    get.mockRejectedValue(notFound());
    post.mockRejectedValue(apiError(429, { code: "HEALTH_REPORT_BUSY", status: "BUSY" }));
    await render();
    await wait();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
    await wait(50);
    await close();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("does not retry by itself after a failure", async () => {
    get.mockRejectedValue(notFound());
    post.mockRejectedValue(apiError(500, {}));
    await render();
    await wait();
    await open();
    await close();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
    expect(byText("Check again")).toBeDefined();
  });

  it("starts again for another project", async () => {
    get.mockRejectedValue(notFound());
    post.mockResolvedValue(page());
    await render();
    await wait();
    await open();
    expect(post).toHaveBeenCalledTimes(1);
    await render({ projectId: "p2" });
    await wait();
    await open();
    expect(post).toHaveBeenCalledTimes(2);
  });
});

describe("Choose checks screen", () => {
  const withReport = async () => {
    get.mockResolvedValue(problems(2, 0));
    await render();
    await wait();
    await open();
  };

  it("shows the number of ticked checks as a link in the status card", async () => {
    await withReport();
    expect(heading()).toBe("Health report");
    expect(byText("Checks 5/5")).toBeDefined();
    expect(panel()!.querySelectorAll("details")).toHaveLength(0);
  });

  it("opens with an arrow, shows the list, and goes back with Done", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    expect(heading()).toBe("Choose checks");
    expect(panel()!.textContent).toContain("5 of 5 selected");
    expect(panel()!.querySelectorAll("input[type=checkbox]")).toHaveLength(5);
    expect(byText("Done")).toBeDefined();
    expect(byText("Check again")).toBeUndefined();
    await act(async () => byText("Done")!.click());
    expect(heading()).toBe("Health report");
    expect(byText("Check again")).toBeDefined();
    expect(post).not.toHaveBeenCalled();
  });

  it("goes back with the back arrow and puts focus on the link", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    await act(async () => panel()!.querySelector<HTMLButtonElement>("button[aria-label='Back to Health report']")!.click());
    expect(heading()).toBe("Health report");
    expect(document.activeElement).toBe(byText("Checks 5/5"));
  });

  it("goes back with Escape and keeps the panel open", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    await close();
    expect(panel()).not.toBeNull();
    expect(heading()).toBe("Health report");
    await close();
    expect(panel()).toBeNull();
  });

  it("saves a change at once and updates the link", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    await act(async () => panel()!.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[0].click());
    expect(panel()!.textContent).toContain("4 of 5 selected");
    expect(loadCheckChoice("u1")).toHaveLength(4);
    await act(async () => byText("Done")!.click());
    expect(byText("Checks 4/5")).toBeDefined();
  });

  it("supports All, Quick only and None on the screen", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    await act(async () => byText("None")!.click());
    expect(panel()!.textContent).toContain("0 of 5 selected");
    expect(panel()!.textContent).toContain("Pick at least one check.");
    await act(async () => byText("All")!.click());
    expect(panel()!.textContent).toContain("5 of 5 selected");
  });

  it("starts the next check with the choice made on the screen", async () => {
    await withReport();
    await act(async () => byText("Checks 5/5")!.click());
    await act(async () => panel()!.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[0].click());
    post.mockResolvedValue(page());
    await act(async () => byText("Done")!.click());
    await act(async () => byText("Check again")!.click());
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toHaveProperty("checks");
    expect((post.mock.calls[0][1] as { checks: string[] }).checks).toHaveLength(4);
  });

  it("is not offered while the report is loading", async () => {
    get.mockImplementation(() => new Promise(() => undefined));
    await render();
    await wait();
    await open();
    expect(byText("Checks 5/5")).toBeUndefined();
  });
});
