import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EntityHierarchy from "../components/EntityHierarchy";
import type { SelectableItem } from "../types";

vi.mock("../custom-hook/useAuth", () => ({ useAuth: () => ({ user: { userId: "u1", username: "tester", email: "t@example.org" } }) }));

vi.mock("../contexts/CollaborationContext", () => ({
  useCollaboration: () => ({
    state: { locks: new Map(), activeUsers: new Map(), currentProjectId: null },
    publishCursor: () => undefined,
    requestLock: () => undefined,
    releaseLock: () => undefined,
  }),
}));


const SHARED = "http://example.org/shared";

function multiParentTree(parents: number) {
  return Array.from({ length: parents }, (_, i) => ({
    id: `http://example.org/parent${i}`,
    label: `Parent ${i}`,
    hasChildren: true,
    children: [{ id: SHARED, label: "Shared child", hasChildren: false }],
  }));
}

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("class tree with a class that has several parents", () => {
  it("renders every row of the window without React duplicate key warnings", () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { errors.push(args.map(String).join(" ")); });
    const data: any[] = multiParentTree(150);
    act(() => {
      root.render(
        <EntityHierarchy
          entitiesTab="Classes"
          filteredData={data}
          selectedItem={null}
          expandedNodes={data.map((n) => n.id)}
          searchQuery=""
          onSearchQueryChange={() => undefined}
          onSelectItem={() => undefined}
          onToggleNode={() => undefined}
          onAddItem={() => undefined}
          onDeleteItem={() => undefined}
          viewMode="asserted"
        />,
      );
    });
    const duplicateKeyWarnings = errors.filter((e) => /same key|unique "key"/i.test(e));
    expect(duplicateKeyWarnings).toEqual([]);
    expect(host.textContent).toContain("Shared child");
    expect(host.textContent?.match(/Shared child/g)?.length).toBeGreaterThan(1);
  });
});

describe("opening entity details", () => {
  it.each(["Classes", "ObjectProperties", "DataProperties", "AnnotationProperties", "Datatypes", "Individuals"])(
    "opens a %s row without opening details when expanding its branch",
    (entitiesTab) => {
      const item = { id: SHARED, label: "Selected entity", hasChildren: true } as SelectableItem;
      const openDetails = vi.fn();
      const toggle = vi.fn();
      act(() => root.render(
        <EntityHierarchy
          entitiesTab={entitiesTab}
          filteredData={[item]}
          selectedItem={null}
          expandedNodes={[]}
          searchQuery=""
          onSearchQueryChange={() => undefined}
          onSelectItem={() => undefined}
          onOpenItemDetails={openDetails}
          onToggleNode={toggle}
          onAddItem={() => undefined}
          onDeleteItem={() => undefined}
          viewMode="asserted"
        />,
      ));

      const row = host.querySelector<HTMLDivElement>("[data-class-id]")!;
      const expander = row.querySelector<HTMLButtonElement>("button");
      if (expander) {
        act(() => expander.click());
        expect(toggle).toHaveBeenCalledWith(SHARED);
        expect(openDetails).not.toHaveBeenCalled();
      }
      act(() => row.click());
      expect(openDetails).toHaveBeenCalledExactlyOnceWith(item);
    },
  );
});

describe("renaming in the class tree", () => {
  it("hands over the name that was on the row together with the new one", () => {
    const renamed: string[][] = [];
    act(() => {
      root.render(
        <EntityHierarchy
          entitiesTab="Classes"
          filteredData={[{ id: SHARED, label: "Coeur" }] as any[]}
          selectedItem={null}
          expandedNodes={[]}
          searchQuery=""
          onSearchQueryChange={() => undefined}
          onSelectItem={() => undefined}
          onToggleNode={() => undefined}
          onAddItem={() => undefined}
          onDeleteItem={() => undefined}
          onRenameItem={(...sent) => { renamed.push(sent); }}
          viewMode="asserted"
        />,
      );
    });
    const name = [...host.querySelectorAll("span")].find((span) => span.textContent === "Coeur")!;
    act(() => { name.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    const input = [...host.querySelectorAll("input")].find((field) => field.value === "Coeur")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Coeur entier");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(renamed).toEqual([[SHARED, "Coeur entier", "Coeur"]]);
  });
});
