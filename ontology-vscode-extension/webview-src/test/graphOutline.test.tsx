import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdvancedGraphView as GraphView } from "../../../plugins/graph-view-plugin/src/AdvancedGraphView";
import { FakeOutline, type Parents } from "../../../plugins/graph-view-plugin/src/outline/fakeOutline";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const THING = "http://www.w3.org/2002/07/owl#Thing";
const iri = (name: string) => `http://x/${name}`;
const parents: Parents = Object.fromEntries(
  Array.from({ length: 2400 }, (_, i) => [iri(`c${String(i).padStart(4, "0")}`), i < 5 ? [] : [iri(`c${String(Math.floor(i / 5)).padStart(4, "0")}`)]]),
);
parents[iri("loop1")] = [iri("loop2")];
parents[iri("loop2")] = [iri("loop1")];

let AdvancedGraphView: typeof GraphView;
let server: FakeOutline;
let offersOutline = true;
let requests: string[] = [];
let sent: any[] = [];
let saving: Promise<void> | null = null;
let container: HTMLDivElement;
let root: Root;

const childrenOf = (id: string) =>
  Object.keys(parents).filter((child) => (id === THING ? parents[child].length === 0 : parents[child].includes(id))).sort();
const classRow = (id: string) => ({ id, label: server.labelOf(id), childCount: childrenOf(id).length, subClassOf: parents[id] });

async function reply(address: string, init?: RequestInit): Promise<any> {
  const url = new URL(address, window.location.origin);
  requests.push(url.pathname + url.search);
  const signal = new AbortController().signal;
  const revision = url.searchParams.get("revision") ?? "";
  if (url.pathname.endsWith("/start")) {
    const top = childrenOf(THING);
    return { total: Object.keys(parents).length, revision: server.revision, outline: offersOutline, classes: top.map(classRow), branches: [{ parent: THING, shown: top.length, total: top.length }] };
  }
  if (url.pathname.endsWith("/nodes")) {
    const { iris } = JSON.parse(String(init!.body)) as { iris: string[] };
    const path = new Set<string>();
    for (const id of iris) for (let at: string | undefined = id; at && parents[at] && !path.has(at); at = parents[at][0]) path.add(at);
    return { revision: server.revision, classes: [...path].map(classRow), missing: iris.filter((id) => !parents[id]) };
  }
  if (url.pathname.endsWith("/branch")) {
    const parent = url.searchParams.get("classIri")!;
    return { parent, offset: 0, total: childrenOf(parent).length, revision: server.revision, classes: childrenOf(parent).map(classRow) };
  }
  if (url.pathname.endsWith("/outline")) return server.page(url.searchParams.get("rows")!, url.searchParams.get("tops") === "true", revision, signal);
  if (url.pathname.endsWith("/outline/shape")) return server.shape(revision, signal);
  if (url.pathname.endsWith("/outline/find")) return server.find(url.searchParams.get("text")!, revision, signal);
  if (url.pathname.endsWith("/outline/places")) {
    const body = JSON.parse(String(init!.body));
    return server.places(body.classes, body.revision ?? "", signal);
  }
  if (url.pathname.includes("/mutations/")) {
    sent.push(...JSON.parse(String(init!.body)).ops);
    await saving;
  }
  return { success: true, data: [], total: 0 };
}

const find = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const rowNamed = (name: string) =>
  [...container.querySelectorAll<HTMLElement>('[data-testid="graph-outline-row"]')].find((row) => row.querySelector(".oc-name")?.textContent === name)!;
const waitFor = async (check: () => void) => {
  await act(async () => { await vi.waitFor(check, { timeout: 5000, interval: 20 }); });
};
const press = async (element: HTMLElement | null | undefined, type = "click") => {
  await act(async () => { element!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })); });
};
const show = async (context: Record<string, unknown> = {}, projectId = "p", onNodeClick?: (id: string) => void) => {
  await act(async () => { root.render(<AdvancedGraphView projectId={projectId} context={{ userId: "u", ...context }} onNodeClick={onNodeClick} />); });
};
const choose = async (name: string, label: string) => {
  await press(rowNamed(name), "contextmenu");
  await press([...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label));
};
const buttonNamed = (text: string) => [...container.querySelectorAll<HTMLElement>("button")].find((button) => button.textContent?.trim() === text);
const type = async (input: HTMLInputElement, text: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const outlineIsOpen = () => waitFor(() => {
  expect(find("graph-outline")).not.toBeNull();
  expect(container.querySelectorAll('[data-testid="graph-outline-row"]').length).toBeGreaterThan(5);
});

beforeAll(async () => {
  vi.stubGlobal("WebGL2RenderingContext", { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
  Object.assign(SVGElement.prototype, { getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
  ({ AdvancedGraphView } = await import("../../../plugins/graph-view-plugin/src/AdvancedGraphView"));
}, 60_000);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(560);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (address: string, init?: RequestInit) => ({ ok: true, status: 200, headers: new Headers(), json: () => reply(address, init), text: async () => "" })));
  const labels = Object.fromEntries(Object.keys(parents).map((id) => [id, id.slice("http://x/".length)]));
  server = new FakeOutline(parents, { labels, exact: false });
  offersOutline = true;
  requests = [];
  sent = [];
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("the scrollable outline in Graph View", () => {
  it("opens first for a large ontology and mounts no drawing", async () => {
    await show({}, "opens-first");
    await outlineIsOpen();

    expect(find("graph-view")!.dataset.graphMode).toBe("outline");
    expect(find("graph-svg")).toBeNull();
    expect(find("graph-webgl-canvas")).toBeNull();
    expect(find("graph-load-notice")).toBeNull();
    expect(find("graph-stats")!.textContent).toContain("2,402 classes");
    expect(rowNamed("Thing")).toBeTruthy();
  });

  it("stays away when the server does not offer it", async () => {
    offersOutline = false;
    await show({}, "old-server");
    await waitFor(() => expect(find("graph-svg")).not.toBeNull());

    expect(find("graph-preset-outline")).toBeNull();
    expect(requests.some((request) => request.includes("/outline"))).toBe(false);
  });

  it("is left through every view button, and the drawing is there each time", async () => {
    await show({}, "presets");
    await outlineIsOpen();
    for (const preset of ["vowl", "tree", "vowl", "tree"]) {
      await press(find(`graph-preset-${preset}`));
      expect(find("graph-outline")).toBeNull();
      await waitFor(() => expect(find("graph-svg")!.querySelectorAll('[data-testid="graph-node"]').length).toBeGreaterThan(3));
      await press(find("graph-preset-outline"));
      await outlineIsOpen();
    }
  });

  it("starts with the drawing for somebody who opens a share link", async () => {
    await show({ initialGraphCode: "abc" }, "shared");
    await waitFor(() => expect(find("graph-preset-outline")).not.toBeNull());

    expect(find("graph-outline")).toBeNull();
  });

  it("selects a clicked class and opens it in the Entities tab from the menu", async () => {
    const opened = vi.fn();
    await show({}, "clicks", opened);
    await outlineIsOpen();
    const [first, second] = [server.rows[3], server.rows[6]];
    await press(rowNamed(first.label));
    expect(rowNamed(first.label).getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(requests.some((request) => request.includes("/nodes"))).toBe(true));
    expect(rowNamed(first.label).getAttribute("aria-selected")).toBe("true");

    await press(rowNamed(second.label), "contextmenu");
    const items = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((item) => item.textContent)).toEqual(expect.arrayContaining(["Go to Entity", "View Properties", "Hierarchy Navigator", "Rename… (F2)"]));
    await press(items.find((item) => item.textContent === "Go to Entity"));
    expect(opened).toHaveBeenCalledWith(second.id);
  });

  it("lets a view-only person look but not change anything", async () => {
    const blocked = vi.fn();
    window.addEventListener("ontocode:view-only-blocked", blocked);
    await show({ permissions: { canEdit: false, viewOnly: true } }, "viewer");
    await outlineIsOpen();
    for (const label of ["Rename… (F2)", "Add subclass…", "Delete… (Del)"]) {
      await press(rowNamed(server.rows[3].label), "contextmenu");
      await press([...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label));
    }
    await waitFor(() => expect(blocked).toHaveBeenCalledTimes(3));
    window.removeEventListener("ontocode:view-only-blocked", blocked);

    expect(container.querySelector(".oc-rename")).toBeNull();
    expect(sent).toEqual([]);
  });

  it("creates a subclass, but never under a name that is already in use", async () => {
    await show({}, "names");
    await outlineIsOpen();
    const create = async (name: string) => {
      await choose(server.rows[3].label, "Add subclass…");
      await waitFor(() => expect(container.querySelector('input[placeholder="Enter class label"]')).not.toBeNull());
      await type(container.querySelector('input[placeholder="Enter class label"]')!, name);
      await press(buttonNamed("Create Class"));
    };
    await create("c2001");
    await waitFor(() => expect(container.textContent).toContain("This name is already in use: http://x/c2001"));
    expect(sent).toEqual([]);
    await press(buttonNamed("Cancel"));
    await create("brandnew");
    await waitFor(() => expect(sent).toEqual([{ type: "createClass", iri: iri("brandnew"), label: "brandnew", parent: server.rows[3].id }]));
  });

  it("keeps its menu working after everything was loaded into the drawing", async () => {
    await show({}, "whole");
    await outlineIsOpen();
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(find("graph-svg")!.querySelectorAll('[data-testid="graph-node"]').length).toBeGreaterThan(3));
    await press(container.querySelector<HTMLElement>('button[title*="Expand All" i], button[title*="Expand all" i]'));
    await waitFor(() => expect(find("graph-load-everything")).not.toBeNull());
    await press(buttonNamed("Load and show"));
    await waitFor(() => expect(find("graph-view")!.dataset.graphLoading).toBe("false"));
    await press(find("graph-preset-outline"));
    await outlineIsOpen();
    await choose(server.rows[3].label, "Add subclass…");
    await waitFor(() => expect(buttonNamed("Create Class")).toBeTruthy());
  });

  it("forgets the focus when another ontology is opened", async () => {
    await show({}, "focus-a");
    await outlineIsOpen();
    await choose(server.rows[3].label, "Focus in the drawing");
    await waitFor(() => expect(find("graph-outline")).toBeNull());
    await show({}, "focus-b");
    await outlineIsOpen();
  });

  it("is not offered for a small ontology opened right after a large one", async () => {
    await show({}, "large");
    await outlineIsOpen();
    offersOutline = false;
    requests = [];
    await show({}, "small");
    await waitFor(() => expect(find("graph-svg")).not.toBeNull());
    expect(find("graph-preset-outline")).toBeNull();
    expect(requests.some((request) => request.includes("/small/") && request.includes("/outline"))).toBe(false);
  });

  it("keeps the chosen view when somebody switches between public and draft", async () => {
    await show({}, "modes");
    await outlineIsOpen();
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(find("graph-svg")).not.toBeNull());
    await show({ draftMode: true }, "modes");
    await waitFor(() => expect(requests.some((request) => request.includes("/start") && request.includes("draft=true"))).toBe(true));
    await waitFor(() => expect(find("graph-svg")!.querySelectorAll('[data-testid="graph-node"]').length).toBeGreaterThan(3));
    expect(find("graph-outline")).toBeNull();
    expect(find("graph-preset-outline")).not.toBeNull();
  });

  it("closes the numbers panel of the drawing when the outline comes back by itself", async () => {
    await show({}, "insights");
    await outlineIsOpen();
    await choose(server.rows[3].label, "Focus in the drawing");
    await waitFor(() => expect(find("graph-outline")).toBeNull());
    await press(find("graph-insights-toggle"));
    await waitFor(() => expect(find("graph-analytics-panel")).not.toBeNull());
    await press(container.querySelector<HTMLElement>('[title*="Exit Focus" i]') ?? buttonNamed("Exit Focus"));
    await outlineIsOpen();
    expect(find("graph-analytics-panel")).toBeNull();
  });

  it("goes by the name on the row when a colleague has just renamed the class", async () => {
    await show({}, "colleague");
    await outlineIsOpen();
    const { id, label } = server.rows[3];
    const labels = Object.fromEntries(Object.keys(parents).map((iriOf) => [iriOf, server.labelOf(iriOf)]));
    server.change(parents, { labels: { ...labels, [id]: `${label}x` }, exact: false });
    window.dispatchEvent(new CustomEvent("remoteEditReceived", { detail: {} }));
    await waitFor(() => expect(rowNamed(`${label}x`)).toBeTruthy());
    await choose(`${label}x`, "Rename… (F2)");
    const input = container.querySelector<HTMLInputElement>("input.oc-rename, .oc-rename input")!;
    await type(input, label);
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
    await waitFor(() => expect(sent).toEqual([{ type: "updateClassLabel", iri: id, label, oldValue: `${label}x` }]));
  }, 15_000);

  it("names the result of the first rename when the same class is renamed again before it is saved", async () => {
    await show({}, "quick");
    await outlineIsOpen();
    const { id, label } = server.rows[3];
    const rename = async (name: string) => {
      await choose(label, "Rename… (F2)");
      await type(container.querySelector<HTMLInputElement>("input.oc-rename, .oc-rename input")!, name);
      await act(async () => { container.querySelector("input.oc-rename, .oc-rename input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
    };
    let finish = () => {};
    saving = new Promise((done) => { finish = done; });
    await rename("First");
    await waitFor(() => expect(sent).toHaveLength(1));
    await rename("Second");
    finish();
    saving = null;
    await waitFor(() => expect(sent.map((op) => [op.oldValue, op.label])).toEqual([[label, "First"], ["First", "Second"]]));
    expect(sent[1].iri).toBe(id);
  }, 15_000);

  it("lets the row menu be used with the keyboard alone", async () => {
    await show({}, "keys");
    await outlineIsOpen();
    const scroller = find("graph-outline-scroll")!;
    scroller.focus();
    await press(rowNamed(server.rows[3].label), "contextmenu");
    const items = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const key = (name: string) => act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(items[0]);
    await key("ArrowDown");
    expect(document.activeElement).toBe(items[1]);
    await key("ArrowUp");
    await key("ArrowUp");
    expect(document.activeElement).toBe(items[items.length - 1]);
    await key("Escape");
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(scroller);
  });

  it("survives two classes that are each other's subclass", async () => {
    await show({}, "loops");
    await outlineIsOpen();
    for (const name of ["loop1", "loop2", "loop1"]) {
      const index = server.rows.findIndex((row) => row.label === name);
      const scroller = find("graph-outline-scroll")!;
      await act(async () => {
        scroller.scrollTop = Math.max(0, index - 3) * 28;
        scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
      });
      await waitFor(() => expect(rowNamed(name)).toBeTruthy());
      await press(rowNamed(name));
      await waitFor(() => expect(rowNamed(name).getAttribute("aria-selected")).toBe("true"));
    }

    expect(find("graph-view")).not.toBeNull();
  });
});
