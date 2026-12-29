import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { SLOW_AFTER_MS } from "../../../plugins/graph-view-plugin/src/components/GraphLoading";
import { buttonNamed, container, find, iri, outlineIsOpen, parents, press, pretend, requests, rowNamed, server, show, type, waitFor } from "./outlinePage";
import { pretendSigma, stage } from "./pretendSigma";

vi.mock("sigma", (original) => pretendSigma(original as any));

const expandAll = () => press(container.querySelector<HTMLElement>('button[title^="Expand All"]'));
const collapseAll = () => press(container.querySelector<HTMLElement>('button[title^="Collapse All"]'));
const message = () => find("graph-message")?.textContent ?? "";
const boxes = () => find("graph-svg")?.querySelectorAll('[data-testid="graph-node"]').length ?? 0;
const pass = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const open = async (view: string, project: string) => {
  pretend.hasNetwork = view === "network";
  await show({}, project);
  await outlineIsOpen();
  await press(find(`graph-preset-${view}`));
  if (view !== "network") { await waitFor(() => expect(boxes()).toBeGreaterThan(3)); }
};
const hold = (part: string) => {
  const answer = window.fetch;
  let release: () => void = () => undefined;
  const released = new Promise<void>((done) => { release = done; });
  vi.stubGlobal("fetch", vi.fn(async (address: string, init?: RequestInit) => {
    if (address.includes(part)) {
      await Promise.race([released, new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))]);
    }
    return answer(address, init);
  }));
  return () => act(async () => { release(); await new Promise((done) => setTimeout(done, 100)); });
};
const clickInNetwork = (node: string) => act(async () => {
  stage.live.emit("clickNode", { node, event: { x: 1, y: 1, original: { clientX: 1, clientY: 1, timeStamp: 1 }, preventSigmaDefault: () => undefined } });
});

describe("answers that come late, or a view that is changed meanwhile", () => {
  it.each(["tree", "vowl"])("keeps the chosen class when the full Network is left for the %s", async (view) => {
    await open("network", `chosen-${view}`);
    await expandAll();
    await press(buttonNamed("Draw all 2,402 here"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await clickInNetwork(iri("c1203"));
    await press(find(`graph-preset-${view}`));
    await waitFor(() => expect(find("graph-svg")!.querySelector(".node-selected")?.textContent).toContain("c1203"));
  });

  it("leaves the class that was clicked after a link in the details", async () => {
    await show({}, "late-link");
    await outlineIsOpen();
    await press(rowNamed("c0005"));
    await waitFor(() => expect(buttonNamed("c0027")).toBeTruthy());
    const release = hold("/nodes");
    await press(buttonNamed("c0027"));
    await press(rowNamed("c0001"));
    await release();
    expect(rowNamed("c0001").closest('[aria-selected="true"]')).not.toBeNull();
  });

  it("does not draw more after Collapse All was pressed meanwhile", async () => {
    await open("tree", "collapsed-meanwhile");
    await expandAll();
    await press(buttonNamed("Draw up to 500 more"));
    await waitFor(() => expect(message()).toMatch(/^This drawing now shows/));
    const release = hold("/branch");
    await press(buttonNamed("Draw up to 500 more"));
    await collapseAll();
    const collapsed = boxes();
    await release();
    expect(boxes()).toBe(collapsed);
  });

  it("can still give the classes back with the minus button after somebody else edited", async () => {
    await open("tree", "minus-after-edit");
    await expandAll();
    for (let drawn = 0; drawn < 100; drawn = boxes()) {
      await press(buttonNamed("Draw up to 500 more"));
      await waitFor(() => expect(boxes()).toBeGreaterThan(drawn));
    }
    const all = boxes();
    await collapseAll();
    expect(boxes()).toBeLessThan(all);
    server.change(parents);
    await act(async () => { window.dispatchEvent(new CustomEvent("ontocode:committed-change", { detail: { projectId: "minus-after-edit" } })); });
    await waitFor(() => expect(requests.filter((request) => request.includes("minus-after-edit/start")).length).toBeGreaterThan(1));
    await pass(500);
    await collapseAll();
    await waitFor(() => expect(boxes()).toBe(all));
  });

  it("empties the search box when another ontology is opened", async () => {
    await open("tree", "searched-a");
    await press(container.querySelector<HTMLElement>('button[title="Search"]'));
    const box = () => container.querySelector<HTMLInputElement>('input[aria-label="Search / filter nodes"]');
    await type(box()!, "c004");
    await pass(600);
    pretend.offersOutline = false;
    await show({}, "searched-b");
    await waitFor(() => expect(boxes()).toBeGreaterThan(3));
    await pass(600);
    expect(box()!.value).toBe("");
  });

  it("keeps the list after Try again during drawing everything", async () => {
    await open("network", "again-during-all");
    await expandAll();
    const release = hold("/classes/all/");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    await press(buttonNamed("Draw all 2,402 here"));
    await act(async () => { await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS + 500); });
    await press(buttonNamed("Try again"));
    vi.useRealTimers();
    await release();
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await pass(300);
    expect(requests.some((request) => request.includes("/reasoner/"))).toBe(false);
    expect(window.sessionStorage.getItem("ontocode:graphView:again-during-all")).toBeNull();
  });
});
