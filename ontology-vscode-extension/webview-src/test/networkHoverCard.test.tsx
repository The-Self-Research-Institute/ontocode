import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { NetworkHoverCard } from "../../../plugins/graph-view-plugin/src/renderers/NetworkHoverCard";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.restoreAllMocks());

it("shows only the buttons of the class under the pointer", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const container = document.createElement("div");
  const root = createRoot(container);
  const point = (id: string, relations: string[]) => act(async () => {
    root.render(
      <NetworkHoverCard
        info={{ id, label: id, type: "class", degree: 1 }} dark={false} renaming={null}
        onRenaming={() => undefined} onEnter={() => undefined} onLeave={() => undefined}
        actions={[...relations, "Entity"].map((label) => ({ testid: label === "Entity" ? "entity" : "related", label, title: label, onClick: () => undefined }))}
      />,
    );
  });
  const buttons = () => [...container.querySelectorAll("button")].map((button) => button.textContent);

  for (let i = 0; i < 5; i++) {
    await point(`a${i}`, ["homologous epitope of (1)", "part of (1)"]);
    await point(`b${i}`, ["part of (1)", "homologous epitope of (1)", "found in (2)"]);
  }
  expect(buttons()).toEqual(["part of (1)", "homologous epitope of (1)", "found in (2)", "Entity"]);
  await point("c", []);
  expect(buttons()).toEqual(["Entity"]);
  await act(async () => root.unmount());
});

it("puts the buttons that change the ontology on a line of their own", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const action = (label: string) => ({ testid: label, label, title: label, onClick: () => undefined });
  const show = (changes: Array<ReturnType<typeof action> | false>) => act(async () => {
    root.render(
      <NetworkHoverCard
        info={{ id: "a", label: "a", type: "class", degree: 1 }} dark={false} renaming={null}
        onRenaming={() => undefined} onEnter={() => undefined} onLeave={() => undefined} actions={[action("Focus"), false]} changes={changes}
      />,
    );
  });

  await show([action("Rename"), false, action("Delete")]);
  expect(container.textContent).toMatch(/Focus.*Change:.*Rename.*Delete/);
  expect(container.querySelector('[data-testid="Focus"]')!.parentElement).not.toBe(container.querySelector('[data-testid="Rename"]')!.parentElement);
  await show([false, false]);
  expect(container.textContent).not.toContain("Change:");
  await act(async () => root.unmount());
});

it("keeps the keyboard on a button whose text changes when it is pressed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const show = (shown: number) => act(async () => {
    root.render(
      <NetworkHoverCard
        info={{ id: "a", label: "a", type: "class", degree: 1 }} dark={false} renaming={null}
        onRenaming={() => undefined} onEnter={() => undefined} onLeave={() => undefined}
        actions={[{ testid: "more", label: `Load 20 more (${shown} of 90)`, title: "more", onClick: () => undefined }]}
      />,
    );
  });

  await show(20);
  container.querySelector("button")!.focus();
  await show(40);
  expect(document.activeElement?.textContent).toBe("Load 20 more (40 of 90)");
  await act(async () => root.unmount());
  container.remove();
});

it("moves out of the way when it would cover its own class", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(280);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(110);
  const at: Record<string, { x: number; y: number; size: number }> = { low: { x: 120, y: 400, size: 8 }, high: { x: 120, y: 100, size: 8 } };
  const listeners = new Set<() => void>();
  const renderer = {
    getNodeDisplayData: (id: string) => at[id], framedGraphToViewport: ({ x, y }: { x: number; y: number }) => ({ x, y }), scaleSize: (size: number) => size,
    getDimensions: () => ({ width: 360, height: 457 }), on: (_: string, run: () => void) => listeners.add(run), off: (_: string, run: () => void) => listeners.delete(run),
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  const point = (id: string) => act(async () => {
    root.render(
      <NetworkHoverCard
        info={{ id, label: id, type: "class", degree: 1 }} renderer={renderer as any} dark={false} renaming={null}
        onRenaming={() => undefined} onEnter={() => undefined} onLeave={() => undefined} actions={[]}
      />,
    );
  });
  const place = () => { const { top, bottom } = (container.firstElementChild as HTMLElement).style; return { top, bottom }; };

  await point("high");
  expect(place()).toEqual({ top: "", bottom: "10px" });
  await point("low");
  expect(place()).toEqual({ top: "90px", bottom: "" });
  at.low.y = 300;
  await act(async () => listeners.forEach((run) => run()));
  expect(place()).toEqual({ top: "90px", bottom: "" });
  const message = document.body.appendChild(document.createElement("div"));
  message.setAttribute("data-above-card", "");
  message.getBoundingClientRect = () => new DOMRect(16, 60, 300, 50);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(container);
  await act(async () => listeners.forEach((run) => run()));
  expect(place()).toEqual({ top: "118px", bottom: "" });
  message.getBoundingClientRect = () => new DOMRect(16, 60, 300, 70);
  await point("low");
  expect(place()).toEqual({ top: "138px", bottom: "" });
  message.remove();
  await point("high");
  expect(place()).toEqual({ top: "", bottom: "10px" });
  await act(async () => root.unmount());
  expect(listeners.size).toBe(0);
});
