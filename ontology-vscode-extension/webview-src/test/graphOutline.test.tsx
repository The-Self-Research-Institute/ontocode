import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { buttonNamed, choose, container, find, iri, outlineIsOpen, parents, press, pretend, requests, rowNamed, sent, server, show, type, waitFor } from "./outlinePage";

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
    pretend.offersOutline = false;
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
    pretend.offersOutline = false;
    requests.length = 0;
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
    pretend.saving = new Promise((done) => { finish = done; });
    await rename("First");
    await waitFor(() => expect(sent).toHaveLength(1));
    await rename("Second");
    finish();
    pretend.saving = null;
    await waitFor(() => expect(sent.map((op) => [op.oldValue, op.label])).toEqual([[label, "First"], ["First", "Second"]]));
    expect(sent[1].iri).toBe(id);
  }, 15_000);

  it("explains itself once, and again whenever the question mark is pressed", async () => {
    await show({}, "tip-first");
    await outlineIsOpen();
    expect(find("graph-outline-tip")!.textContent).toContain("This list has everything: all 2,402 entries of this file, called classes");
    await press(buttonNamed("Got it"));
    expect(find("graph-outline-tip")).toBeNull();

    await show({}, "tip-second");
    await outlineIsOpen();
    expect(find("graph-outline-tip")).toBeNull();
    await press(find("graph-outline-help-button"));
    expect(find("graph-outline-help")!.textContent).toContain("Click its blue dot");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(find("graph-outline-help")).toBeNull();
  });

  it("does not promise everything when classes are left out", async () => {
    server.options.declared = 90_000;
    await show({}, "tip-incomplete");
    await outlineIsOpen();
    expect(find("graph-outline-tip")!.textContent).toContain("This list shows 2,402 of the 90,000 entries of this file");
    expect(container.textContent).toContain("87,598 of its 90,000 classes cannot be shown here");
  });

  it("says what is retired in proper words and whether a name was copied", async () => {
    server.change(parents, { ...server.options, retired: [iri("c2000")] });
    await show({}, "copied");
    await outlineIsOpen();
    expect(rowNamed("Thing").textContent).toContain("1 of them is retired");

    const copied: string[] = [];
    vi.stubGlobal("navigator", { clipboard: { writeText: async (text: string) => { copied.push(text); } } });
    const name = server.rows[3].label;
    await choose(name, "Copy name");
    await waitFor(() => expect(find("graph-outline-said")!.textContent).toBe("Copied."));
    vi.stubGlobal("navigator", {});
    await choose(name, "Copy web address (IRI)");
    await waitFor(() => expect(find("graph-outline-said")!.textContent).toContain("Nothing was copied."));
    expect(copied).toEqual([name]);
  });

  it("leads back to the beginning of the list", async () => {
    await show({}, "to-the-top");
    await outlineIsOpen();
    const place = () => find("graph-outline-place")!.textContent;
    const scroller = find("graph-outline-scroll")!;
    expect(buttonNamed("↑ Top")).toBeUndefined();
    await act(async () => { scroller.scrollTop = 900 * 28; scroller.dispatchEvent(new Event("scroll")); });
    await waitFor(() => expect(place()).toMatch(/^Rows 901–/));
    await press(buttonNamed("↑ Top"));
    await waitFor(() => expect(place()).toMatch(/^Rows 1–/));
    expect(scroller.scrollTop).toBe(0);
    expect(buttonNamed("↑ Top")).toBeUndefined();
  });

  it("only speaks of adding and deleting to somebody who may do it", async () => {
    await show({ permissions: { canEdit: false, viewOnly: true } }, "help-view-only");
    await outlineIsOpen();
    await press(buttonNamed("How to use it"));
    expect(find("graph-outline-help")!.textContent).not.toContain("delete");
    expect(find("graph-outline-tip")).toBeNull();
  });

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

  it("takes the class that was just searched along when the view is changed at once", async () => {
    await show({}, "searched");
    await outlineIsOpen();
    const box = find("graph-outline-find") as HTMLInputElement;
    await type(box, "c2001");
    await act(async () => { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
    await waitFor(() => expect(rowNamed("c2001")?.getAttribute("aria-selected")).toBe("true"));
    await press(find("graph-preset-tree"));

    await waitFor(() => expect(find("graph-svg")!.textContent).toContain("c2001"));
  });

  it("selects the old search text and closes the search with Escape", async () => {
    await show({}, "search-panel");
    await outlineIsOpen();
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(find("graph-svg")!.querySelectorAll('[data-testid="graph-node"]').length).toBeGreaterThan(3));
    const button = container.querySelector<HTMLElement>('button[title^="Search" i]')!;
    const box = () => container.querySelector<HTMLInputElement>('input[aria-label="Search / filter nodes"]');
    button.focus();
    await press(button);
    await type(box()!, "c00");
    await press(button);
    expect(box()).toBeNull();
    button.focus();
    await press(button);
    expect([box()!.selectionStart, box()!.selectionEnd]).toEqual([0, 3]);
    await type(box()!, "c0");
    box()!.setSelectionRange(2, 2);
    await act(async () => { box()!.blur(); box()!.focus(); });
    expect([box()!.selectionStart, box()!.selectionEnd]).toEqual([2, 2]);
    await act(async () => { box()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("keeps the side panel closed when it is closed right after a class was chosen", async () => {
    const pause = () => act(async () => { await new Promise((done) => setTimeout(done, 500)); });
    await show({}, "side-panel");
    await outlineIsOpen();
    await press(rowNamed(server.rows[3].label));
    await pause();
    expect(find("graph-explorer-collapse")!.textContent).toBe("Back");
    await press(rowNamed(server.rows[6].label));
    await press(find("graph-explorer-collapse"));
    await pause();
    expect(find("graph-explorer-collapse")).toBeNull();
  });

  it("asks the reasoner only when its results are wanted, and again after an edit", async () => {
    const asked = () => requests.filter((request) => request.includes("/inferred-class-hierarchy")).length;
    const data = () => [...container.querySelectorAll("select")].find((select) => /inferred/i.test(select.title));
    const choose = async (view: string) => {
      if (!data()) { await press(find("graph-toolbar-overflow")); }
      const list = data()!;
      await act(async () => {
        list.value = view;
        list.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    const drawing = () => find("graph-svg")!.textContent;
    await show({}, "reasoner");
    await outlineIsOpen();
    await press(find("graph-preset-tree"));
    await waitFor(() => expect(find("graph-svg")!.querySelectorAll('[data-testid="graph-node"]').length).toBeGreaterThan(3));
    expect(asked()).toBe(0);
    await choose("inferred");
    await waitFor(() => expect(container.textContent).toContain("Run reasoner for inferred data"));
    expect(asked()).toBe(1);
    await choose("asserted");
    pretend.reasoned = [{ id: iri("c0000"), label: "c0000", children: [{ id: iri("found"), label: "reasoned" }] }];
    await choose("inferred");
    await waitFor(() => expect(drawing()).toContain("reasoned"));
    await choose("all");
    await choose("asserted");
    expect(asked()).toBe(2);

    window.dispatchEvent(new CustomEvent("ontology:mutated", { detail: {} }));
    await act(async () => { await new Promise((done) => setTimeout(done, 1500)); });
    expect(asked()).toBe(2);
    await choose("all");
    await waitFor(() => expect(asked()).toBe(3));
  }, 15_000);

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
