import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/apiClient", () => ({ default: { get: vi.fn().mockResolvedValue({ data: { annotations: [] } }), post: vi.fn(), delete: vi.fn() } }));

import AssertionRow from "../components/details/AssertionRow";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function show(props: Partial<React.ComponentProps<typeof AssertionRow>> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(<AssertionRow className="row" label="hasTopping" projectId="p" {...props}>content</AssertionRow>);
  });
  const find = (name: string) => host!.querySelector(`[aria-label^="${name}"]`) as HTMLButtonElement | null;
  return { find };
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("assertion row buttons", () => {
  it("shows every button the row can use without hovering", () => {
    const { find } = show({
      copyIri: "http://x#a",
      explain: { entailmentType: "CLASS_ASSERTION", subjectIri: "i", targetIri: "c" },
      axiom: { projectId: "p", entityIri: "i", relatedIri: "c", sectionName: "ClassAssertion" },
      onEdit: vi.fn(),
      onDelete: vi.fn(),
    });
    expect(find("Explanation")).not.toBeNull();
    expect(find("Axiom annotations")).not.toBeNull();
    expect(find("Edit")).not.toBeNull();
    expect(find("Remove")).not.toBeNull();
  });

  it("leaves out buttons the row cannot use", () => {
    const { find } = show({ explain: null, axiom: null });
    expect(find("Explanation")).toBeNull();
    expect(find("Axiom annotations")).toBeNull();
    expect(find("Edit")).toBeNull();
    expect(find("Remove")).toBeNull();
  });

  it("runs edit and delete for an editor", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const { find } = show({ onEdit, onDelete });
    act(() => find("Edit")!.click());
    act(() => find("Remove")!.click());
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("sends a view-only user to the upgrade notice instead of changing anything", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onViewOnlyAction = vi.fn();
    const { find } = show({ onEdit, onDelete, isViewOnly: true, onViewOnlyAction });
    act(() => find("Edit")!.click());
    act(() => find("Remove")!.click());
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onViewOnlyAction).toHaveBeenCalledTimes(2);
  });

  it("opens the annotation panel from the @ button", async () => {
    const { find } = show({ axiom: { projectId: "p", entityIri: "i", relatedIri: "c", sectionName: "ClassAssertion" } });
    await act(async () => find("Axiom annotations")!.click());
    expect(host!.textContent).toContain("Annotations for hasTopping");
  });
});
