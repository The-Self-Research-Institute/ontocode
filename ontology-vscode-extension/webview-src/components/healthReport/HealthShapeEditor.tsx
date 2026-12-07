import React, { useId, useState } from "react";
import { useHealthShapes } from "../../hooks/useHealthShapes";
import { SHAPES_MAX_CHARS, type ShapesErrorKind } from "../../services/healthShapesService";
import { isDesktop } from "../../utils/desktop";
import HealthShapeSummaryList from "./HealthShapeSummaryList";

interface HealthShapeEditorProps {
  projectId: string;
  draft: boolean;
  editable: boolean;
  onSaved?: () => void;
  onCheck: () => void;
}

const buttonStyle: React.CSSProperties = { borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" };
const primaryStyle: React.CSSProperties = { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" };
const buttonClass = "rounded-md border px-2.5 py-1.5 text-[13px] font-medium min-h-[44px] sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-60";

export const SHAPE_MESSAGES: Record<ShapesErrorKind, string> = {
  NO_ACCESS: "You don't have permission to change the shape rules.",
  BUSY: "The server is busy. Try again in a moment.",
  LOADING: "The ontology is still loading. Try again in a moment.",
  STALE: "The shape rules changed since you opened them. Reload them and try again.",
  FAILED: "Couldn't save the shape rules. Your text is still here.",
};

const LOAD_MESSAGES: Record<ShapesErrorKind, string> = {
  NO_ACCESS: "You don't have access to this project's shape rules.",
  BUSY: "The server is busy. Try again in a moment.",
  LOADING: "The ontology is still loading. Try again in a moment.",
  STALE: "Couldn't load the shape rules.",
  FAILED: "Couldn't load the shape rules.",
};

export default function HealthShapeEditor({ projectId, draft, editable, onSaved, onCheck }: HealthShapeEditorProps) {
  const desktop = isDesktop();
  const [open, setOpen] = useState(false);
  const { load, reload, save } = useHealthShapes(projectId, draft, open);
  const [text, setText] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ShapesErrorKind | null>(null);
  const [saved, setSaved] = useState(false);
  const fieldId = useId();
  const values = load.kind === "ready" ? load.values : null;
  const current = values && values.length === 1 ? values[0] : null;
  const tooLong = text !== null && text.length > SHAPES_MAX_CHARS;

  const startEdit = () => {
    setText(current ?? "");
    setBase(current);
    setError(null);
    setSaved(false);
  };

  const submit = async () => {
    if (text === null || tooLong || !text.trim()) {
      return;
    }
    setSaving(true);
    setError(null);
    const failure = await save(base, text);
    setSaving(false);
    if (failure) {
      setError(failure);
      return;
    }
    setText(null);
    setSaved(true);
    onSaved?.();
  };

  const reloadAfterStale = () => {
    setText(null);
    setError(null);
    reload();
  };

  const body = () => {
    if (load.kind === "loading" || load.kind === "closed") {
      return <p className="m-0">Loading shape rules…</p>;
    }
    if (load.kind === "error") {
      return (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <span>{LOAD_MESSAGES[load.error]}</span>
          <button type="button" className={buttonClass} style={buttonStyle} onClick={reload}>Try again</button>
        </div>
      );
    }
    if (values && values.length > 1) {
      return (
        <p className="m-0" role="alert">
          This project has {values.length} shape-rule texts. The check needs exactly one. Remove the extra ones under Ontology annotations.
        </p>
      );
    }
    if (text !== null) {
      return (
        <div className="flex flex-col gap-2">
          <HealthShapeSummaryList projectId={projectId} text={text} />
          <label htmlFor={fieldId} className="text-xs">Shape rules (Turtle)</label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            spellCheck={false}
            rows={12}
            className="w-full rounded-md border px-2 py-1.5 font-mono text-xs"
            style={{ borderColor: tooLong ? "var(--error)" : "var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
          />
          <div className="text-xs" style={{ color: tooLong ? "var(--hr-err-text)" : "var(--text-tertiary)" }}>
            {text.length.toLocaleString()} of {SHAPES_MAX_CHARS.toLocaleString()} characters
            {tooLong ? ". Shorten the rules before saving." : ""}
          </div>
          {error && <p className="m-0" role="alert" style={{ color: "var(--hr-err-text)" }}>{SHAPE_MESSAGES[error]}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} style={primaryStyle} disabled={saving || tooLong || !text.trim()} onClick={() => void submit()}>
              {saving ? "Saving…" : "Save shape rules"}
            </button>
            {error === "STALE" ? (
              <button type="button" className={buttonClass} style={buttonStyle} onClick={reloadAfterStale}>Reload</button>
            ) : (
              <button type="button" className={buttonClass} style={buttonStyle} disabled={saving} onClick={() => setText(null)}>Cancel</button>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        {saved && (
          <div role="status" className="flex flex-wrap items-center gap-2" style={{ color: "var(--hr-ok-text)" }}>
            <span>{desktop ? "Shape rules saved in your working copy. Save the ontology, then check again." : "Shape rules saved. Check again to see the results."}</span>
            {!desktop && <button type="button" className={buttonClass} style={buttonStyle} onClick={onCheck}>Check again</button>}
          </div>
        )}
        {current !== null && <HealthShapeSummaryList projectId={projectId} text={current} />}
        {current === null ? (
          <p className="m-0">No shape rules yet.</p>
        ) : (
          <pre className="m-0 max-h-48 overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap" style={{ borderColor: "var(--border)" }}>{current}</pre>
        )}
        {editable && (
          <div>
            <button type="button" className={buttonClass} style={buttonStyle} onClick={startEdit}>
              {current === null ? "Add shape rules" : "Edit shape rules"}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
      <summary
        className="cursor-pointer min-h-[44px] sm:min-h-[32px] flex flex-wrap items-center gap-x-2 rounded-md border px-2"
        style={{ color: "var(--text-primary)", borderColor: "var(--border)" }}
      >
        <span className="font-medium">Shape rules{draft ? " in my draft" : ""}</span>
        <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          {open ? "click to hide" : editable ? "click to view or edit" : "click to view"}
        </span>
      </summary>
      {open && body()}
    </details>
  );
}
