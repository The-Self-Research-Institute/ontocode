import { describe, expect, it } from "vitest";
import { planEndedWord, planPillText, workspacePlanBadge } from "../utils/workspacePlanBadge";

describe("workspacePlanBadge", () => {
  it("shows the plain plan when billing is in good standing", () => {
    expect(workspacePlanBadge("PRO", "ACTIVE").label).toBe("PRO");
    expect(workspacePlanBadge("enterprise", "TRIALING").label).toBe("ENTERPRISE");
    expect(workspacePlanBadge("PRO", "PAST_DUE").label).toBe("PRO");
  });

  it("marks a paid plan whose billing ended as expired", () => {
    expect(workspacePlanBadge("PRO", "EXPIRED").label).toBe("PRO · EXPIRED");
    expect(workspacePlanBadge("ENTERPRISE", "INCOMPLETE").label).toBe("ENTERPRISE · EXPIRED");
  });

  it("marks a cancelled paid plan as cancelled", () => {
    expect(workspacePlanBadge("PRO", "CANCELLED").label).toBe("PRO · CANCELLED");
    expect(workspacePlanBadge("PRO", "canceled").label).toBe("PRO · CANCELLED");
  });

  it("never shows expired for the free plan or an unknown plan", () => {
    expect(workspacePlanBadge(undefined, "EXPIRED").label).toBe("FREE");
    expect(workspacePlanBadge("FREE", "CANCELLED").label).toBe("FREE");
  });

  it("treats a missing status as in good standing", () => {
    expect(workspacePlanBadge("PRO").label).toBe("PRO");
  });
});

describe("planEndedWord", () => {
  it("is empty while billing is in good standing or unknown", () => {
    expect(planEndedWord("ACTIVE")).toBeNull();
    expect(planEndedWord("past_due")).toBeNull();
    expect(planEndedWord(undefined)).toBeNull();
    expect(planEndedWord("")).toBeNull();
  });

  it("says expired or cancelled once billing has ended", () => {
    expect(planEndedWord("EXPIRED")).toBe("expired");
    expect(planEndedWord("INCOMPLETE")).toBe("expired");
    expect(planEndedWord("canceled")).toBe("cancelled");
  });
});

describe("planPillText", () => {
  it("names the paid plan that ended instead of calling it Free", () => {
    expect(planPillText("FREE", { plan: "PRO", status: "EXPIRED" })).toBe("PRO expired");
    expect(planPillText("free", { plan: "enterprise", status: "CANCELLED" })).toBe("ENTERPRISE cancelled");
  });

  it("keeps the plain plan while billing is fine or the workspace is free", () => {
    expect(planPillText("PRO", { plan: "PRO", status: "ACTIVE" })).toBe("PRO");
    expect(planPillText("FREE", { plan: "FREE", status: "EXPIRED" })).toBe("FREE");
    expect(planPillText("FREE", null)).toBe("FREE");
    expect(planPillText("FREE", undefined)).toBe("FREE");
  });
});
