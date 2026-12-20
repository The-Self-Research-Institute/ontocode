import { describe, expect, it } from "vitest";
import { withCitationPrefixes } from "../utils/citationPrefixes";

const IRI = {
  dc: "http://purl.org/dc/elements/1.1/",
  owl: "http://www.w3.org/2002/07/owl#",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
};

const turtleCitation = [
  "",
  "###  Citation: A paper",
  "<urn:citation:K> rdf:type owl:NamedIndividual ,",
  "         prov:Entity ;",
  '    dc:title "A paper" ;',
  '    dc:date "2014"^^xsd:gYear ;',
  '    bibo:doi "10.1/x" ;',
  "    foaf:homepage <http://example.org/> .",
  "",
];

const manchesterCitation = [
  "",
  "# Citation: A paper",
  "Individual: <urn:citation:K>",
  "    Types: prov:Entity",
  "    Annotations:",
  '        dc:date "2014"^^xsd:gYear,',
  '        bibo:doi "10.1/x",',
  "        foaf:homepage <http://example.org/>",
  "",
];

function declared(document: string): string[] {
  return document
    .split("\n")
    .map((line) => /^\s*(?:@prefix|prefix:?)\s+([A-Za-z][\w.-]*)?:/i.exec(line)?.[1])
    .filter((name): name is string => !!name);
}

describe("withCitationPrefixes", () => {
  it("declares prov, bibo and foaf in a Turtle copy that only knew the usual prefixes", () => {
    const copy = [
      "@prefix : <http://example.org/pizza#> .",
      `@prefix dc: <${IRI.dc}> .`,
      `@prefix owl: <${IRI.owl}> .`,
      `@prefix rdf: <${IRI.rdf}> .`,
      `@prefix rdfs: <${IRI.rdfs}> .`,
      `@prefix xsd: <${IRI.xsd}> .`,
      "",
      ":Pizza a owl:Class .",
      ...turtleCitation,
    ].join("\n");

    const out = withCitationPrefixes("turtle", copy, turtleCitation);

    for (const name of ["prov", "bibo", "foaf"]) {
      expect(declared(out).filter((d) => d === name)).toHaveLength(1);
    }
    const lines = out.split("\n");
    const lastPrefix = Math.max(...lines.map((l, i) => (l.startsWith("@prefix") ? i : -1)));
    expect(lines.indexOf(":Pizza a owl:Class .")).toBeGreaterThan(lastPrefix);
    expect(out).toContain("@prefix prov: <http://www.w3.org/ns/prov#> .");
    expect(out).toContain("@prefix bibo: <http://purl.org/ontology/bibo/> .");
  });

  it("completes the minimal Turtle skeleton that lacks prov, xsd and foaf", () => {
    const skeleton = [
      `@prefix owl: <${IRI.owl}> .`,
      `@prefix rdf: <${IRI.rdf}> .`,
      `@prefix rdfs: <${IRI.rdfs}> .`,
      `@prefix dc: <${IRI.dc}> .`,
      "@prefix bibo: <http://purl.org/ontology/bibo/> .",
      "",
      ...turtleCitation,
    ].join("\n");

    const names = declared(withCitationPrefixes("turtle", skeleton, turtleCitation));

    expect(names).toEqual(expect.arrayContaining(["prov", "xsd", "foaf", "bibo", "dc", "owl", "rdf"]));
  });

  it("leaves a Turtle copy alone when every prefix is already declared", () => {
    const copy = [
      `@prefix owl: <${IRI.owl}> .`,
      `@prefix rdf: <${IRI.rdf}> .`,
      `@prefix dc: <${IRI.dc}> .`,
      `@prefix xsd: <${IRI.xsd}> .`,
      "@prefix prov: <http://www.w3.org/ns/prov#> .",
      "@prefix bibo: <http://purl.org/ontology/bibo/> .",
      "@prefix foaf: <http://xmlns.com/foaf/0.1/> .",
      "",
      ...turtleCitation,
    ].join("\n");

    expect(withCitationPrefixes("turtle", copy, turtleCitation)).toBe(copy);
  });

  it("adds Manchester Prefix lines for prov, bibo and foaf but not for the built-in owl, rdf, rdfs and xsd", () => {
    const copy = [
      `Prefix: owl: <${IRI.owl}>`,
      `Prefix: dc: <${IRI.dc}>`,
      "",
      "Ontology: <http://example.org/o>",
      ...manchesterCitation,
    ].join("\n");

    const out = withCitationPrefixes("manchester", copy, manchesterCitation);
    const lines = out.split("\n");

    expect(declared(out)).toEqual(expect.arrayContaining(["prov", "bibo", "foaf"]));
    expect(declared(out)).not.toContain("xsd");
    expect(declared(out).filter((d) => d === "owl")).toHaveLength(1);
    expect(out).toContain("Prefix: prov: <http://www.w3.org/ns/prov#>");
    const lastPrefix = Math.max(...lines.map((l, i) => (l.startsWith("Prefix:") ? i : -1)));
    expect(lastPrefix).toBeLessThan(lines.indexOf("Ontology: <http://example.org/o>"));
  });

  it("puts the Manchester declarations above Ontology when the copy has no Prefix lines", () => {
    const copy = ["Ontology:", ...manchesterCitation].join("\n");

    const lines = withCitationPrefixes("manchester", copy, manchesterCitation).split("\n");

    expect(lines.indexOf("Ontology:")).toBeGreaterThan(lines.findIndex((l) => l.startsWith("Prefix: prov:")));
    expect(lines.indexOf("Ontology:")).toBeGreaterThan(lines.findIndex((l) => l.startsWith("Prefix: bibo:")));
  });

  it.each(["rdfxml", "owlxml", "functional", "ntriples", "jsonld"])("does not touch a %s copy", (format) => {
    const copy = "anything\nat all";

    expect(withCitationPrefixes(format, copy, turtleCitation)).toBe(copy);
  });
});
