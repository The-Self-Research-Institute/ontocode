import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
vi.mock("../services/apiClient", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    put: (...args: unknown[]) => put(...args),
  },
}));
vi.mock("../utils/draftScope", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/draftScope")>()),
  draftBodyFields: () => ({ draft: "true", userId: "u1" }),
}));

import HealthReport from "../components/healthReport/HealthReport";
import { readShapes, saveShapes, SHAPES_MAX_CHARS, SHAPES_PROPERTY } from "../services/healthShapesService";
import { emitCommittedChange, subscribeCommittedChange, type CommittedChange } from "../utils/committedChange";
import { announceOntologyHeaderWrite } from "../utils/ontologyHeaderWrite";
import { apiError, notFound, page } from "./healthReportFixtures";

const ANNOTATIONS = "/api/ontology/metadata/p1/annotations";
const OLD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n<urn:a> a sh:NodeShape .";
const NEW = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n<urn:b> a sh:NodeShape .";

const shapes = (...values: string[]) => ({
  success: true,
  data: [{ propertyIri: "http://www.w3.org/2000/01/rdf-schema#comment", value: "note" }, ...values.map((value) => ({ propertyIri: SHAPES_PROPERTY, value }))],
});

function annotationsSequence(...responses: unknown[]) {
  let call = 0;
  get.mockImplementation((url: string) => {
    if (url.startsWith(ANNOTATIONS)) {
      const next = responses[Math.min(call, responses.length - 1)];
      call += 1;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    }
    if (url === "/api/ontology/p1/health-report/latest") {
      return Promise.resolve(page());
    }
    return Promise.reject(notFound());
  });
}

let root: Root;
let host: HTMLDivElement;
const wait = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const panel = () => document.querySelector<HTMLElement>("#health-report-panel")!;
const dialog = () => document.querySelector<HTMLElement>("[role=\"dialog\"][aria-label^=\"Shape rules\"]") ?? panel();
const byText = (el: ParentNode, text: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
const setText = (area: HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, value);
  area.dispatchEvent(new Event("input", { bubbles: true }));
};

async function openShapes(props: Partial<React.ComponentProps<typeof HealthReport>> = {}) {
  await act(async () => root.render(
    <HealthReport projectId="p1" ready draftMode={false} canEdit userId="u1" onOpenEntity={() => undefined} onOpenImports={() => undefined} {...props} />,
  ));
  await wait();
  await act(async () => host.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")!.click());
  await wait();
  const opener = Array.from(panel().querySelectorAll("button")).find((b) => b.textContent?.includes("rules") && b.getAttribute("aria-haspopup") === "dialog")!;
  await act(async () => opener.click());
  await wait();
  const ruleText = Array.from(dialog().querySelectorAll("[role=\"tab\"]")).find((t) => t.textContent === "Rule text") as HTMLButtonElement;
  await act(async () => ruleText.click());
  await wait();
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  get.mockReset();
  post.mockReset();
  put.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("shape rules service", () => {
  it("reads only the shape-rule values, from the draft when asked", async () => {
    annotationsSequence(shapes(OLD));
    expect(await readShapes("p1", false)).toEqual([OLD]);
    expect(await readShapes("p1", true)).toEqual([OLD]);
    expect(get).toHaveBeenLastCalledWith(`${ANNOTATIONS}?draft=true`);
  });

  it("replaces the one existing text and checks it landed", async () => {
    annotationsSequence(shapes(OLD), shapes(NEW));
    put.mockResolvedValue({ success: true });
    await saveShapes("p1", false, OLD, NEW);
    expect(put).toHaveBeenCalledWith(ANNOTATIONS, { propertyIri: SHAPES_PROPERTY, oldValue: OLD, newValue: NEW });
    expect(post).not.toHaveBeenCalled();
  });

  it("creates the first text, with draft fields on My draft", async () => {
    annotationsSequence(shapes(), shapes(NEW));
    post.mockResolvedValue({ success: true });
    await saveShapes("p1", true, null, NEW);
    expect(post).toHaveBeenCalledWith(`${ANNOTATIONS}?draft=true`, { propertyIri: SHAPES_PROPERTY, value: NEW, draft: "true", userId: "u1" });
  });

  it("refuses to write when the text changed since it was opened", async () => {
    annotationsSequence(shapes("someone else's rules"));
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "STALE" });
    annotationsSequence(shapes(NEW));
    await expect(saveShapes("p1", false, null, NEW)).rejects.toMatchObject({ kind: "STALE" });
    expect(put).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("treats a still-loading ontology as not ready, never as no rules", async () => {
    const warming = { success: true, warming: true, owlapiReady: false, data: [] };
    annotationsSequence(warming);
    await expect(readShapes("p1", false)).rejects.toMatchObject({ kind: "LOADING" });
    await expect(saveShapes("p1", false, null, NEW)).rejects.toMatchObject({ kind: "LOADING" });
    expect(post).not.toHaveBeenCalled();
  });

  it("does not claim success when the server changed nothing", async () => {
    annotationsSequence(shapes(OLD), shapes(OLD));
    put.mockResolvedValue({ success: true });
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "STALE" });
  });

  it("names refusals, busy servers and failures", async () => {
    annotationsSequence(shapes(OLD));
    put.mockResolvedValue({ success: false, error: "boom" });
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "FAILED" });
    put.mockRejectedValue(apiError(403));
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "NO_ACCESS" });
    put.mockRejectedValue(apiError(429));
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "BUSY" });
    put.mockRejectedValue(apiError(409));
    await expect(saveShapes("p1", false, OLD, NEW)).rejects.toMatchObject({ kind: "STALE" });
    annotationsSequence(shapes());
    post.mockRejectedValue(apiError(409));
    await expect(saveShapes("p1", false, null, NEW)).rejects.toMatchObject({ kind: "STALE" });
  });

  it("carries the server's reason when the rules cannot be read", async () => {
    const reason = "The shape rules are not valid Turtle: Unexpected end of file";
    annotationsSequence(shapes(OLD));
    put.mockRejectedValue(apiError(422, { success: false, error: "SHAPES_INVALID", message: reason }));
    await expect(saveShapes("p1", false, OLD, "x")).rejects.toMatchObject({ kind: "INVALID", detail: reason });
    annotationsSequence(shapes());
    post.mockRejectedValue(apiError(422, { success: false, error: "SHAPES_INVALID" }));
    await expect(saveShapes("p1", false, null, "x")).rejects.toMatchObject({ kind: "INVALID", detail: undefined });
  });
});

describe("shape rules in the Health panel", () => {
  it("edits, saves, marks the report out of date and offers Check again", async () => {
    annotationsSequence(shapes(OLD), shapes(OLD), shapes(NEW));
    put.mockImplementation((url: string) => Promise.resolve(announceOntologyHeaderWrite(url, { success: true })));
    post.mockResolvedValue(page({ reportId: "r2" }));
    const changes: CommittedChange[] = [];
    const off = subscribeCommittedChange((change) => changes.push(change));
    const onShapesSaved = vi.fn();
    await openShapes({ onShapesSaved });
    expect(dialog().textContent).toContain("<urn:a> a sh:NodeShape");
    await act(async () => byText(dialog(), "Edit shape rules")!.click());
    setText(dialog().querySelector("textarea")!, NEW);
    await wait();
    await act(async () => byText(dialog(), "Save shape rules")!.click());
    await wait();
    off();
    expect(put).toHaveBeenCalledTimes(1);
    expect(dialog().textContent).toContain("Shape rules saved. Check again to see the results.");
    expect(changes).toEqual([expect.objectContaining({ projectId: "p1", direction: "APPLY", draft: false, opTypes: ["ontologyHeader"] })]);
    expect(onShapesSaved).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Health · out of date");
    await act(async () => byText(dialog(), "Check again")!.click());
    expect(post).toHaveBeenCalledWith("/api/ontology/p1/health-report", { retryFailed: true });
  });

  it("keeps the text and shows the server's reason when the rules cannot be read", async () => {
    const reason = "The shape rules are not valid Turtle: Unexpected end of file";
    annotationsSequence(shapes(OLD), shapes(OLD));
    put.mockRejectedValue(apiError(422, { success: false, error: "SHAPES_INVALID", message: reason }));
    const changes: CommittedChange[] = [];
    const off = subscribeCommittedChange((change) => changes.push(change));
    const onShapesSaved = vi.fn();
    await openShapes({ onShapesSaved });
    await act(async () => byText(dialog(), "Edit shape rules")!.click());
    setText(dialog().querySelector("textarea")!, "ex:S a sh:NodeShape ; sh:property [");
    await wait();
    await act(async () => byText(dialog(), "Save shape rules")!.click());
    await wait();
    off();
    expect(dialog().querySelector("[role='alert']")?.textContent).toBe(reason);
    expect(dialog().querySelector("textarea")!.value).toBe("ex:S a sh:NodeShape ; sh:property [");
    expect(dialog().textContent).not.toContain("Shape rules saved");
    expect(changes).toEqual([]);
    expect(onShapesSaved).not.toHaveBeenCalled();
    expect(byText(dialog(), "Save shape rules")).toBeDefined();
  });

  it("falls back to a plain sentence when the server gives no reason", async () => {
    annotationsSequence(shapes(OLD), shapes(OLD));
    put.mockRejectedValue(apiError(422, { success: false, error: "SHAPES_INVALID" }));
    await openShapes();
    await act(async () => byText(dialog(), "Edit shape rules")!.click());
    setText(dialog().querySelector("textarea")!, "broken");
    await wait();
    await act(async () => byText(dialog(), "Save shape rules")!.click());
    await wait();
    expect(dialog().querySelector("[role='alert']")?.textContent)
      .toBe("These shape rules can't be saved because they can't be read. Your text is still here.");
  });

  it("keeps the text and explains a stale save", async () => {
    annotationsSequence(shapes(OLD), shapes("changed elsewhere"));
    await openShapes();
    await act(async () => byText(dialog(), "Edit shape rules")!.click());
    setText(dialog().querySelector("textarea")!, NEW);
    await wait();
    await act(async () => byText(dialog(), "Save shape rules")!.click());
    await wait();
    expect(dialog().textContent).toContain("The shape rules changed since you opened them. Reload them and try again.");
    expect(dialog().querySelector("textarea")!.value).toBe(NEW);
    expect(byText(dialog(), "Reload")).toBeDefined();
    expect(put).not.toHaveBeenCalled();
  });

  it("shows the restored text after Undo", async () => {
    annotationsSequence(shapes(NEW), shapes(OLD));
    await openShapes();
    expect(dialog().textContent).toContain("<urn:b> a sh:NodeShape");
    await act(async () => { emitCommittedChange({ projectId: "p1", direction: "UNDO", opId: "undo-1", draft: false }); });
    await wait();
    expect(dialog().textContent).toContain("<urn:a> a sh:NodeShape");
    expect(dialog().textContent).not.toContain("<urn:b> a sh:NodeShape");
  });

  it("still catches a stale save when Undo lands while editing", async () => {
    annotationsSequence(shapes(NEW), shapes(OLD));
    await openShapes();
    await act(async () => byText(dialog(), "Edit shape rules")!.click());
    setText(dialog().querySelector("textarea")!, "edited");
    await act(async () => { emitCommittedChange({ projectId: "p1", direction: "UNDO", opId: "undo-2", draft: false }); });
    await wait();
    await act(async () => byText(dialog(), "Save shape rules")!.click());
    await wait();
    expect(put).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain("The shape rules changed since you opened them.");
    expect(dialog().querySelector("textarea")!.value).toBe("edited");
  });

  it("shows the text read-only to people who cannot edit", async () => {
    annotationsSequence(shapes(OLD));
    await openShapes({ canEdit: false });
    expect(dialog().textContent).toContain("<urn:a> a sh:NodeShape");
    expect(byText(dialog(), "Edit shape rules")).toBeUndefined();
  });

  it("opens the shape rules in their own dialog and closes it with Escape", async () => {
    annotationsSequence(shapes(OLD));
    await openShapes();
    expect(document.querySelector("[role=\"dialog\"][aria-label=\"Shape rules\"]")).not.toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector("[role=\"dialog\"][aria-label=\"Shape rules\"]")).toBeNull();
    expect(panel()).not.toBeNull();
  });

  it("offers View and edit to people who can edit and View only to those who cannot", async () => {
    annotationsSequence(shapes(OLD));
    await openShapes();
    await act(async () => document.querySelector<HTMLButtonElement>("button[aria-label=\"Close shape rules\"]")!.click());
    expect(byText(panel(), "View and edit rules")).toBeDefined();
    act(() => root.unmount());
    root = createRoot(host);
    annotationsSequence(shapes(OLD));
    await openShapes({ canEdit: false });
    await act(async () => document.querySelector<HTMLButtonElement>("button[aria-label=\"Close shape rules\"]")!.click());
    expect(byText(panel(), "View rules")).toBeDefined();
    expect(byText(panel(), "View and edit rules")).toBeUndefined();
  });

  it("offers Add when there are no rules and blocks text over the limit", async () => {
    annotationsSequence(shapes());
    await openShapes();
    expect(dialog().textContent).toContain("No shape rules yet.");
    await act(async () => byText(dialog(), "Add shape rules")!.click());
    setText(dialog().querySelector("textarea")!, "x".repeat(SHAPES_MAX_CHARS + 1));
    await wait();
    expect(byText(dialog(), "Save shape rules")!.disabled).toBe(true);
    expect(dialog().textContent).toContain("Shorten the rules before saving.");
  });

  it("refuses to edit when there is more than one text", async () => {
    annotationsSequence(shapes(OLD, NEW));
    await openShapes();
    expect(dialog().textContent).toContain("This project has 2 shape-rule texts. The check needs exactly one.");
    expect(byText(dialog(), "Edit shape rules")).toBeUndefined();
  });

  it("asks to wait while the ontology loads, then reads it on Try again", async () => {
    annotationsSequence({ success: true, warming: true, data: [] }, shapes(OLD));
    await openShapes();
    expect(dialog().textContent).toContain("The ontology is still loading. Try again in a moment.");
    expect(byText(dialog(), "Add shape rules")).toBeUndefined();
    await act(async () => byText(dialog(), "Try again")!.click());
    await wait();
    expect(dialog().textContent).toContain("<urn:a> a sh:NodeShape");
  });

  it("explains when the rules cannot be read", async () => {
    annotationsSequence(apiError(403));
    await openShapes();
    expect(dialog().textContent).toContain("You don't have access to this project's shape rules.");
  });
});
