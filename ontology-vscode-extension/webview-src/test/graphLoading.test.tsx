import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdvancedGraphView as GraphView } from "../../../plugins/graph-view-plugin/src/AdvancedGraphView";
import { SLOW_AFTER_MS } from "../../../plugins/graph-view-plugin/src/components/GraphLoading";
import { LONGEST_REQUEST_MS } from "../../../plugins/graph-view-plugin/src/services/graphLoad";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let AdvancedGraphView: typeof GraphView;
let answers = false;
let stopped = 0;
let container: HTMLDivElement;
let root: Root;

const reply = (address: string) => {
  const classes = [{ id: "http://x/Animal", label: "Animal" }, { id: "http://x/Cat", label: "Cat", subClassOf: ["http://x/Animal"] }];
  if (address.includes("/start")) { return { total: 2, revision: "1", classes: [], branches: [] }; }
  return address.includes("/classes/all/") ? { success: true, classes, total: 2 } : { success: true, data: [], total: 0 };
};
const find = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const open = (projectId: string) => act(async () => { root.render(<AdvancedGraphView projectId={projectId} context={{ userId: "u" }} />); });
const click = (element: Element | null | undefined) => act(async () => { element!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const tryAgain = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "Try again");
const isDrawn = () => {
  expect(find("graph-loading")).toBeNull();
  expect(find("graph-stats")!.textContent).toContain("3");
};

beforeAll(async () => {
  vi.stubGlobal("WebGL2RenderingContext", { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
  Object.assign(SVGElement.prototype, { getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
  ({ AdvancedGraphView } = await import("../../../plugins/graph-view-plugin/src/AdvancedGraphView"));
}, 60_000);

beforeEach(() => {
  vi.useFakeTimers();
  for (const level of ["log", "warn", "error"] as const) {vi.spyOn(console, level).mockImplementation(() => undefined);}
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  answers = false;
  stopped = 0;
  vi.stubGlobal("fetch", (address: string, init?: RequestInit) => {
    if (answers || !/\/graph\/|\/classes\//.test(address)) {
      return Promise.resolve({ ok: true, status: 200, headers: new Headers(), json: async () => reply(address), text: async () => "" });
    }
    return new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => {
        stopped++;
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("a graph whose server does not answer", () => {
  it("offers to try again after a while, and that works", async () => {
    await open("slow");
    await pass(SLOW_AFTER_MS - 100);
    expect(find("graph-loading")).not.toBeNull();
    expect(find("graph-loading-slow")).toBeNull();

    await pass(200);
    expect(find("graph-loading-slow")).not.toBeNull();
    answers = true;
    await click(tryAgain());
    await pass(1000);

    expect(stopped).toBeGreaterThan(0);
    isDrawn();
  });

  it("starts again from the Refresh button without waiting for the message", async () => {
    await open("refresh");
    await pass(1000);
    answers = true;
    await click(container.querySelector('button[title="Refresh graph"]'));
    await pass(1000);

    isDrawn();
  });

  it("stops by itself with a message and a way to try again", async () => {
    await open("never");
    await pass(LONGEST_REQUEST_MS + 100);

    expect(find("graph-loading")).toBeNull();
    expect(container.querySelector('[role="alert"]')!.textContent).toContain("The server took too long to answer.");
    answers = true;
    await click(tryAgain());
    await pass(1000);
    isDrawn();
  });
});
