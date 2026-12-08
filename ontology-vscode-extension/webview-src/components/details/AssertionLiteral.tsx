import React from "react";
import type { PropertyAssertion } from "../../types";
import { literalTag } from "../../utils/assertionLiteral";

export default function AssertionLiteral({ assertion }: { assertion: PropertyAssertion }) {
  const tag = literalTag(assertion);
  return (
    <>
      {assertion.targetLiteral}
      {tag && <span className="ml-1 text-[10px] opacity-70" title={assertion.lang ?? assertion.datatype}>{tag}</span>}
    </>
  );
}
