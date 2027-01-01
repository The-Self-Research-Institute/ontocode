import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ReasonerResultNote,
  announceConsistency,
  unfinishedCheck,
} from "../components/dashboard-parts/ConsistencyNotice";
import { ReasonerExplanationModal } from "../components/dashboard-parts/ReasonerExplanationModal";
import { showNotification } from "../components/dashboard-parts/dashboardUtils";
import { notificationService } from "../services/notificationService";

const NOTE = "1 import couldn't be loaded and was skipped: b.owl";
const SHOWN = "1 import couldn&#x27;t be loaded and was skipped: b.owl";

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "vscode");
});

function listen() {
  return {
    success: vi.spyOn(notificationService, "success").mockImplementation(() => {}),
    warning: vi.spyOn(notificationService, "warning").mockImplementation(() => {}),
    error: vi.spyOn(notificationService, "error").mockImplementation(() => {}),
  };
}

describe("consistency messages", () => {
  it("warns instead of praising when imports were skipped", () => {
    const { success, warning } = listen();
    announceConsistency({ consistent: true, downgradedWarning: NOTE }, "HermiT");
    expect(warning).toHaveBeenCalledExactlyOnceWith("Consistent, but not everything was checked", NOTE);
    expect(success).not.toHaveBeenCalled();
  });

  it("keeps the ordinary messages for a complete check", () => {
    const { success, warning, error } = listen();
    announceConsistency({ consistent: true }, "HermiT");
    expect(success).toHaveBeenCalledExactlyOnceWith("Consistency Checked", "HermiT reports the ontology is consistent");
    announceConsistency({ isConsistent: false, downgradedWarning: NOTE }, "HermiT");
    expect(error).toHaveBeenCalledTimes(1);
    expect(warning).not.toHaveBeenCalled();
  });

  it("tells an unfinished check from a finished one", () => {
    expect(unfinishedCheck({ success: false, error: "Still importing.", suggestion: "Retry soon." }))
      .toBe("Still importing. Retry soon.");
    expect(unfinishedCheck({ success: false })).toBe("The consistency check didn't finish.");
    expect(unfinishedCheck({ success: false, consistent: false })).toBeNull();
    expect(unfinishedCheck({ success: true, consistent: true })).toBeNull();
    expect(unfinishedCheck({ consistent: true })).toBeNull();
  });
});

describe("lasting note on the Reasoner tab", () => {
  const html = (results: any, consistency: any) =>
    renderToStaticMarkup(<ReasonerResultNote results={results} consistency={consistency} />);

  it("stays empty when nothing was left out", () => {
    expect(html(null, null)).toBe("");
    expect(html({ success: true }, { consistent: true })).toBe("");
  });

  it("shows the skipped imports once and a failed check", () => {
    expect(html({ downgradedWarning: NOTE }, { downgradedWarning: NOTE }).split(SHOWN)).toHaveLength(2);
    expect(html(null, { downgradedWarning: NOTE })).toContain(SHOWN);
    expect(html(null, { error: "Server is down" })).toContain("Consistency not checked: Server is down");
  });
});

describe("other places that show the note", () => {
  it("adds it to the explanation of a consistent ontology", () => {
    const modal = (data: any) => renderToStaticMarkup(
      <ReasonerExplanationModal isOpen onClose={() => {}} data={data} loading={false} error={null} />);
    expect(modal({ isConsistent: true, downgradedWarning: NOTE })).toContain(SHOWN);
    expect(modal({ isConsistent: true })).not.toContain("amber");
  });

  it("shows it inside the VS Code panel", () => {
    (window as any).vscode = { postMessage: vi.fn() };
    const notify = vi.spyOn(notificationService, "notify").mockImplementation(() => {});
    showNotification(NOTE, "warning");
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: NOTE, type: "warning" }));
  });
});
