import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pretendSigma, stage } from "./pretendSigma";
import { WebGLGraphView } from "../../../plugins/graph-view-plugin/src/renderers/WebGLGraphView";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("sigma", (original) => pretendSigma(original as any));

const named = (...ids: string[]) => ids.map((id) => ({ id, label: id, type: "class", uri: id })) as any[];
const under = (parent: string, ...ids: string[]) => ids.map((id) => ({ id: `${id}-${parent}`, from: id, to: parent, type: "subClassOf", label: "" })) as any[];
const kids = Array.from({ length: 120 }, (_, i) => `kid ${i}`);
const crowd = Array.from({ length: 500 }, (_, i) => `under kid 3: ${i}`);
const NODES = named("top", ...kids);
const EDGES = under("top", ...kids);

describe("the Network picture", () => {
  let container: HTMLDivElement;
  let root: Root;
  const handle = createRef<any>();
  const doubled = vi.fn();
  const clicked = vi.fn();

  const show = (props: Record<string, unknown> = {}) => act(async () => {
    root.render(<WebGLGraphView ref={handle} nodes={NODES} edges={EDGES} dark={false} onNodeClick={clicked} onNodeDoubleClick={doubled} {...props} />);
  });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const at = (id: string) => stage.live.graphToViewport(stage.live.graph.getNodeAttributes(id));
  const isShown = (id: string) => { const { x, y } = at(id); return x > 0 && x < stage.width && y > 0 && y < stage.height; };
  const lookClosely = (id: string) => act(async () => { stage.live.getCamera().setState({ ...stage.live.framed(stage.live.graph.getNodeAttributes(id)), ratio: 0.02 }); });
  const click = async (name: string, node: string | null, timeStamp: number, clientX = 100) => {
    const event = { x: clientX, y: 100, original: { clientX, clientY: 100, timeStamp }, preventSigmaDefault: vi.fn() };
    await act(async () => { stage.live.emit(name, { node, event }); });
    return event.preventSigmaDefault;
  };
  const focused = () => container.querySelector('[data-testid="graph-webgl-focus"]')?.textContent ?? "";
  const card = () => container.querySelector('[data-testid="graph-webgl-hovercard"]')?.textContent ?? "";
  const point = (name: "enterNode" | "leaveNode", node: string) => act(async () => { stage.live.emit(name, { node }); });
  const resize = (width: number) => act(async () => { stage.width = width; stage.live.emit("resize"); });
  const camera = () => stage.live.getCamera().getState();
  const apart = () => Math.hypot(at("kid 0").x - at("top").x, at("kid 0").y - at("top").y);
  const more = (...ids: string[]) => ({ nodes: [...NODES, ...named(...ids)], edges: [...EDGES, ...under("kid 3", ...ids)] });
  const search = async (text: string, key?: string) => {
    const box = container.querySelector<HTMLInputElement>('[data-testid="graph-webgl-search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, text);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (key) {await act(async () => { box.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });}
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "Date", "performance"] });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => stage.width);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => stage.height);
    Object.assign(stage, { width: 800, height: 600, live: null, names: [] });
    doubled.mockClear();
    clicked.mockClear();
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    await show();
    await pass(3000);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("moves to a class chosen in another view", async () => {
    await lookClosely("kid 0");
    expect(isShown("kid 15")).toBe(false);
    await show({ selectedNodeIds: new Set(["kid 15"]) });
    await pass(600);
    expect(isShown("kid 15")).toBe(true);
  });

  it("waits for a chosen class that is still being loaded", async () => {
    const chosen = new Set(["late"]);
    await lookClosely("kid 0");
    await show({ selectedNodeIds: chosen });
    await pass(600);
    await show({ selectedNodeIds: chosen, nodes: [...NODES, ...named("late")], edges: [...EDGES, ...under("kid 15", "late")] });
    await pass(2000);
    expect(isShown("late")).toBe(true);
  });

  it("finishes a move when the picture is drawn again in between", async () => {
    const chosen = new Set(["kid 15"]);
    await lookClosely("kid 0");
    await show({ selectedNodeIds: chosen });
    await pass(100);
    expect(isShown("kid 15")).toBe(false);
    await show({ selectedNodeIds: chosen, nodes: [...NODES, ...named("more")], edges: [...EDGES, ...under("kid 3", "more")] });
    await pass(2000);
    expect(isShown("kid 15")).toBe(true);
  });

  it("finishes a move for the new size when the picture gets smaller in between", async () => {
    const across = [...kids].sort((a, b) => stage.live.graph.getNodeAttribute(a, "x") - stage.live.graph.getNodeAttribute(b, "x"));
    const outer = [across[0], across[across.length - 1]];
    await lookClosely("kid 0");
    await act(async () => { handle.current.fitToNodes(outer); });
    await pass(100);
    stage.width = 420;
    await act(async () => { stage.live.emit("resize"); });
    await pass(2000);
    expect(outer.filter((id) => !isShown(id))).toEqual([]);
  });

  it("goes to the class chosen last when two are chosen quickly", async () => {
    await lookClosely("kid 0");
    await show({ selectedNodeIds: new Set(["kid 15"]) });
    await pass(20);
    expect(isShown("kid 0")).toBe(true);
    await show({ selectedNodeIds: new Set(["kid 0"]) });
    await pass(2000);
    expect(isShown("kid 0")).toBe(true);
  });

  it("gives a move up when the user presses the picture", async () => {
    await lookClosely("kid 0");
    await show({ selectedNodeIds: new Set(["kid 15"]) });
    await pass(100);
    const picture = [...container.querySelectorAll("div")].find((div) => (div as any).__sigma)!;
    await act(async () => { picture.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    const stopped = camera();
    await pass(600);
    expect(camera()).toEqual(stopped);
    await show(more("more"));
    await pass(2000);
    expect(isShown("kid 15")).toBe(false);
  });

  it("finishes a zoom step, and leaves the view with it, when the picture is drawn again in between", async () => {
    const before = camera().ratio;
    await act(async () => { handle.current.zoomBy(2); });
    await pass(100);
    expect(handle.current.getViewState().camera.ratio).toBeCloseTo(before / 2);
    await show(more("more"));
    await pass(2000);
    expect(camera().ratio).toBeCloseTo(before / 2);
  });

  it("keeps the class under the pointer when the sidebar opens while the wheel still zooms", async () => {
    await act(async () => { void stage.live.getCamera().animate({ ratio: camera().ratio / 3 }, { duration: 250 }); });
    await pass(100);
    const before = at("kid 3");
    await resize(460);
    await pass(600);
    expect(at("kid 3").x).toBeCloseTo(before.x, 3);
    expect(at("kid 3").y).toBeCloseTo(before.y, 3);
  });

  it("keeps the zoom when the sidebar opens after a class near the edge was chosen", async () => {
    await lookClosely("kid 0");
    const before = apart();
    await show({ selectedNodeIds: new Set(["kid 15"]) });
    await pass(100);
    await resize(460);
    await pass(1000);
    expect(isShown("kid 15")).toBe(true);
    expect(apart()).toBeCloseTo(before, 3);
  });

  it("finishes a zoom step when the sidebar opens in between", async () => {
    const before = apart();
    await act(async () => { handle.current.zoomBy(2); });
    await pass(100);
    await resize(460);
    await pass(1000);
    expect(apart()).toBeCloseTo(2 * before, 3);
  });

  it("keeps the picture where the fingers moved it instead of fitting it again", async () => {
    await act(async () => { handle.current.fitAll(); });
    await pass(600);
    stage.live.touch.isMoving = true;
    await act(async () => { stage.live.emit("moveBody"); });
    await lookClosely("kid 0");
    const before = camera();
    await show(more("more"));
    await pass(2000);
    expect(camera()).toEqual(before);
  });

  it("brings one of several chosen classes into view", async () => {
    await lookClosely("kid 0");
    await show({ selectedNodeIds: new Set(["kid 15", "kid 40"]) });
    await pass(600);
    expect(["kid 15", "kid 40"].some(isShown)).toBe(true);
  });

  it("shows what is left when closing branches leaves nothing in view", async () => {
    await show(more(...crowd));
    await pass(3000);
    await lookClosely(crowd[0]);
    const few = ["top", "kid 0", "kid 1"];
    await show({ nodes: named(...few), edges: under("top", "kid 0", "kid 1") });
    await pass(2000);
    expect(few.filter((id) => !isShown(id))).toEqual([]);
  });

  it("goes on with a click that began before the picture was drawn again", async () => {
    Object.assign(stage.live.mouse, { isMouseDown: true, lastMouseX: 5, lastMouseY: 6 });
    await show(more("more"));
    expect(stage.live.mouse).toMatchObject({ isMouseDown: true, lastMouseX: 5, lastMouseY: 6 });
    stage.live.mouse.isMouseDown = false;
    await show(more("even more"));
    expect(stage.live.mouse.isMouseDown).toBe(false);
  });

  it("leaves the user's own zoom alone when more classes arrive around the focused one", async () => {
    await click("clickNode", "kid 3", 1000);
    await click("clickNode", "kid 3", 1200);
    await pass(600);
    await act(async () => { handle.current.zoomBy(4); });
    await pass(600);
    const zoom = () => handle.current.getViewState().camera.ratio;
    const before = zoom();
    await show(more(...crowd.slice(0, 20)));
    await pass(2000);
    expect(zoom()).toBeCloseTo(before);
  });

  it("goes back to normal when the pointer left before the picture was drawn again", async () => {
    await point("enterNode", "kid 4");
    await pass(200);
    expect(card()).toContain("kid 4");
    await point("leaveNode", "kid 4");
    await show(more("more"));
    await pass(1000);
    expect(card()).toBe("");
  });

  it("leaves time to reach the card", async () => {
    await point("enterNode", "kid 4");
    await point("leaveNode", "kid 4");
    await pass(850);
    expect(card()).toContain("kid 4");
    await pass(100);
    expect(card()).toBe("");
  });

  it("keeps the box for a new name while the pointer passes other classes, and forgets it with the class", async () => {
    const editing = { canEdit: true, onRenameNode: vi.fn() };
    const nameBox = () => container.querySelector('[data-testid="graph-webgl-rename-input"]');
    await show({ ...editing, selectedNodeIds: new Set(["kid 3"]) });
    await act(async () => { container.querySelector<HTMLElement>('[data-testid="graph-webgl-hover-rename"]')!.click(); });
    await point("enterNode", "kid 4");
    await pass(500);
    expect(nameBox()).not.toBeNull();
    await show({ ...editing, selectedNodeIds: new Set(["kid 7"]) });
    expect(card()).toContain("kid 7");
    await point("enterNode", "kid 8");
    await pass(200);
    expect(card()).toContain("kid 8");
    await point("leaveNode", "kid 8");
    await pass(1000);
    expect(card()).toContain("kid 7");
  });

  it("keeps a class that was clicked while the search was still running", async () => {
    let answer: (ids: string[]) => void = () => undefined;
    const onSearchEverything = () => new Promise<string[]>((resolve) => { answer = resolve; });
    await show({ onSearchEverything });
    await search("kid 1", "Enter");
    await show({ onSearchEverything, selectedNodeIds: new Set(["kid 9"]) });
    await act(async () => { answer(["kid 1"]); });
    await pass(1000);
    expect(clicked).not.toHaveBeenCalled();
    await search("kid 2", "Enter");
    await act(async () => { answer(["kid 2"]); });
    expect(clicked).toHaveBeenCalledWith("kid 2");
  });

  it("does not call a failed search one that found nothing, and asks again", async () => {
    const onSearchEverything = vi.fn(async (): Promise<string[] | null> => null);
    await show({ onSearchEverything });
    await search("nobody", "Enter");
    expect(container.textContent).not.toContain("No class found");
    await search("nobody", "Enter");
    expect(onSearchEverything).toHaveBeenCalledTimes(2);
  });

  it("does nothing on Enter in the empty search box", async () => {
    await search("  ", "Enter");
    await pass(600);
    expect(clicked).not.toHaveBeenCalled();
  });

  it("focuses a class on the second click, also when it lands beside the class half a second later", async () => {
    await click("clickNode", "kid 3", 1000);
    expect(clicked).toHaveBeenCalledWith("kid 3");
    expect(focused()).toBe("");
    const stopped = await click("clickStage", null, 1480, 103);
    expect(focused()).toContain("kid 3");
    expect(doubled).toHaveBeenCalledWith("kid 3");
    expect(stopped).toHaveBeenCalled();
  });

  it("focuses the class clicked first when the picture moved under the pointer", async () => {
    await click("clickNode", "kid 3", 1000);
    await click("clickNode", "kid 4", 1300);
    expect(focused()).toContain("kid 3");
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("stays at the class when the focus is left", async () => {
    await click("clickNode", "kid 15", 1000);
    await click("clickNode", "kid 15", 1200);
    await pass(600);
    await act(async () => { container.querySelector<HTMLElement>('[data-testid="graph-webgl-focus-exit"]')!.click(); });
    await pass(600);
    const { x, y } = at("kid 15");
    expect(Math.hypot(x - 400, y - 300)).toBeLessThan(5);
  });

  it("shows neighbours too when the focus is left in a narrow window", async () => {
    await resize(360);
    const across = (id: string) => Math.abs(stage.live.graph.getNodeAttribute(id, "x") - stage.live.graph.getNodeAttribute("top", "x"));
    const far = kids.find((id) => across(id) > 190 && across(id) < 260)!;
    await click("clickNode", far, 1000);
    await click("clickNode", far, 1200);
    await pass(600);
    await act(async () => { container.querySelector<HTMLElement>('[data-testid="graph-webgl-focus-exit"]')!.click(); });
    await pass(600);
    expect([far, "top"].filter((id) => !isShown(id))).toEqual([]);
  });

  it("keeps the chosen class where it is when so many classes are opened that all are placed anew", async () => {
    const chosen = new Set(["kid 15"]);
    await show({ selectedNodeIds: chosen });
    await pass(600);
    const place = () => stage.live.graph.getNodeAttributes("kid 15");
    const before = { onScreen: at("kid 15"), inPicture: { x: place().x, y: place().y } };
    await show({ selectedNodeIds: chosen, nodes: [...NODES, ...named(...crowd)], edges: [...EDGES, ...under("kid 3", ...crowd)] });
    expect(at("kid 15").x).toBeCloseTo(before.onScreen.x, 0);
    expect(at("kid 15").y).toBeCloseTo(before.onScreen.y, 0);
    expect(["top", "kid 0", "kid 15"].filter((id) => !(stage.live.graph.getNodeAttribute(id, "size") > 0))).toEqual([]);
    await pass(3000);
    expect(Math.hypot(place().x - before.inPicture.x, place().y - before.inPicture.y)).toBeGreaterThan(100);
    expect(at("kid 15").x).toBeCloseTo(before.onScreen.x, 0);
    expect(at("kid 15").y).toBeCloseTo(before.onScreen.y, 0);
  });

  it("shows the whole focus again after all classes were placed anew", async () => {
    await click("clickNode", "kid 15", 1000);
    await click("clickNode", "kid 15", 1200);
    await pass(600);
    await show({ nodes: [...NODES, ...named(...crowd)], edges: [...EDGES, ...under("kid 3", ...crowd)] });
    await pass(4000);
    expect(["kid 15", "top"].filter((id) => !isShown(id))).toEqual([]);
  });

  it("lets the card stay with its class while the pointer only passes over another one", async () => {
    await show({ selectedNodeIds: new Set(["kid 3"]) });
    await pass(600);
    await point("enterNode", "kid 4");
    await pass(100);
    await point("leaveNode", "kid 4");
    await pass(600);
    expect(card()).toContain("kid 3");
    await point("enterNode", "kid 4");
    await pass(100);
    expect(card()).toContain("kid 3");
    await pass(50);
    expect(card()).toContain("kid 4");
  });

  it("keeps the chosen class in view while zooming in", async () => {
    await show({ selectedNodeIds: new Set(["kid 15"]) });
    await pass(600);
    for (let i = 0; i < 6; i++) {
      await act(async () => { handle.current.zoomBy(1.4); });
      await pass(600);
      expect(isShown("kid 15")).toBe(true);
    }
  });

  it("moves the card away from its own class", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(280);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(110);
    await show({ selectedNodeIds: new Set(["kid 3"]) });
    await pass(600);
    const place = stage.live.framed(stage.live.graph.getNodeAttributes("kid 3"));
    await act(async () => { stage.live.getCamera().setState({ x: place.x + 0.5, y: place.y + 0.4, ratio: 1 }); stage.live.emit("afterRender"); });
    expect(at("kid 3").x).toBeLessThan(280);
    expect(container.querySelector<HTMLElement>('[data-testid="graph-webgl-hovercard"]')!.style.top).toBe("90px");
  });

  it("does not write two names over each other", async () => {
    stage.live.graph.mergeNodeAttributes("kid 4", { x: stage.live.graph.getNodeAttribute("kid 3", "x") + 1, y: stage.live.graph.getNodeAttribute("kid 3", "y") });
    stage.names = ["kid 3", "kid 4"];
    await act(async () => { stage.live.emit("afterRender"); });
    await pass(500);
    const nameOf = (id: string) => {
      const { labelVisibility, labelPosition = "right" } = stage.live.options.nodeReducer(id, { label: id });
      return labelVisibility === "hidden" ? "hidden" : labelPosition;
    };
    expect(nameOf("kid 3")).not.toBe(nameOf("kid 4"));
    expect(stage.refreshed).toEqual({ partialGraph: { nodes: [nameOf("kid 3") === "right" ? "kid 4" : "kid 3"] }, skipIndexation: true });
  });

  it("asks for a new index of the names when a hidden one comes back", async () => {
    const place = (id: string, x: number) => stage.live.graph.mergeNodeAttributes(id, { x, y: 0 });
    const tidy = async () => {
      await act(async () => { stage.live.emit("afterRender"); });
      await pass(500);
    };
    stage.names = ["kid 3", "kid 4", "kid 5", "kid 6", "kid 7", "kid 8"];
    stage.names.forEach((id) => place(id, 0));
    await tidy();
    expect(stage.refreshed.skipIndexation).toBe(true);
    stage.names.forEach((id, i) => place(id, 200 * i - 400));
    await tidy();
    expect(stage.refreshed.skipIndexation).toBe(false);
  });
});
