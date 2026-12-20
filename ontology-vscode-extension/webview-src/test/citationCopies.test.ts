import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { citationMetaFrom, renderCitation } from "../utils/citationMeta";

const read = (path: string) => readFileSync(resolve(__dirname, path), "utf8").replace(/\r\n/g, "\n");

describe("the extension host copies of the citation builder", () => {
  it("are identical to the webview files", () => {
    expect(read("../../src/utils/citationBlocks.ts")).toBe(read("../utils/citationBlocks.ts"));
    expect(read("../../src/utils/citationMeta.ts")).toBe(read("../utils/citationMeta.ts"));
  });
});

describe("citationMetaFrom and renderCitation", () => {
  const zotero = {
    title: "A paper",
    creators: [{ firstName: "Ada", lastName: "Lovelace" }, { firstName: "", lastName: "Turing" }],
    date: "March 2020",
    DOI: "10.1/x",
    url: "https://example.org",
    ISBN: "123",
    tags: [{ tag: "logic" }],
    itemType: "book",
  };

  it("maps a Zotero item to one author per creator and the year", () => {
    const meta = citationMetaFrom("AB-12", zotero, "10.1/x");
    expect(meta.authors).toEqual(["Ada Lovelace", "Turing"]);
    expect(meta.year).toBe("2020");
    expect(meta.isbn).toBe("123");
    expect(meta.tags).toEqual(["logic"]);
  });

  it("renders Turtle with its prefixes, the standard type and no prov:Entity", () => {
    const text = renderCitation("turtle", citationMetaFrom("AB12", zotero, "10.1/x"));
    expect(text).toContain("@prefix dcterms: <http://purl.org/dc/terms/> .");
    expect(text).toContain("bibo:Document");
    expect(text).toContain('dcterms:creator "Ada Lovelace"');
    expect(text).toContain('dcterms:creator "Turing"');
    expect(text).not.toContain("prov:");
  });

  it("renders RDF/XML as a bare fragment that declares its own namespaces", () => {
    const text = renderCitation("rdfxml", citationMetaFrom("AB12", zotero, "10.1/x"));
    expect(text.startsWith("<!--")).toBe(true);
    expect(text).not.toContain("<rdf:RDF");
    expect(text).toContain('xmlns:dcterms="http://purl.org/dc/terms/"');
  });
});

describe("citationMetaFrom with other Zotero shapes", () => {
  it("keeps an author that only has a name, such as an organisation", () => {
    const meta = citationMetaFrom("K1", { title: "Report", creators: [{ name: "WHO" }, { firstName: "Ada", lastName: "Lovelace" }] });

    expect(meta.authors).toEqual(["WHO", "Ada Lovelace"]);
  });

  it("reads the DOI from the extra field when there is no DOI field", () => {
    const meta = citationMetaFrom("K1", { title: "Report", extra: "PMID: 123\nDOI: 10.1234/abc" });

    expect(meta.doi).toBe("10.1234/abc");
  });

  it("prefers the DOI field over the extra field", () => {
    expect(citationMetaFrom("K1", { title: "R", doi: "10.1/a", extra: "DOI: 10.2/b" }).doi).toBe("10.1/a");
  });
});
