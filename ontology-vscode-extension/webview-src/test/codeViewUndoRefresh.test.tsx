import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAskAiCodeViewSync } from "../components/dashboard-parts/hooks/useAskAiCodeViewSync";
import { emitCommittedChange } from "../utils/committedChange";

type Options = Parameters<typeof useAskAiCodeViewSync>[0];

describe("Code View follows keyboard and Change Assistant undo/redo", () => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  let original: boolean | undefined;
  let root: ReturnType<typeof createRoot>;
  const fetchCodeViewContent = vi.fn(async () => {});
  const loadCodeViewPage = vi.fn(async () => {});

  beforeEach(() => {
    vi.useFakeTimers();
    original = environment.IS_REACT_ACT_ENVIRONMENT;
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    fetchCodeViewContent.mockClear();
    loadCodeViewPage.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    environment.IS_REACT_ACT_ENVIRONMENT = original;
  });

  function mount(overrides: Partial<Options>) {
    function Fixture() {
      useAskAiCodeViewSync({
        projectId: "p1",
        draft: false,
        codeViewContent: "@prefix ex: <http://ex/> .",
        codeViewFormat: "turtle",
        codeViewPage: null,
        busy: false,
        hasUnsavedEditsRef: { current: false },
        highlighterRef: { current: null },
        highlightClearTimeoutRef: { current: null },
        setHighlightedLineNumbers: vi.fn(),
        fetchCodeViewContent,
        loadCodeViewPage,
        ...overrides,
      });
      return null;
    }
    act(() => root.render(<Fixture />));
  }

  function undo(direction: "UNDO" | "REDO", draft: boolean, projectId = "p1") {
    act(() => {
      emitCommittedChange({ projectId, direction, draft });
      vi.advanceTimersByTime(300);
    });
  }

  it("reloads the shown format after an undo and after a redo in the same scope", () => {
    mount({ codeViewFormat: "rdfxml" });
    undo("UNDO", false);
    expect(fetchCodeViewContent).toHaveBeenLastCalledWith("rdfxml", false, true, true);
    undo("REDO", false);
    expect(fetchCodeViewContent).toHaveBeenCalledTimes(2);
  });

  it("keeps the current page of a paged file", () => {
    mount({ codeViewPage: { startLine: 4000, lineCount: 2000, totalLines: 9000 } });
    undo("UNDO", false);
    expect(loadCodeViewPage).toHaveBeenCalledExactlyOnceWith(4000, true);
    expect(fetchCodeViewContent).not.toHaveBeenCalled();
  });

  it("ignores undo in the other scope, in another project, and while text is unsaved", () => {
    mount({ draft: true });
    undo("UNDO", false);
    undo("UNDO", true, "p2");
    expect(fetchCodeViewContent).not.toHaveBeenCalled();
    undo("UNDO", true);
    expect(fetchCodeViewContent).toHaveBeenCalledTimes(1);

    mount({ hasUnsavedEditsRef: { current: true } });
    undo("REDO", false);
    expect(fetchCodeViewContent).toHaveBeenCalledTimes(1);
  });
});
