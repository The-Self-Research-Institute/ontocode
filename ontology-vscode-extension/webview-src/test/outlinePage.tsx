import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import type { AdvancedGraphView as GraphView } from "../../../plugins/graph-view-plugin/src/AdvancedGraphView";
import { FakeOutline, type Parents } from "../../../plugins/graph-view-plugin/src/outline/fakeOutline";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 20_000 });

const THING = "http://www.w3.org/2002/07/owl#Thing";
export const iri = (name: string) => `http://x/${name}`;
export const parents: Parents = Object.fromEntries(
  Array.from({ length: 2400 }, (_, i) => [iri(`c${String(i).padStart(4, "0")}`), i < 5 ? [] : [iri(`c${String(Math.floor(i / 5)).padStart(4, "0")}`)]]),
);
parents[iri("loop1")] = [iri("loop2")];
parents[iri("loop2")] = [iri("loop1")];

let AdvancedGraphView: typeof GraphView;
export let server: FakeOutline;
export const pretend = { offersOutline: true, hasNetwork: false, starting: null as Promise<void> | null, saving: null as Promise<void> | null, reasoned: [] as unknown[], total: null as number | null, flat: 0 };
export let requests: string[] = [];
export let sent: any[] = [];
export let container: HTMLDivElement;
let root: Root;

const childrenOf = (id: string) =>
  Object.keys(parents).filter((child) => (id === THING ? parents[child].length === 0 : parents[child].includes(id))).sort();
const flatPage = (offset: number, limit: number) =>
  Array.from({ length: Math.min(limit, pretend.flat - offset) }, (_, i) => iri(`f${10_000 + offset + i}`)).map((id) => ({ id, label: id, childCount: 0, subClassOf: [] }));
const classRow = (id: string) => ({ id, label: server.labelOf(id), childCount: childrenOf(id).length, subClassOf: parents[id] });

async function reply(address: string, init?: RequestInit): Promise<any> {
  const url = new URL(address, window.location.origin);
  requests.push(url.pathname + url.search);
  const signal = new AbortController().signal;
  const revision = url.searchParams.get("revision") ?? "";
  if (url.pathname.endsWith("/start")) {
    await pretend.starting;
    const { flat, offersOutline } = pretend;
    if (flat) { return { total: flat, revision: server.revision, outline: offersOutline, classes: flatPage(0, 35), branches: [{ parent: THING, shown: 35, total: flat }] }; }
    const top = childrenOf(THING);
    return { total: pretend.total ?? Object.keys(parents).length, revision: server.revision, outline: pretend.offersOutline, classes: top.map(classRow), branches: [{ parent: THING, shown: top.length, total: top.length }] };
  }
  if (url.pathname.endsWith("/nodes")) {
    const { iris } = JSON.parse(String(init!.body)) as { iris: string[] };
    const path = new Set<string>();
    for (const id of iris) { for (let at: string | undefined = id; at && parents[at] && !path.has(at); at = parents[at][0]) { path.add(at); } }
    return { revision: server.revision, classes: [...path].map(classRow), missing: iris.filter((id) => !parents[id]) };
  }
  if (url.pathname.endsWith("/branch")) {
    const parent = url.searchParams.get("classIri")!;
    const offset = Number(url.searchParams.get("offset"));
    if (pretend.flat) { return { parent, offset, total: pretend.flat, revision: server.revision, classes: flatPage(offset, Number(url.searchParams.get("limit"))) }; }
    return { parent, offset: 0, total: childrenOf(parent).length, revision: server.revision, classes: childrenOf(parent).map(classRow) };
  }
  if (url.pathname.includes("/classes/all/")) { await pretend.starting; return { success: true, classes: Object.keys(parents).map(classRow), total: Object.keys(parents).length }; }
  if (url.pathname.endsWith("/outline")) { return server.page(url.searchParams.get("rows")!, url.searchParams.get("tops") === "true", revision, signal); }
  if (url.pathname.endsWith("/outline/shape")) { return server.shape(revision, signal); }
  if (url.pathname.endsWith("/outline/find")) { return server.find(url.searchParams.get("text")!, revision, signal); }
  if (url.pathname.endsWith("/outline/places")) {
    const body = JSON.parse(String(init!.body));
    return server.places(body.classes, body.revision ?? "", signal);
  }
  if (url.pathname.endsWith("/inferred-class-hierarchy")) { return { success: true, hierarchy: pretend.reasoned }; }
  if (url.pathname.includes("/mutations/")) {
    sent.push(...JSON.parse(String(init!.body)).ops);
    await pretend.saving;
  }
  return { success: true, data: [], total: 0 };
}

export const find = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
export const rowNamed = (name: string) =>
  [...container.querySelectorAll<HTMLElement>('[data-testid="graph-outline-row"]')].find((row) => row.querySelector(".oc-name")?.textContent === name)!;
export const waitFor = async (check: () => void) => {
  for (const end = Date.now() + 15_000; ;) {
    try { return check(); } catch (failed) { if (Date.now() > end) { throw failed; } }
    await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  }
};
export const press = async (element: HTMLElement | null | undefined, type = "click") => {
  await act(async () => { element!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })); });
};
export const show = async (context: Record<string, unknown> = {}, projectId = "p", onNodeClick?: (id: string) => void) => {
  await act(async () => { root.render(<AdvancedGraphView projectId={projectId} context={{ userId: "u", ...context }} onNodeClick={onNodeClick} />); });
};
export const choose = async (name: string, label: string) => {
  await press(rowNamed(name), "contextmenu");
  await press([...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label));
};
export const buttonNamed = (text: string) => [...container.querySelectorAll<HTMLElement>("button")].find((button) => button.textContent?.trim() === text);
export const type = async (input: HTMLInputElement, text: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
export const outlineIsOpen = () => waitFor(() => {
  expect(find("graph-outline")).not.toBeNull();
  expect(container.querySelectorAll('[data-testid="graph-outline-row"]').length).toBeGreaterThan(5);
});

beforeAll(async () => {
  vi.stubGlobal("WebGL2RenderingContext", { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
  Object.assign(SVGElement.prototype, {
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    width: { baseVal: { value: 1200 } },
    height: { baseVal: { value: 560 } },
    transform: { baseVal: { consolidate: () => null } }
  });
  ({ AdvancedGraphView } = await import("../../../plugins/graph-view-plugin/src/AdvancedGraphView"));
}, 60_000);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (pretend.hasNetwork && kind.startsWith("webgl") ? { getExtension: () => null } : null)) as any);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(560);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (address: string, init?: RequestInit) => ({ ok: true, status: 200, headers: new Headers(), json: () => reply(address, init), text: async () => "" })));
  const labels = Object.fromEntries(Object.keys(parents).map((id) => [id, id.slice("http://x/".length)]));
  server = new FakeOutline(parents, { labels, exact: false });
  Object.assign(pretend, { offersOutline: true, hasNetwork: false, starting: null, saving: null, reasoned: [], total: null, flat: 0 });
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
