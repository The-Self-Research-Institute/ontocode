import { describe, expect, it } from "vitest";
import { compareRules, diffLines, normaliseRules } from "../utils/healthRules";

const known = (text: string | null) => ({ known: true, text });

describe("telling whether the shape rules differ", () => {
  it("treats identical rules as the same", () => {
    expect(compareRules(known(":S a sh:NodeShape ."), known(":S a sh:NodeShape ."))).toBe("SAME");
  });

  it("ignores line endings and spaces at the ends", () => {
    expect(compareRules(known(":S a sh:NodeShape .\r\n"), known("  :S a sh:NodeShape .\n"))).toBe("SAME");
  });

  it("treats no rules and empty rules as the same", () => {
    expect(compareRules(known(null), known("  \n"))).toBe("SAME");
    expect(compareRules(known(null), known(null))).toBe("SAME");
  });

  it("sees an added rule, a removed rule and an edited rule", () => {
    expect(compareRules(known(null), known(":S a sh:NodeShape ."))).toBe("DIFFER");
    expect(compareRules(known(":S a sh:NodeShape ."), known(null))).toBe("DIFFER");
    expect(compareRules(known("sh:minCount 1"), known("sh:minCount 2"))).toBe("DIFFER");
  });

  it("keeps spaces inside a line significant", () => {
    expect(compareRules(known("a  b"), known("a b"))).toBe("DIFFER");
  });

  it("does not guess when either side could not be read", () => {
    expect(compareRules({ known: false, text: null }, known("x"))).toBe("UNKNOWN");
    expect(compareRules(known("x"), { known: false, text: null })).toBe("UNKNOWN");
  });

  it("normalises null and carriage returns", () => {
    expect(normaliseRules(null)).toBe("");
    expect(normaliseRules("a\r\nb\rc\n")).toBe("a\nb\nc");
  });
});

describe("listing what changed between two rule texts", () => {
  it("marks removed and added lines and keeps the rest", () => {
    const result = diffLines(":S a sh:NodeShape ;\n  sh:targetClass :C .", ":S a sh:NodeShape ;\n  sh:targetClass :C ;\n  sh:property [ sh:path :p ] .");

    expect(result).toEqual([
      { kind: "same", text: ":S a sh:NodeShape ;" },
      { kind: "rm", text: "  sh:targetClass :C ." },
      { kind: "add", text: "  sh:targetClass :C ;" },
      { kind: "add", text: "  sh:property [ sh:path :p ] ." },
    ]);
  });

  it("shows every line as added when the saved file has no rules", () => {
    expect(diffLines(null, "a\nb")).toEqual([
      { kind: "add", text: "a" },
      { kind: "add", text: "b" },
    ]);
  });

  it("shows every line as removed when the edits have no rules", () => {
    expect(diffLines("a\nb", null)).toEqual([
      { kind: "rm", text: "a" },
      { kind: "rm", text: "b" },
    ]);
  });

  it("returns nothing for two empty texts and all same lines for equal text", () => {
    expect(diffLines(null, "")).toEqual([]);
    expect(diffLines("a\nb", "a\r\nb")).toEqual([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  it("falls back to removed then added for very large texts instead of freezing", () => {
    const big = Array.from({ length: 1600 }, (_, i) => `line ${i}`).join("\n");
    const result = diffLines(big, `${big}\nextra`);
    expect(result.filter((line) => line.kind === "rm")).toHaveLength(1600);
    expect(result.filter((line) => line.kind === "add")).toHaveLength(1601);
  });
});
