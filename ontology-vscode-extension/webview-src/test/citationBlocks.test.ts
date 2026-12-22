import { describe, expect, it } from "vitest";
import { Parser, type Quad } from "n3";
import { citationBlock, citationJsonLd, type CitationFormat, type CitationMeta } from "../utils/citationBlocks";

const FULL: CitationMeta = {
  key: "PE2YNGJ2",
  title: 'Public "trust" and anonymity',
  authors: ["Felix Gille", "Caroline Brall"],
  year: "2021",
  doi: "10.1234/abc",
  url: "https://example.org/paper",
  abstractNote: "Line one\nLine two with \\ backslash",
  publicationTitle: "Journal of Health",
  volume: "3",
  issue: "4",
  pages: "10-20",
  publisher: "Acme",
  itemType: "journalArticle",
  tags: ["privacy", "health"],
  isbn: "978-3-16-148410-0",
  issn: "1234-5678",
  language: "en",
  rights: "CC-BY",
};
const MINIMAL: CitationMeta = {
  key: "m1", title: "", authors: [], year: "", doi: "", url: "", abstractNote: "", publicationTitle: "", volume: "",
  issue: "", pages: "", publisher: "", itemType: "", tags: [], isbn: "", issn: "", language: "", rights: "",
};
const PREFIXES = `@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix bibo: <http://purl.org/ontology/bibo/> .
@prefix foaf: <http://xmlns.com/foaf/0.1/> .
`;

function graph(text: string): string[] {
  return new Parser().parse(text).map((q: Quad) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value}:${(q.object as { datatype?: { value: string } }).datatype?.value ?? ""}`).sort();
}

describe("one citation builder for every format", () => {
  it("writes the same graph in Turtle and N-Triples", () => {
    for (const meta of [FULL, MINIMAL]) {
      const turtle = graph(PREFIXES + citationBlock("turtle", meta).join("\n"));
      const ntriples = graph(citationBlock("ntriples", meta).join("\n"));
      expect(ntriples).toEqual(turtle);
    }
  });

  it("types the record as bibo:Document, names it urn:citation and keeps one author per value", () => {
    const triples = graph(PREFIXES + citationBlock("turtle", FULL).join("\n"));
    expect(triples).toContain("urn:citation:PE2YNGJ2 http://www.w3.org/1999/02/22-rdf-syntax-ns#type NamedNode:http://purl.org/ontology/bibo/Document:");
    expect(triples.join("\n")).not.toContain("prov#Entity");
    const creators = triples.filter((t) => t.split(" ")[1] === "http://purl.org/dc/terms/creator");
    expect(creators).toHaveLength(2);
    expect(triples.join("\n")).toContain('Public "trust" and anonymity');
    expect(triples.join("\n")).toContain("http://purl.org/dc/terms/issued Literal:2021:http://www.w3.org/2001/XMLSchema#gYear");
  });

  it("falls back to Untitled, invents no author, and drops a url that is not a plain http link", () => {
    const text = citationBlock("turtle", { ...MINIMAL, url: "javascript:alert(1)" }).join("\n");
    expect(text).toContain('dcterms:title "Untitled"');
    expect(text).not.toContain("creator");
    expect(text).not.toContain("Unknown");
    expect(text).not.toContain("homepage");
    expect(citationBlock("turtle", { ...MINIMAL, url: "https://a.org/x y" }).join("\n")).not.toContain("homepage");
  });

  const everyField = ["Felix Gille", "Caroline Brall", "2021", "10.1234/abc", "https://example.org/paper", "Journal of Health",
    "Acme", "978-3-16-148410-0", "1234-5678", "journalArticle", "privacy", "health", "CC-BY", "Line one"];
  for (const format of ["rdfxml", "owlxml", "manchester", "functional"] as CitationFormat[]) {
    it(`${format} carries every field the Turtle block carries`, () => {
      const text = citationBlock(format, FULL).join("\n");
      everyField.forEach((value) => expect(text, `${format} misses ${value}`).toContain(value));
      expect(text).toContain("urn:citation:PE2YNGJ2");
      expect(text).toMatch(/bibo:Document|bibo\/Document/);
      expect(text).not.toContain("prov:Entity");
      expect(text).not.toContain("prov#Entity");
    });
  }

  it("Manchester puts a comma after every annotation except the last", () => {
    for (const meta of [FULL, MINIMAL]) {
      const lines = citationBlock("manchester", meta).filter((l) => /^ {8}\S/.test(l));
      lines.slice(0, -1).forEach((l) => expect(l.endsWith(",")).toBe(true));
      expect(lines[lines.length - 1].endsWith(",")).toBe(false);
    }
  });

  it("escapes quotes and angle brackets in every text format and keeps -- out of XML comments", () => {
    const meta = { ...MINIMAL, title: 'A <b> & "c" -- d', authors: ["X"] };
    const rdfxml = citationBlock("rdfxml", meta).join("\n");
    const owlxml = citationBlock("owlxml", meta).join("\n");
    expect(rdfxml).toContain("<dcterms:title>A &lt;b&gt; &amp; &quot;c&quot; -- d</dcterms:title>");
    expect(owlxml).toContain("<Literal>A &lt;b&gt; &amp; &quot;c&quot; -- d</Literal>");
    expect(rdfxml).toContain('<!-- Citation: A <b> & "c" - d -->');
    expect(citationBlock("turtle", meta).join("\n")).toContain('A <b> & \\"c\\"');
    expect(citationBlock("manchester", meta).join("\n")).toContain('A <b> & \\"c\\"');
  });

  it("JSON-LD uses the same type and one creator per author", () => {
    const node = citationJsonLd(FULL) as Record<string, unknown>;
    expect(node["@id"]).toBe("urn:citation:PE2YNGJ2");
    expect(node["@type"]).toEqual(["owl:NamedIndividual", "bibo:Document"]);
    expect(node["dcterms:creator"]).toEqual(["Felix Gille", "Caroline Brall"]);
    expect(node["dcterms:issued"]).toEqual({ "@value": "2021", "@type": "xsd:gYear" });
    expect(node["dcterms:subject"]).toEqual(["privacy", "health"]);
  });

  it("keeps a backslash followed by n, r or t as a backslash in every format", () => {
    const meta = { ...MINIMAL, title: "LaTeX \\newcommand \\tab C:\\new", authors: ["X"] };
    for (const format of ["turtle", "manchester", "functional"] as CitationFormat[]) {
      expect(citationBlock(format, meta).join("\n"), format).toContain("LaTeX \\\\newcommand \\\\tab C:\\\\new");
    }
  });

  it("drops characters XML cannot hold from the XML formats only", () => {
    const meta = { ...MINIMAL, title: "A\u0001B\u000BC", authors: ["X"] };
    expect(citationBlock("rdfxml", meta).join("\n")).toContain("<dcterms:title>ABC</dcterms:title>");
    expect(citationBlock("owlxml", meta).join("\n")).toContain("<Literal>ABC</Literal>");
  });
});
