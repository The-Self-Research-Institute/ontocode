import { describe, expect, it } from "vitest";
import { healthMessage } from "../components/healthReport/HealthStatusMessage";
import { classifyHealthError } from "../services/healthReportService";
import { RETRYABLE } from "../utils/healthMachineParts";
import { errorToView } from "../utils/healthReportState";
import { apiError } from "./healthReportFixtures";

describe("errors from the current edits check", () => {
  it("treats a latest edit that is still being written as a short wait", () => {
    const error = classifyHealthError(apiError(409, { code: "EDITS_NOT_READY", retryAfterSeconds: 3 }));
    expect(error).toEqual({ kind: "EDITS_NOT_READY", retryAfterSeconds: 3 });
    expect(RETRYABLE).toContain("EDITS_NOT_READY");
    const view = errorToView(error.kind, 1000);
    expect(view).toEqual({ kind: "waiting", reason: "EDITS", retryAt: 1000 });
    expect(healthMessage(view, 0, "EDITS")?.title).toBe("Your latest edit is still being saved.");
  });

  it.each(["NO_UNSAVED_EDITS", "EDITS_NOT_AVAILABLE"])("explains %s in plain words", (code) => {
    const error = classifyHealthError(apiError(code === "NO_UNSAVED_EDITS" ? 409 : 404, { code }));
    expect(error.kind).toBe("SNAPSHOT_UNAVAILABLE");
    const message = healthMessage(errorToView(error.kind, null), 0, "EDITS");
    expect(message?.title).toBe("Your unsaved edits are not available to check.");
  });

  it("words the edits scope as current edits, not the saved version", () => {
    expect(healthMessage({ kind: "starting" }, 0, "EDITS")?.title).toBe("Checking your current edits…");
  });
});

describe("the first step of Compare both when the shape rules are not saved yet", () => {
  it("says the saved file is checked with your current rules", () => {
    const message = healthMessage({ kind: "starting" }, 0, "SAVED_EDIT_RULES");
    expect(message?.title).toBe("Checking the saved file with your current rules…");
  });
});

describe("rules that cannot be read from the unsaved edits", () => {
  it("is treated as the edits not being available, not as a general failure", () => {
    const error = classifyHealthError(apiError(409, { code: "EDIT_RULES_UNKNOWN" }));
    expect(error.kind).toBe("SNAPSHOT_UNAVAILABLE");
  });

  it("explains that the rules could not be read when the first step of Compare both cannot run", () => {
    const message = healthMessage({ kind: "unavailable" }, 0, "SAVED_EDIT_RULES");
    expect(message?.title).toContain("shape rules could not be read");
    expect(message?.detail).toContain("Check the saved file on its own");
  });
});
