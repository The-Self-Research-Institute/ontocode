import { describe, it, expect, beforeEach } from "vitest";
import { captureGraphShareLink, clearGraphShareLink, graphShareVsCodeUri, parseGraphShareLink, peekGraphShareLink } from "../utils/graphShareLink";

describe("graphShareLink", () => {
  beforeEach(() => clearGraphShareLink());

  it("splits the graph project into project and file ids", () => {
    expect(parseGraphShareLink("?graphProject=proj-1--file-2&graphCode=zabc")).toEqual({
      ontologyProjectId: "proj-1--file-2",
      projectId: "proj-1",
      fileId: "file-2",
      shareCode: "zabc",
    });
  });

  it("ignores links without both values or a file id", () => {
    expect(parseGraphShareLink("?graphProject=proj--file")).toBeNull();
    expect(parseGraphShareLink("?graphCode=zabc")).toBeNull();
    expect(parseGraphShareLink("?graphProject=proj&graphCode=zabc")).toBeNull();
    expect(parseGraphShareLink("?graphProject=proj--&graphCode=zabc")).toBeNull();
  });

  it("keeps the link in session storage until cleared", () => {
    captureGraphShareLink("?graphProject=p--f&graphCode=zabc");
    expect(captureGraphShareLink("")?.shareCode).toBe("zabc");
    clearGraphShareLink();
    expect(peekGraphShareLink()).toBeNull();
  });

  it("builds the VS Code link for the extension", () => {
    const link = parseGraphShareLink("?graphProject=p1--f1&graphCode=aB3xK9mPq2Rt")!;
    expect(graphShareVsCodeUri(link)).toBe("vscode://SelfResearchInstitute.ontocode-studio/graph-view?graphProject=p1--f1&graphCode=aB3xK9mPq2Rt");
  });
});
