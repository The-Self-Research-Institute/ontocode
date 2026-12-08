import type { PropertyAssertion } from "../../types";
import type { MutationOp } from "../../services/ontologyMutationService";
import { literalKind, XSD_STRING } from "../../utils/assertionLiteral";
import type { EntailmentPayload } from "./common";
import type { AxiomRef } from "./AxiomAnnotationPanel";

const isPlain = (a: PropertyAssertion) => !a.lang && (!a.datatype || a.datatype === XSD_STRING);

export function explainFor(individualIri: string, a: PropertyAssertion): EntailmentPayload | null {
  if (a.isNegative) {
    return null;
  }
  if (a.isObjectProperty && a.targetIri) {
    return { entailmentType: "OBJECT_PROPERTY_ASSERTION", subjectIri: individualIri, propertyIri: a.propertyIri, targetIri: a.targetIri };
  }
  if (!a.isObjectProperty && typeof a.targetLiteral === "string" && isPlain(a)) {
    return { entailmentType: "DATA_PROPERTY_ASSERTION", subjectIri: individualIri, propertyIri: a.propertyIri, literalValue: a.targetLiteral };
  }
  return null;
}

export function axiomFor(projectId: string, individualIri: string, a: PropertyAssertion): AxiomRef | null {
  if (a.isNegative || a.isInferred) {
    return null;
  }
  if (a.isObjectProperty && a.targetIri) {
    return { projectId, entityIri: individualIri, relatedIri: a.propertyIri, sectionName: "ObjectPropertyAssertion", detail: a.targetIri };
  }
  if (!a.isObjectProperty && typeof a.targetLiteral === "string") {
    const kind = literalKind(a);
    return { projectId, entityIri: individualIri, relatedIri: a.propertyIri, sectionName: "DataPropertyAssertion", detail: JSON.stringify({ v: a.targetLiteral, l: kind.language, d: kind.datatype }) };
  }
  return null;
}

export interface EditedAssertion {
  propertyIri: string;
  target: string;
  language?: string;
  datatype?: string;
}

export function replaceOps(individualIri: string, old: PropertyAssertion, next: EditedAssertion): MutationOp[] {
  const negative = old.isNegative ? "Negative" : "";
  if (old.isObjectProperty) {
    return [
      { type: `delete${negative}ObjectPropertyAssertion`, iri: individualIri, property: old.propertyIri, target: old.targetIri },
      { type: `add${negative}ObjectPropertyAssertion`, iri: individualIri, property: next.propertyIri, target: next.target },
    ];
  }
  return [
    { type: `delete${negative}DataPropertyAssertion`, iri: individualIri, property: old.propertyIri, value: old.targetLiteral, ...literalKind(old) },
    { type: `add${negative}DataPropertyAssertion`, iri: individualIri, property: next.propertyIri, value: next.target, language: next.language || undefined, datatype: next.language ? undefined : next.datatype },
  ];
}

export function resolveIri(baseIri: string, label: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(label) ? label : `${baseIri}${label.replace(/\s+/g, "_")}`;
}
