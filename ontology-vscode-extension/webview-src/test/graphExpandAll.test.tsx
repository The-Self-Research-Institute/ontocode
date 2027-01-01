import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { buttonNamed, choose, container, find, iri, outlineIsOpen, parents, press, pretend, requests, server, show, waitFor } from "./outlinePage";
import { pretendSigma, stage } from "./pretendSigma";

vi.mock("sigma", (original) => pretendSigma(original as any));

const expandAll = () => press(container.querySelector<HTMLElement>('button[title^="Expand All"]'));
const message = () => find("graph-message")?.textContent ?? "";
const boxes = () => find("graph-svg")?.querySelectorAll('[data-testid="graph-node"]').length ?? 0;
const askedForAll = () => requests.filter((request) => request.includes("/classes/all/")).length;
const pass = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const watchMessages = () => {
  const said: string[] = [];
  new MutationObserver(() => said.push(message() ?? "")).observe(container, { subtree: true, childList: true, characterData: true });
  return said;
};

const open = async (view: string, project: string) => {
  pretend.hasNetwork = view === "network";
  await show({}, project);
  await outlineIsOpen();
  await press(find(`graph-preset-${view}`));
  if (view !== "network") { await waitFor(() => expect(boxes()).toBeGreaterThan(3)); }
};
const outOfSight = () => stage.live.graph.nodes().filter((id: string) => {
  const at = stage.live.graphToViewport(stage.live.graph.getNodeAttributes(id));
  return at.x < 0 || at.y < 0 || at.x > stage.width || at.y > stage.height;
}).length;

describe("Expand All on a large ontology", () => {
  it.each(["tree", "vowl"])("adds a part at a time in the %s and never loads everything", async (view) => {
    await open(view, `parts-${view}`);
    const before = boxes();
    await expandAll();
    expect(message()).toContain("of 2,402 classes. All of them together would be too small to read. The list shows every class.");
    expect(document.activeElement).toBe(buttonNamed("Show all in the list"));

    buttonNamed("Draw up to 500 more")!.focus();
    await press(buttonNamed("Draw up to 500 more"));
    await waitFor(() => expect(message()).toMatch(/^This drawing now shows \d+ of 2,402 classes\./));
    expect(boxes()).toBeGreaterThan(before);
    expect(document.activeElement).toBe(buttonNamed("Draw up to 500 more"));
    expect(message()).toContain(`now shows ${find("graph-stats")!.textContent!.split(" ")[0]} of`);
    expect(askedForAll()).toBe(0);
  });

  it("goes on until all are drawn where every class is beside the others", async () => {
    Object.assign(pretend, { offersOutline: false, flat: 2100 });
    await show({}, "flat");
    await waitFor(() => expect(boxes()).toBe(35));
    await expandAll();
    expect(message()).toContain("This drawing shows 35 of 2,100 classes.");
    await press(buttonNamed("Draw up to 500 more"));
    await waitFor(() => expect(message()).toBe("This drawing now shows 535 of 2,100 classes. Zoom or move the picture to see them.Draw up to 500 more×"));
    expect(boxes()).toBe(535);
  });

  it("says that the list has more, not everything, when the list is cut", async () => {
    server.options.declared = 2_700_000;
    pretend.total = 2_700_000;
    await open("tree", "cut-list");
    await expandAll();
    expect(message()).toContain("of 2,700,000 classes. All of them together would be too small to read. The list shows more of them.");
    expect(buttonNamed("Show the list")).toBeTruthy();
  });

  it("explains the count in the words of the view", async () => {
    await open("network", "count-title");
    expect(find("graph-stats")!.title).toContain("(+6)");
    await press(find("graph-preset-tree"));
    expect(find("graph-stats")!.title).toBe("Double-click a class to see what is below it, or search for one");
  });

  it("leads to the list, where it says that everything is open already", async () => {
    await open("tree", "to-list");
    await expandAll();
    await press(buttonNamed("Show all in the list"));
    await outlineIsOpen();
    expect(message()).toBe("");

    await expandAll();
    expect(find("graph-outline-said")!.textContent).toContain("Every branch is already open.");
    await press(container.querySelector<HTMLElement>('button[title^="Collapse All"]'));
    await expandAll();
    await waitFor(() => expect(container.querySelectorAll('[data-testid="graph-outline-row"]').length).toBeGreaterThan(5));
  });

  it("closes with Escape and gives the cursor back to its button", async () => {
    await open("tree", "escape");
    const button = container.querySelector<HTMLElement>('button[title^="Expand All"]')!;
    button.focus();
    await press(button);
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(message()).toBe("");
    expect(document.activeElement).toBe(button);
  });

  it("draws everything in the Network and shows it whole", async () => {
    await open("network", "all-network");
    await expandAll();
    await press(buttonNamed("Draw all 2,402 here"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await pass(700);
    expect(outOfSight()).toBe(0);
    expect(askedForAll()).toBe(1);
    expect(requests.some((request) => request.includes("/reasoner/"))).toBe(false);
  });

  it("asks the reasoner after everything was drawn only when Inferred is chosen", async () => {
    pretend.reasoned = [{ id: iri("c0000"), label: "c0000", children: [{ id: iri("found"), label: "reasoned" }] }];
    await open("network", "all-inferred");
    await expandAll();
    await press(buttonNamed("Draw all 2,402 here"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await press(find("graph-toolbar-overflow"));
    const data = [...container.querySelectorAll("select")].find((select) => /inferred/i.test(select.title))!;
    await act(async () => {
      data.value = "inferred";
      data.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(() => expect(stage.live.graph.hasNode(iri("found"))).toBe(true));
    expect(requests.filter((request) => request.includes("/reasoner/")).length).toBe(1);
  });

  it("goes back to a few classes, with the chosen one, when the full Network is left for the Tree", async () => {
    await open("network", "all-then-tree");
    await expandAll();
    await press(buttonNamed("Draw all 2,402 here"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    const chosen = server.rows.find((row) => row.label === "c1203")!;
    await act(async () => { stage.live.emit("clickNode", { node: chosen.id, event: { x: 1, y: 1, original: { clientX: 1, clientY: 1, timeStamp: 1 }, preventSigmaDefault: () => undefined } }); });
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(find("graph-svg")!.textContent).toContain("c1203"));
    expect(boxes()).toBeLessThan(60);
    await expandAll();
    expect(buttonNamed("Draw up to 500 more")).toBeTruthy();
  });

  it("goes back to a few classes, too, when thousands were drawn part by part", async () => {
    pretend.total = 12_000;
    await open("network", "parts-then-tree");
    await expandAll();
    for (let drawn = 0; drawn <= 1500; drawn = stage.live.graph.order) {
      await press(buttonNamed("Draw up to 500 more"));
      await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(drawn));
    }
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes()).toBeGreaterThan(3));
    expect(boxes()).toBeLessThan(60);
    expect(message()).toBe("");
  });

  it("keeps the list's menu working after everything was drawn", async () => {
    await open("network", "all-then-list");
    await expandAll();
    await press(buttonNamed("Draw all 2,402 here"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await press(find("graph-preset-outline"));
    await outlineIsOpen();
    await choose(server.rows[3].label, "Add subclass…");
    await waitFor(() => expect(buttonNamed("Create Class")).toBeTruthy());
  });

  it("asks on a smaller ontology with many nodes, too, shows them in the Network and comes back to a few", async () => {
    Object.assign(pretend, { offersOutline: false, hasNetwork: true, total: 1900 });
    await show({}, "many-nodes");
    await waitFor(() => expect(find("graph-stats")?.textContent).toMatch(/of 2,40\d nodes/));
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes()).toBeGreaterThan(3));
    const before = boxes();
    await expandAll();
    expect(message()).toMatch(/^This drawing shows \d+ of 2,40\d nodes\. All of them together would be slow and too small to read here\./);
    expect(boxes()).toBe(before);

    const said = watchMessages();
    await press(buttonNamed("Show all in the Network"));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(2400));
    await waitFor(() => expect(said.join("\n")).toMatch(/All 2,40\d nodes are drawn now\./));
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes()).toBeGreaterThan(3));
    expect(boxes()).toBeLessThan(60);
    expect(message()).toBe("");
  });

  it("does not offer the Network where the browser cannot draw it, and does not ask again when all is drawn", async () => {
    Object.assign(pretend, { offersOutline: false, total: 1900 });
    await show({}, "no-webgl");
    await waitFor(() => expect(find("graph-stats")?.textContent).toMatch(/of 2,40\d nodes/));
    await expandAll();
    expect(buttonNamed("Show all in the Network")).toBeUndefined();
    const drawAll = [...container.querySelectorAll<HTMLElement>("button")].find((button) => /^Draw all 2,40\d here$/.test(button.textContent!));
    const said = watchMessages();
    await press(drawAll);
    await waitFor(() => expect(said.join("\n")).toMatch(/All 2,40\d nodes are drawn now\./));
    const close = container.querySelector<HTMLElement>('button[aria-label="Close message"]');
    if (close) { await press(close); }
    expect(message()).toBe("");
    said.length = 0;
    await expandAll();
    await waitFor(() => expect(said.join("\n")).toMatch(/All 2,40\d nodes are drawn now\./));
  }, 60_000);

  it("asks first when VOWL shows its biggest groups", async () => {
    Object.assign(pretend, { offersOutline: false, total: 1900 });
    await show({}, "vowl-groups");
    await waitFor(() => expect(find("vowl-groups")).not.toBeNull());
    const before = boxes();
    await expandAll();
    expect(message()).toMatch(/^This drawing shows \d+ of 2,40\d nodes\. All of them together would be slow and too small to read here\./);
    expect(boxes()).toBe(before);
    expect(before).toBeLessThan(60);
  });

  it("does not offer to draw all of more than 3,000 nodes from the biggest groups", async () => {
    const extra = Array.from({ length: 700 }, (_, i) => iri(`extra${i}`));
    for (const id of extra) { parents[id] = [iri("c0001")]; }
    try {
      Object.assign(pretend, { offersOutline: false, total: 1900 });
      await show({}, "vowl-too-many");
      await waitFor(() => expect(find("vowl-groups")).not.toBeNull());
      const before = boxes();
      await expandAll();
      expect(message()).toMatch(/^This drawing shows \d+ of 3,10\d nodes\./);
      expect(message()).not.toContain("Draw all");
      expect(boxes()).toBe(before);
    } finally {
      for (const id of extra) { delete parents[id]; }
    }
  });

  it.each(["outline", "tree"])("asks before it loads everything for an export, and says that it is working (%s)", async (view) => {
    const files: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { files.push(this.download); });
    vi.stubGlobal("URL", class extends URL { static createObjectURL = () => "blob:x"; static revokeObjectURL = () => undefined; });
    const project = `export-${view}`;
    await show({}, project);
    await outlineIsOpen();
    if (view === "tree") {
      await press(find("graph-preset-tree"));
      await waitFor(() => expect(boxes()).toBeGreaterThan(3));
    }
    await press(find("graph-toolbar-overflow"));
    await press(container.querySelector<HTMLElement>('button[title="Export JSON for WebVOWL"]'));
    expect(message()).toContain("This ontology has 2,402 classes. Exporting them all can take a while.");
    expect(files).toEqual([]);
    let answer = () => {};
    pretend.starting = new Promise<void>((done) => { answer = done; });
    await press(buttonNamed("Load and export"));
    await waitFor(() => expect(message()).toContain("Exporting the classes."));
    expect(find("graph-loading") === null).toBe(view === "outline");
    expect(find("graph-preset-tree")!.parentElement!.style.zIndex).toBe("");
    await act(async () => answer());
    await waitFor(() => expect(files).toEqual([`${project}.json`]));
    await waitFor(() => expect(message()).toContain("Exported."));
    expect(find("graph-outline") === null).toBe(view === "tree");
  });
});
