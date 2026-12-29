import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { buttonNamed, container, find, iri, outlineIsOpen, press, pretend, requests, rowNamed, server, show, type, waitFor } from "./outlinePage";
import { pretendSigma, stage } from "./pretendSigma";

vi.mock("sigma", (original) => pretendSigma(original as any));

const message = () => find("graph-message")?.textContent ?? "";
const boxes = () => [...(find("graph-svg")?.querySelectorAll<SVGGElement>('[data-testid="graph-node"]') ?? [])];
const boxOf = (name: string) => boxes().find((box) => box.dataset.graphNodeId === iri(name));
const toolbar = (title: string) => press(container.querySelector<HTMLElement>(`button[title^="${title}"]`));
const pagesOf = (name: string) => requests.filter((request) => request.includes("/branch?") && request.includes(encodeURIComponent(iri(name)))).length;
const pass = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const focus = () => find("graph-webgl-focus")?.textContent ?? "";
const start = async (project: string, hasNetwork = false) => {
  pretend.hasNetwork = hasNetwork;
  await show({}, project);
  await outlineIsOpen();
};
const pick = async (name: string) => {
  await press(rowNamed(name));
  await waitFor(() => expect(rowNamed(name).getAttribute("aria-selected")).toBe("true"));
};

describe("a drawing opened from the list", () => {
  it("opens the Network around the chosen class, with its groups and all its kinds", async () => {
    await start("network-around", true);
    await pick("c0005");
    await press(find("graph-preset-network"));
    await waitFor(() => expect(focus()).toContain("c0005"));
    await waitFor(() => expect(["c0001", "c0025", "c0026", "c0027", "c0028", "c0029"].filter((name) => !stage.live.graph.hasNode(iri(name)))).toEqual([]));
    expect(pagesOf("c0005")).toBe(1);
  });

  it.each(["tree", "vowl"])("opens the %s with the class, its groups and its kinds, and asks for them once", async (view) => {
    await start(`around-${view}`);
    await pick("c0005");
    await press(find(`graph-preset-${view}`));
    await waitFor(() => expect(["c0001", "c0005", "c0025", "c0029"].filter((name) => !boxOf(name))).toEqual([]));
    await pass(300);
    expect(pagesOf("c0005")).toBe(1);
  });

  it("comes back as it was left when no other class was chosen meanwhile", async () => {
    await start("same-again", true);
    await pick("c0005");
    await press(find("graph-preset-network"));
    await waitFor(() => expect(focus()).toContain("c0005"));
    await press(find("graph-webgl-focus-exit"));
    await press(find("graph-preset-outline"));
    await outlineIsOpen();
    await press(find("graph-preset-network"));
    await waitFor(() => expect(find("graph-webgl-canvas")).not.toBeNull());
    await pass(300);
    expect(focus()).toBe("");
  });
});

describe("a view chosen while the ontology is still loading", () => {
  const chooseEarly = async (project: string, view: string) => {
    let answer = () => {};
    pretend.starting = new Promise<void>((done) => { answer = done; });
    pretend.hasNetwork = true;
    await show({}, project);
    await waitFor(() => expect(find("graph-loading")).not.toBeNull());
    const button = find(`graph-preset-${view}`)!;
    expect(Number(button.parentElement!.style.zIndex)).toBeGreaterThan(Number(find("graph-loading")!.style.zIndex));
    await press(button);
    await act(async () => answer());
    return button;
  };

  it.each(["tree", "network"])("opens the %s and not the list", async (view) => {
    const button = await chooseEarly(`early-${view}`, view);
    await waitFor(() => expect(find("graph-loading")).toBeNull());
    await waitFor(() => (view === "tree" ? expect(boxes().length).toBeGreaterThan(3) : expect(find("graph-webgl-canvas")).not.toBeNull()));
    expect(find("graph-outline")).toBeNull();
    expect(find("graph-preset-outline")).not.toBeNull();
    expect(button.parentElement!.style.zIndex).toBe("");
  });
});

describe("a drawing of a large ontology", () => {
  it("writes a long name in two lines", async () => {
    server.options.labels![iri("c0025")] = "apoptotic process involved in blood vessel morphogenesis";
    await start("long-names");
    await pick("c0005");
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxOf("c0025")).toBeTruthy());
    const lines = () => [...boxOf("c0025")!.querySelectorAll(".node-label-text tspan")].map((line) => line.textContent!);
    await waitFor(() => expect(lines().length).toBe(2));
    expect(lines().join(" ")).toMatch(/^apoptotic process involved in blood/);
    expect(boxOf("c0005")!.querySelector(".node-label-text")!.textContent).toBe("c0005");
  });

  it("says once that a fitted picture is not everything", async () => {
    await start("fitted");
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes().length).toBeGreaterThan(3));
    await toolbar("Fit to Screen");
    expect(message()).toContain(`This picture has ${boxes().length - 1} of the 2,402 classes.`);
    await press(container.querySelector<HTMLElement>('button[aria-label="Close message"]'));
    await toolbar("Fit to Screen");
    expect(message()).toBe("");
  });

  it("leaves the question of Expand All open when the picture is fitted meanwhile", async () => {
    await start("fitted-while-asking");
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes().length).toBeGreaterThan(3));
    await toolbar("Expand All");
    await toolbar("Fit to Screen");
    expect(buttonNamed("Draw up to 500 more")).toBeTruthy();
  });

  it("gives all classes back when the minus button is pressed a second time", async () => {
    await start("minus-twice");
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxes().length).toBeGreaterThan(3));
    await toolbar("Expand All");
    for (const atLeast of [20, 100]) {
      await press(buttonNamed("Draw up to 500 more"));
      await waitFor(() => expect(boxes().length).toBeGreaterThan(atLeast));
    }
    await pass(300);
    const before = boxes().map((box) => box.dataset.graphNodeId).sort();
    await toolbar("Collapse All");
    await waitFor(() => expect(boxes().length).toBeLessThan(before.length));
    expect(container.textContent).toContain("Press the minus button again to get the others back.");
    await toolbar("Collapse All");
    await waitFor(() => expect(boxes().map((box) => box.dataset.graphNodeId).sort()).toEqual(before));
  });

  it("stays at the chosen class, in a readable size, when more classes are drawn", async () => {
    const zoom = () => Number(/([\d.]+)x/.exec(find("graph-stats")!.textContent!)![1]);
    vi.spyOn(SVGElement.prototype as any, "clientWidth", "get").mockReturnValue(1200);
    vi.spyOn(SVGElement.prototype as any, "clientHeight", "get").mockReturnValue(560);
    vi.spyOn(SVGElement.prototype as any, "getBBox").mockReturnValue({ x: 0, y: 0, width: 20_000, height: 900 });
    await start("stay-readable");
    await pick("c0005");
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(boxOf("c0025")).toBeTruthy());
    await pass(3000);
    expect(zoom()).toBeGreaterThanOrEqual(0.8);
    await toolbar("Expand All");
    const before = boxes().length;
    await press(buttonNamed("Draw up to 500 more"));
    await waitFor(() => expect(boxes().length).toBeGreaterThan(before + 30));
    await pass(1200);
    expect(zoom()).toBeGreaterThanOrEqual(0.8);
  });

  it.each([
    { total: null, button: "Draw all 2,402 here", added: 2300 },
    { total: 51_986, button: "Draw up to 500 more", added: 30 }
  ])("leaves the focus after “$button”, so that the classes can be seen", async ({ total, button, added }) => {
    pretend.total = total;
    await start(`focus-more-${added}`, true);
    await pick("c0005");
    await press(find("graph-preset-network"));
    await waitFor(() => expect(focus()).toContain("c0005"));
    await toolbar("Expand All");
    const before = stage.live.graph.order;
    await press(buttonNamed(button));
    await waitFor(() => expect(stage.live.graph.order).toBeGreaterThan(before + added));
    await waitFor(() => expect(focus()).toBe(""));
  });
});

describe("the map of the whole list", () => {
  it("closes when a searched name is looked up with Enter", async () => {
    await start("map");
    await toolbar("Fit to Screen");
    await waitFor(() => expect(find("graph-outline-fit")).not.toBeNull());
    const search = find("graph-outline-find") as HTMLInputElement;
    await type(search, "c1203");
    await waitFor(() => expect(container.textContent).toContain("1 found, press Enter"));
    await act(async () => { search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await waitFor(() => expect(find("graph-outline-fit")).toBeNull());
    await waitFor(() => expect(rowNamed("c1203")).toBeTruthy());
  });
});
