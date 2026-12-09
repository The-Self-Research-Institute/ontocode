import { describe, expect, it } from "vitest";
import { pickDemoTab } from "../utils/demoTab";

describe("pickDemoTab", () => {
  it("prefers the address over the stored tab", () => {
    expect(pickDemoTab("?demoTab=SWRL", "Graph")).toBe("SWRL");
  });

  it("falls back to the stored tab", () => {
    expect(pickDemoTab("", "Graph")).toBe("Graph");
  });

  it("ignores names that are not demo tabs", () => {
    expect(pickDemoTab("?demoTab=Admin", null)).toBeNull();
    expect(pickDemoTab("?demoTab=Admin", "Admin")).toBeNull();
  });
});
