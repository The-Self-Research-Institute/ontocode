import { act } from "react";
import { describe, expect, it } from "vitest";
import { buttonNamed, choose, container, find, outlineIsOpen, press, pretend, rowNamed, sent, server, show, type, waitFor } from "./outlinePage";

const key = (element: Element, name: string) =>
  act(async () => { element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });
const click = (name: string, kind: string, detail: number) =>
  act(async () => { rowNamed(name).querySelector(".oc-name")!.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, detail })); });
const holdSaving = () => {
  let finish = () => {};
  pretend.saving = new Promise((done) => { finish = done; });
  return () => finish();
};

describe("changing classes in the Outline", () => {
  it("closes the class of the first click although the list moved before the second", async () => {
    await show({}, "moving-list");
    await outlineIsOpen();
    await click("c0001", "click", 1);
    await click("c0005", "click", 2);
    await click("c0005", "dblclick", 2);

    await waitFor(() => expect(rowNamed("c0005")).toBeUndefined());
    expect(rowNamed("c0001").getAttribute("aria-selected")).toBe("true");
  });

  it("says that it is still saving when that takes long", async () => {
    await show({}, "slow-saving");
    await outlineIsOpen();
    const finish = holdSaving();
    await choose(server.rows[3].label, "Rename… (F2)");
    const input = container.querySelector<HTMLInputElement>("input.oc-rename, .oc-rename input")!;
    await type(input, "Slow");
    await key(input, "Enter");
    expect(find("graph-message")).toBeNull();

    await act(async () => { await new Promise((done) => setTimeout(done, 1700)); });
    expect(find("graph-message")!.textContent).toContain("Saving…");
    expect(find("graph-message")!.querySelector("button")).toBeNull();
    finish();
    await waitFor(() => expect(find("graph-message")!.textContent).toContain('Renamed to "Slow"'));
  }, 15_000);

  it("asks before it deletes a class, closes with Escape and shows that it is deleting", async () => {
    const name = server.rows[4].label;
    await show({}, "asks-first");
    await outlineIsOpen();
    await choose(name, "Delete… (Del)");
    await waitFor(() => expect(find("graph-class-dialog")).not.toBeNull());
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(find("graph-class-dialog")!.textContent).toContain("Undo may not be able to bring a deleted class back.");
    await key(document.activeElement!, "Escape");
    expect(find("graph-class-dialog")).toBeNull();
    expect(sent).toEqual([]);

    await choose(name, "Delete… (Del)");
    await waitFor(() => expect(find("graph-class-dialog")).not.toBeNull());
    const finish = holdSaving();
    await press(buttonNamed("Delete Class"));
    expect(buttonNamed("Deleting…")!.hasAttribute("disabled")).toBe(true);
    await key(find("graph-class-dialog")!, "Escape");
    expect(find("graph-class-dialog")).not.toBeNull();
    finish();
    await waitFor(() => expect(find("graph-class-dialog")).toBeNull());
    expect(sent).toEqual([{ type: "deleteClass", iri: server.rows[4].id }]);
  }, 15_000);
});
