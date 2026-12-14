import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isHeaderWrite, useUnsavedOnHeaderWrite } from "../hooks/useUnsavedOnHeaderWrite";
import { announceMutationApplied, emitCommittedChange } from "../utils/committedChange";
import { announceOntologyHeaderWrite } from "../utils/ontologyHeaderWrite";
import { renderHook } from "./hookHarness";

describe("useUnsavedOnHeaderWrite", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(projectId: string | undefined) {
    const markUnsaved = vi.fn();
    const hook = renderHook(
      (props: { id: string | undefined }) => useUnsavedOnHeaderWrite(props.id, markUnsaved),
      { id: projectId },
    );
    return { markUnsaved, hook };
  }

  function settle() {
    act(() => {
      vi.advanceTimersByTime(400);
    });
  }

  it("marks the project unsaved after a shape-rules style header write", () => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/p1/annotations", { success: true });
    });
    settle();
    expect(markUnsaved).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it.each(["annotations", "imports", "prefixes", "gci"])("also marks unsaved for a %s write", (part) => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      announceOntologyHeaderWrite(`/api/ontology/metadata/p1/${part}`, null);
    });
    settle();
    expect(markUnsaved).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("merges a quick burst of header writes into one mark", () => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/p1/annotations", null);
      announceOntologyHeaderWrite("/api/ontology/metadata/p1/annotations", null);
    });
    settle();
    expect(markUnsaved).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("ignores other kinds of change", () => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      announceMutationApplied("p1", [{ type: "createClass", iri: "urn:a" }], "cs-1", false);
    });
    settle();
    expect(markUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("ignores undo and redo of a header write", () => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      emitCommittedChange({ projectId: "p1", direction: "UNDO", opTypes: ["ontologyHeader"], draft: false });
      emitCommittedChange({ projectId: "p1", direction: "REDO", opTypes: ["ontologyHeader"], draft: false });
    });
    settle();
    expect(markUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("ignores a header write in another project", () => {
    const { markUnsaved, hook } = setup("p1");
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/other/annotations", null);
    });
    settle();
    expect(markUnsaved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("does nothing before a project is open and stops after unmount", () => {
    const none = setup(undefined);
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/p1/annotations", null);
    });
    settle();
    expect(none.markUnsaved).not.toHaveBeenCalled();
    none.hook.unmount();

    const open = setup("p2");
    open.hook.unmount();
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/p2/annotations", null);
    });
    settle();
    expect(open.markUnsaved).not.toHaveBeenCalled();
  });

  it("uses the latest markUnsaved callback", () => {
    const first = vi.fn();
    const second = vi.fn();
    const hook = renderHook((props: { cb: () => void }) => useUnsavedOnHeaderWrite("p1", props.cb), { cb: first });
    hook.rerender({ cb: second });
    act(() => {
      announceOntologyHeaderWrite("/api/ontology/metadata/p1/annotations", null);
    });
    settle();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("isHeaderWrite is true only for applied header changes", () => {
    const base = { opId: "1", projectId: "p1", entityIRIs: [], at: 0, draft: false };
    expect(isHeaderWrite({ ...base, direction: "APPLY", opTypes: ["ontologyHeader"] })).toBe(true);
    expect(isHeaderWrite({ ...base, direction: "APPLY", opTypes: ["createClass"] })).toBe(false);
    expect(isHeaderWrite({ ...base, direction: "UNDO", opTypes: ["ontologyHeader"] })).toBe(false);
  });
});
