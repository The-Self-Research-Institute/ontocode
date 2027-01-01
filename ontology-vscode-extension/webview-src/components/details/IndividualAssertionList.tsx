import React from "react";
import type { PropertyAssertion } from "../../types";
import AssertionLiteral from "./AssertionLiteral";
import AssertionRow from "./AssertionRow";
import { useStrikeDeprecated } from "./common";
import { axiomFor, explainFor } from "./individualAssertionOps";

type Tone = "object" | "data" | "inferred" | "negative";

const TONES: Record<Tone, { row: string; name: string; value: string }> = {
  object: { row: "bg-blue-50 p-1.5 rounded-xs border border-blue-100", name: "text-blue-700", value: "text-blue-600" },
  data: { row: "bg-green-50 p-1.5 rounded-xs border border-green-100", name: "text-green-700", value: "text-green-600" },
  inferred: { row: "bg-amber-50 p-1.5 rounded-xs border border-amber-200", name: "text-amber-800", value: "text-amber-900" },
  negative: { row: "bg-red-50 p-1.5 rounded-xs border border-red-100", name: "text-red-700", value: "text-red-600" },
};

interface Props {
  assertions: PropertyAssertion[];
  tone: Tone;
  individualIri: string;
  projectId: string;
  deletingId: Set<string>;
  isViewOnly?: boolean;
  onViewOnlyAction?: () => void;
  onDelete: (assertion: PropertyAssertion) => void;
  onEdit: (assertion: PropertyAssertion) => void;
  onNavigate?: (iri: string, type: string) => void;
}

export default function IndividualAssertionList(props: Props) {
  const { assertions, tone, individualIri, projectId, deletingId, isViewOnly, onViewOnlyAction, onDelete, onEdit, onNavigate } = props;
  const colors = TONES[tone];
  const strike = useStrikeDeprecated();
  const inferred = tone === "inferred";
  return (
    <>
      {assertions.map((assertion) => (
        <AssertionRow
          key={assertion.id}
          className={colors.row}
          label={assertion.propertyLabel}
          projectId={projectId}
          copyIri={assertion.propertyIri}
          explain={explainFor(individualIri, assertion)}
          axiom={axiomFor(projectId, individualIri, assertion)}
          onEdit={inferred ? undefined : () => onEdit(assertion)}
          onDelete={inferred ? undefined : () => onDelete(assertion)}
          deleting={deletingId.has(assertion.id)}
          isViewOnly={isViewOnly}
          onViewOnlyAction={onViewOnlyAction}
          onNavigate={onNavigate}
          title={inferred ? "Inferred by reasoner (read-only)" : undefined}
        >
          {tone === "negative" && <span className="mr-1.5 font-semibold text-red-700">NOT</span>}
          <span className={`font-semibold ${colors.name}${strike(assertion.propertyIri)}`}>{assertion.propertyLabel}</span>
          <span className="mx-1.5 text-gray-400">{assertion.isObjectProperty ? "→" : "="}</span>
          <span className={colors.value + (assertion.isObjectProperty ? strike(assertion.targetIri) : "")}>
            {assertion.isObjectProperty ? assertion.targetLabel || assertion.targetIri?.split("#").pop() : <AssertionLiteral assertion={assertion} />}
          </span>
          {inferred && <span className="ml-1.5 text-[9px] font-semibold uppercase text-amber-700">inferred</span>}
        </AssertionRow>
      ))}
    </>
  );
}
