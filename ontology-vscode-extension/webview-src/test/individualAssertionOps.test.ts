import { describe, expect, it } from "vitest";
import type { PropertyAssertion } from "../types";
import { axiomFor, explainFor, replaceOps, resolveIri } from "../components/details/individualAssertionOps";
import { XSD_STRING } from "../utils/assertionLiteral";

const IND = "http://example.org/pizza#Americana";
const PROP = "http://example.org/pizza#hasCaloricContent";
const INT = "http://www.w3.org/2001/XMLSchema#integer";

const data = (extra: Partial<PropertyAssertion> = {}): PropertyAssertion => ({
  id: "a1", propertyIri: PROP, propertyLabel: "hasCaloricContent", targetLiteral: "543", isObjectProperty: false, ...extra,
});
const object = (extra: Partial<PropertyAssertion> = {}): PropertyAssertion => ({
  id: "a2", propertyIri: "http://example.org/pizza#hasTopping", propertyLabel: "hasTopping", targetIri: "http://example.org/pizza#Ham", targetLabel: "Ham", isObjectProperty: true, ...extra,
});

describe("explain payloads", () => {
  it("explains an object assertion", () => {
    expect(explainFor(IND, object())).toEqual({ entailmentType: "OBJECT_PROPERTY_ASSERTION", subjectIri: IND, propertyIri: "http://example.org/pizza#hasTopping", targetIri: "http://example.org/pizza#Ham" });
  });

  it("explains a plain data assertion", () => {
    expect(explainFor(IND, data())).toMatchObject({ entailmentType: "DATA_PROPERTY_ASSERTION", literalValue: "543" });
  });

  it("does not offer an explanation for typed or language values the reasoner call cannot express", () => {
    expect(explainFor(IND, data({ datatype: INT }))).toBeNull();
    expect(explainFor(IND, data({ lang: "en" }))).toBeNull();
  });

  it("has no explanation for negative assertions", () => {
    expect(explainFor(IND, data({ isNegative: true }))).toBeNull();
    expect(explainFor(IND, object({ isNegative: true }))).toBeNull();
  });
});

describe("axiom references for annotations", () => {
  it("points at the object assertion by its target", () => {
    expect(axiomFor("p", IND, object())).toMatchObject({ sectionName: "ObjectPropertyAssertion", detail: "http://example.org/pizza#Ham" });
  });

  it("points at a typed value by its datatype", () => {
    const ref = axiomFor("p", IND, data({ datatype: INT }));
    expect(JSON.parse(ref!.detail!)).toEqual({ v: "543", d: INT });
  });

  it("points at a language value by its language", () => {
    expect(JSON.parse(axiomFor("p", IND, data({ lang: "en" }))!.detail!)).toEqual({ v: "543", l: "en" });
  });

  it("treats a plain value as a string", () => {
    expect(JSON.parse(axiomFor("p", IND, data())!.detail!)).toEqual({ v: "543", d: XSD_STRING });
  });

  it("offers nothing for inferred or negative rows", () => {
    expect(axiomFor("p", IND, data({ isInferred: true }))).toBeNull();
    expect(axiomFor("p", IND, object({ isNegative: true }))).toBeNull();
  });
});

describe("replacing an assertion in one request", () => {
  it("deletes the exact old data value and adds the new one", () => {
    const ops = replaceOps(IND, data({ datatype: INT }), { propertyIri: PROP, target: "600", datatype: "xsd:integer" });
    expect(ops).toEqual([
      { type: "deleteDataPropertyAssertion", iri: IND, property: PROP, value: "543", datatype: INT },
      { type: "addDataPropertyAssertion", iri: IND, property: PROP, value: "600", language: undefined, datatype: "xsd:integer" },
    ]);
  });

  it("keeps a language value tagged and drops the datatype", () => {
    const ops = replaceOps(IND, data({ lang: "en" }), { propertyIri: PROP, target: "six", language: "fr", datatype: "xsd:string" });
    expect(ops[0]).toMatchObject({ language: "en" });
    expect(ops[1]).toMatchObject({ language: "fr", datatype: undefined });
  });

  it("swaps an object assertion target", () => {
    const ops = replaceOps(IND, object(), { propertyIri: "http://example.org/pizza#hasTopping", target: "http://example.org/pizza#Olive" });
    expect(ops.map((op) => op.type)).toEqual(["deleteObjectPropertyAssertion", "addObjectPropertyAssertion"]);
    expect(ops[1]).toMatchObject({ target: "http://example.org/pizza#Olive" });
  });

  it("keeps negative assertions negative", () => {
    expect(replaceOps(IND, data({ isNegative: true }), { propertyIri: PROP, target: "1" }).map((op) => op.type))
      .toEqual(["deleteNegativeDataPropertyAssertion", "addNegativeDataPropertyAssertion"]);
    expect(replaceOps(IND, object({ isNegative: true }), { propertyIri: "p", target: "t" }).map((op) => op.type))
      .toEqual(["deleteNegativeObjectPropertyAssertion", "addNegativeObjectPropertyAssertion"]);
  });
});

describe("resolving typed names", () => {
  it("keeps full IRIs and builds one from a bare name", () => {
    expect(resolveIri("http://x/o#", "http://y/z")).toBe("http://y/z");
    expect(resolveIri("http://x/o#", "Blue Cheese")).toBe("http://x/o#Blue_Cheese");
  });
});
