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
