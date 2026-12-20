import React, { useState } from "react";
import { AtSign, Edit2, HelpCircle, Loader2, Trash2 } from "lucide-react";
import { CopyIriButtons, ExplanationModal, useExplainEntailment, type EntailmentPayload } from "./common";
import AxiomAnnotationPanel, { type AxiomRef } from "./AxiomAnnotationPanel";

const button = "p-1 rounded-sm text-gray-400 transition-all";

interface AssertionRowProps {
  className: string;
  label: string;
  projectId: string;
  copyIri?: string;
  explain?: EntailmentPayload | null;
  axiom?: AxiomRef | null;
  onEdit?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  isViewOnly?: boolean;
  onViewOnlyAction?: () => void;
  onNavigate?: (iri: string, type: string) => void;
  title?: string;
  children: React.ReactNode;
}

export default function AssertionRow(props: AssertionRowProps) {
  const { className, label, projectId, copyIri, explain = null, axiom = null, onEdit, onDelete, deleting, isViewOnly, onViewOnlyAction, onNavigate, title, children } = props;
  const [showNotes, setShowNotes] = useState(false);
  const why = useExplainEntailment(projectId, explain);
  const guard = (action?: () => void) => (isViewOnly ? () => onViewOnlyAction?.() : action);
  const refetch = (mode: "regular" | "laconic", limit: number) => why.fetchExplainEntailment(mode, limit);

  return (
    <div title={title}>
      <div className={`group flex items-center justify-between gap-2 text-xs ${className} ${deleting ? "opacity-40" : ""}`}>
        <div className="min-w-0 flex-1 wrap-break-word">{children}</div>
        <div className="flex shrink-0 items-center gap-0.5">
          {explain && (
            <button type="button" className={`${button} hover:bg-blue-100 hover:text-blue-600`} title={`Explanation for ${label}`} aria-label="Explanation" onClick={() => why.setShowExplain(true)}>
              <HelpCircle size={14} />
            </button>
          )}
          {copyIri && <CopyIriButtons iri={copyIri} buttonClassName={`${button} hover:bg-blue-100 hover:text-blue-600`} />}
          {axiom && (
            <button type="button" className={`${button} ${showNotes ? "bg-amber-50 text-amber-600" : "hover:bg-blue-100 hover:text-blue-600"}`} title="Axiom annotations" aria-label="Axiom annotations" aria-pressed={showNotes} onClick={guard(() => setShowNotes((open) => !open))}>
              <AtSign size={14} />
            </button>
          )}
          {onEdit && (
            <button type="button" className={`${button} hover:bg-blue-100 hover:text-blue-600`} title={`Edit ${label}`} aria-label={`Edit ${label}`} onClick={guard(onEdit)}>
              <Edit2 size={14} />
            </button>
          )}
          {onDelete && (
            <button type="button" className={`${button} hover:bg-red-100 hover:text-red-600 disabled:opacity-50`} title={`Remove ${label}`} aria-label={`Remove ${label}`} disabled={deleting} onClick={guard(onDelete)}>
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>
          )}
        </div>
      </div>
      {showNotes && axiom && <AxiomAnnotationPanel axiom={axiom} title={label} />}
      {explain && (
        <ExplanationModal
          isOpen={why.showExplain}
          onClose={() => why.setShowExplain(false)}
          label={label}
          loading={why.explainLoading}
          error={why.explainError}
          justifications={why.explainJustifications}
          warnings={why.explainWarnings}
          mode={why.explainMode}
          onModeChange={(mode) => { why.setExplainMode(mode); refetch(mode, why.explainLimitAll ? 99 : why.explainLimitValue); }}
          limitAll={why.explainLimitAll}
          onLimitAllChange={(all) => { why.setExplainLimitAll(all); refetch(why.explainMode, all ? 99 : why.explainLimitValue); }}
          limitValue={why.explainLimitValue}
          onLimitCommit={(value) => { why.setExplainLimitAll(false); why.setExplainLimitValue(value); refetch(why.explainMode, value); }}
          onNavigate={onNavigate ? (iri, type) => { why.setShowExplain(false); onNavigate(iri, type); } : undefined}
        />
      )}
    </div>
  );
}
