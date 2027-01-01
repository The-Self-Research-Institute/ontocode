import { describe, expect, it } from "vitest";
import { findGraphEntity } from "../utils/graphEntity";

const classes = (...ids: string[]) => ({ tab: "Classes", items: ids.map((id) => ({ id })) });
const individuals = (...ids: string[]) => ({ tab: "Individuals", items: ids.map((id) => ({ id })) });

describe("opening a graph class in the Entities tab", () => {
  it("never opens another class that only has the same short name", () => {
    expect(findGraphEntity([classes("http://a.org/x#Part")], "http://b.org/y#Part")).toBeNull();
  });

  it("finds the class by its address, also when one of the two is percent-encoded", () => {
    const pools = [classes("http://a.org/x#Part", "http://b.org/y#Teil%20eins")];
    expect(findGraphEntity(pools, "http://b.org/y#Teil eins")?.item.id).toBe("http://b.org/y#Teil%20eins");
  });

  it("prefers the exact address in a later list over a short name in an earlier one", () => {
    expect(findGraphEntity([classes("Part"), individuals("http://a.org/x#Part")], "http://a.org/x#Part")?.tab).toBe("Individuals");
  });

  it("still matches entries that are listed by their short name only", () => {
    expect(findGraphEntity([classes("Part")], "http://a.org/x#Part")?.item.id).toBe("Part");
    expect(findGraphEntity([classes("http://a.org/x#Part")], "Part")?.item.id).toBe("http://a.org/x#Part");
    expect(findGraphEntity([classes("http://a.org/x#Part")], "")).toBeNull();
  });
});
