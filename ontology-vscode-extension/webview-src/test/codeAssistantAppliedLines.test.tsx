import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { appliedFormat, displayEntries, pageHoldingRange, withAppliedLines } from "../components/codeAssistantAppliedLines";
import { CodeAssistantDiffEntry } from "../components/CodeAssistantDiffEntry";
import type { ProposedEditGroupResult } from "../services/codeAssistantSession";

const seagull = "<#SeagullPizza> a owl:Class ;\n  rdfs:subClassOf <#Pizza> ;\n  rdfs:label \"Seagull Pizza\" .\n";

function group(): ProposedEditGroupResult {
  return {
    clientGroupId: "c1",
    serverGroupId: "s1",
    validation: { passed: true, checks: [] },
    diff: [
      { targetPath: "turtle", before: "", after: seagull, startLine: 326, lineCount: 0 },
      { targetPath: "turtle", before: "old line\n", after: "", startLine: 20, lineCount: 1 },
    ],
  };
}

describe("BUG-22 proposal lines follow where the change was applied", () => {
  it("shows and opens the applied lines instead of the proposal-time line", () => {
    const applied = withAppliedLines(group(), [
      { format: "turtle", startLine: 336, lineCount: 4 },
      { format: "turtle", startLine: 18, lineCount: 0 },
    ]);
    const open = vi.fn();
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<CodeAssistantDiffEntry entry={applied.diff[0]} onShowInCodeView={open} />));
    expect(container.textContent).toContain("Turtle · lines 337–340 of the Turtle file");
    act(() => container.querySelector("button")?.click());
    expect(open).toHaveBeenCalledWith("turtle", 336);
    act(() => root.unmount());
    expect(applied.diff[1]).toMatchObject({ startLine: 18, lineCount: 1 });
  });

  it("shows an unchanged anchor line as kept and numbers later entries in the resulting file", () => {
    const xsd = "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .";
    const shown = displayEntries([
      { targetPath: "turtle", before: `${xsd}\n`, after: `${xsd}\n@prefix foaf: <http://xmlns.com/foaf/0.1/> .\n@prefix schema: <http://schema.org/> .\n@prefix prov: <http://www.w3.org/ns/prov#> .\n@prefix geo: <http://www.w3.org/2003/01/geo/wgs84_pos#> .\n`, startLine: 10, lineCount: 1 },
      { targetPath: "turtle", before: "", after: ":Order a owl:Class .\n", startLine: 12, lineCount: 0 },
    ]);
    expect(shown[0]).toMatchObject({ before: "", startLine: 11, lineCount: 0, jumpLine: 11 });
    expect(shown[0].after.split("\n")).toHaveLength(4);
    expect(shown[1]).toMatchObject({ startLine: 16, lineCount: 0, jumpLine: 12 });
  });

  it("keeps the proposal lines when the server sent no applied range", () => {
    expect(withAppliedLines(group(), []).diff[0]).toMatchObject({ startLine: 326, lineCount: 0 });
  });

  it("switches Code View to the format the change was applied in", () => {
    const turtle = [{ format: "turtle", startLine: 336, lineCount: 4 }];
    expect(appliedFormat(turtle, "rdfxml")).toBe("turtle");
    expect(appliedFormat(turtle, "turtle")).toBe("turtle");
    expect(appliedFormat([], "rdfxml")).toBe("rdfxml");
  });

  it("loads the page that holds the applied lines when Code View is paged", () => {
    const turtle = [{ format: "turtle", startLine: 5336, lineCount: 4 }];
    expect(pageHoldingRange(turtle, "turtle", { startLine: 0, lineCount: 2000 })).toBe(5336);
    expect(pageHoldingRange(turtle, "turtle", { startLine: 4000, lineCount: 2000 })).toBeNull();
    expect(pageHoldingRange(turtle, "turtle", null)).toBeNull();
    expect(pageHoldingRange(turtle, "rdfxml", { startLine: 0, lineCount: 2000 })).toBeNull();
  });
});
