import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pretendSigma, stage } from "./pretendSigma";
import { AdvancedGraphView } from "../../../plugins/graph-view-plugin/src/AdvancedGraphView";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("sigma", (original) => pretendSigma(original as any));

const THING = "http://www.w3.org/2002/07/owl#Thing";
const classes = ["a", "b", "c"].map((name) => ({ id: `http://x/${name}`, label: name, childCount: 0, subClassOf: [] }));
const reply = (address: string) => (address.includes("/start")
  ? { total: 50_000, revision: "1", outline: false, classes, branches: [{ parent: THING, shown: 3, total: 3 }] }
  : { success: true, data: [], total: 0 });

describe("the sidebar and the search box", () => {
  let container: HTMLDivElement;
  let root: Root;
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const show = async (network = true) => {
    await act(async () => { root.render(<AdvancedGraphView projectId="p" context={{ userId: "u" }} />); });
    await pass(500);
    if (network) {await act(async () => { container.querySelector<HTMLButtonElement>('[data-testid="graph-preset-network"]')!.click(); });}
    await pass(3000);
  };
  const click = async (timeStamp: number) => {
    const event = { x: 1, y: 1, original: { clientX: 1, clientY: 1, timeStamp }, preventSigmaDefault: () => undefined };
    await act(async () => { stage.live.emit("clickNode", { node: classes[0].id, event }); });
  };
  const hasSidebar = () => [...container.querySelectorAll("button")].some((button) => button.textContent?.includes("Class Tree"));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "Date", "performance"] });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind.startsWith("webgl") ? { getExtension: () => null } : null)) as any);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => stage.width);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => stage.height);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Object.assign(SVGElement.prototype, {
      getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
      width: { baseVal: { value: 800 } },
      height: { baseVal: { value: 600 } },
      transform: { baseVal: { consolidate: () => null } }
    });
    vi.stubGlobal("fetch", vi.fn(async (address: string) => ({ ok: true, status: 200, headers: new Headers(), json: async () => reply(String(address)), text: async () => "[]" })));
    window.innerWidth = 1280;
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    window.innerWidth = 1024;
    window.localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens the sidebar only when no second click followed", async () => {
    await show();
    await click(1000);
    await pass(300);
    expect(hasSidebar()).toBe(false);
    await pass(100);
    expect(hasSidebar()).toBe(true);
  });

  it("opens the sidebar at once on a double-click", async () => {
    await show();
    await click(1000);
    await click(1200);
    expect(hasSidebar()).toBe(true);
  });

  it("leaves the sidebar closed on a narrow screen", async () => {
    window.innerWidth = 600;
    await show();
    await click(1000);
    await pass(1000);
    expect(hasSidebar()).toBe(false);
  });

  it("forgets an old focus when another class was chosen in the Tree", async () => {
    const press = (view: string) => act(async () => { container.querySelector<HTMLButtonElement>(`[data-testid="graph-preset-${view}"]`)!.click(); });
    const focus = () => container.querySelector('[data-testid="graph-webgl-focus"]')?.textContent ?? "";
    await show();
    await click(1000);
    await click(1200);
    await pass(600);
    expect(focus()).toContain("a");
    await press("tree");
    await pass(1000);
    await act(async () => { [...container.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((row) => row.textContent?.includes("b"))!.click(); });
    await press("network");
    await pass(1000);
    expect(focus()).toBe("");
    expect(container.querySelector('[data-testid="graph-webgl-hovercard"]')?.textContent).toMatch(/^b/);
  });

  it("puts the cursor in the search box", async () => {
    await show(false);
    await act(async () => { container.querySelector<HTMLButtonElement>('button[title="Search"]')!.click(); });
    expect((document.activeElement as HTMLInputElement).getAttribute("aria-label")).toBe("Search / filter nodes");
  });

  it("says that the Network can only be saved as PNG", async () => {
    const files: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { files.push(this.download); });
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(null));
    vi.stubGlobal("URL", class extends URL { static createObjectURL = () => "blob:x"; static revokeObjectURL = () => undefined; });
    const press = (button: string) => act(async () => { container.querySelector<HTMLButtonElement>(button)!.click(); });
    const save = async () => {
      await press('button[title="Export SVG"]');
      await press('button[title="Export SVG with a light background"]');
      await pass(100);
    };
    await show();
    stage.live.getStageCanvas = () => null;
    stage.live.container.append(document.createElement("canvas"));
    await press('[data-testid="graph-toolbar-overflow"]');

    await save();
    expect(files).toEqual([]);
    expect(container.textContent).toContain("The picture could not be saved.");
    toBlob.mockImplementation((done) => done(new Blob(["x"])));
    await save();
    expect(files).toEqual(["ontology-graph-p.png"]);
    expect(container.textContent).toContain("For an SVG, switch to Tree or VOWL first.");
  });
});
