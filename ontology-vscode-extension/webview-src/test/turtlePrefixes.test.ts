import { describe, expect, it } from "vitest";
import { withTurtlePrefixes } from "../utils/turtlePrefixes";

const block = [
  "<urn:citation:x> rdf:type owl:NamedIndividual ,",
  "         prov:Entity ;",
  '    dc:title "T" ;',
  '    bibo:doi "10.1/x" ;',
  '    dc:date "2020"^^xsd:gYear .',
];

describe("withTurtlePrefixes", () => {
  it("adds only the prefixes the block uses and the document lacks, after the last prefix line", () => {
    const doc = ["@prefix owl: <http://www.w3.org/2002/07/owl#> .", "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .", "", "<http://ex/o> a owl:Ontology ."].join("\n");
    const out = withTurtlePrefixes(doc, block).split("\n");
    expect(out.slice(0, 2)).toEqual(doc.split("\n").slice(0, 2));
    expect(out).toContain("@prefix prov: <http://www.w3.org/ns/prov#> .");
    expect(out).toContain("@prefix bibo: <http://purl.org/ontology/bibo/> .");
    expect(out).toContain("@prefix dc: <http://purl.org/dc/elements/1.1/> .");
    expect(out).toContain("@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .");
    expect(out.filter((l) => l.startsWith("@prefix owl:")).length).toBe(1);
    expect(out.indexOf("<http://ex/o> a owl:Ontology .")).toBeGreaterThan(out.indexOf("@prefix bibo: <http://purl.org/ontology/bibo/> ."));
  });

  it("leaves the document alone when every prefix is already declared, including SPARQL style", () => {
    const doc = ["@prefix prov: <http://www.w3.org/ns/prov#> .", "PREFIX bibo: <http://purl.org/ontology/bibo/>", "@prefix dc: <http://purl.org/dc/elements/1.1/> .", "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .", "@prefix owl: <http://www.w3.org/2002/07/owl#> .", "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> ."].join("\n");
    expect(withTurtlePrefixes(doc, block)).toBe(doc);
  });

  it("puts the prefixes at the top when the document has none", () => {
    const out = withTurtlePrefixes("<http://ex/a> a <http://ex/B> .", ['    dc:title "T" .']).split("\n");
    expect(out[0]).toBe("@prefix dc: <http://purl.org/dc/elements/1.1/> .");
    expect(out[1]).toBe("<http://ex/a> a <http://ex/B> .");
  });

  it("does not mistake a longer name or an IRI for a prefix use", () => {
    const doc = "@prefix owl: <http://www.w3.org/2002/07/owl#> .";
    expect(withTurtlePrefixes(doc, ["<http://ex/mydc:thing> <http://ex/p> 1 ;", "    xdc:title 1 ."])).toBe(doc);
  });
});
