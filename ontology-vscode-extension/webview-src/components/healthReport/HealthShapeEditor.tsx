import React, { useCallback, useId, useState } from "react";
import { useHealthShapes } from "../../hooks/useHealthShapes";
import { SHAPES_MAX_CHARS, type ShapesErrorKind } from "../../services/healthShapesService";
import { isDesktop } from "../../utils/desktop";
import HealthShapeSummaryList from "./HealthShapeSummaryList";
import ShapeRulesDialog from "./ShapeRulesDialog";
import ShapeRulesPanel from "./ShapeRulesPanel";
import ShapeRulesTabs, { type ShapeTab } from "./ShapeRulesTabs";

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
  const closeDialog = useCallback(() => setOpen(false), []);
  const { load, reload, save } = useHealthShapes(projectId, draft, open);
  const [text, setText] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ShapesErrorKind | null>(null);
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<ShapeTab>("plain");
  const [copied, setCopied] = useState(false);
  const fieldId = useId();
  const values = load.kind === "ready" ? load.values : null;
  const current = values && values.length === 1 ? values[0] : null;
  const tooLong = text !== null && text.length > SHAPES_MAX_CHARS;
  const dirty = text !== null && text !== (base ?? "");

  const startEdit = () => {
    setText(current ?? "");
    setBase(current);
    setError(null);
    setSaved(false);
    setTab("edit");
  };

  const leaveEdit = () => {
    setText(null);
    setTab("plain");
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
    leaveEdit();
    setSaved(true);
    onSaved?.();
  };

  const reloadAfterStale = () => {
    setText(null);
    setError(null);
    reload();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const editor = () => (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor={fieldId} className="text-xs">Shape rules (Turtle)</label>
        <textarea
          id={fieldId}
          value={text ?? ""}
          onChange={(event) => setText(event.target.value)}
          spellCheck={false}
          rows={18}
          className="w-full rounded-md border px-2 py-1.5 font-mono text-xs"
          style={{ borderColor: tooLong ? "var(--error)" : "var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
        />
        <div className="text-xs" style={{ color: tooLong ? "var(--hr-err-text)" : "var(--text-tertiary)" }}>
          {(text ?? "").length.toLocaleString()} of {SHAPES_MAX_CHARS.toLocaleString()} characters
          {tooLong ? ". Shorten the rules before saving." : ""}
        </div>
        {error && <p className="m-0" role="alert" style={{ color: "var(--hr-err-text)" }}>{SHAPE_MESSAGES[error]}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} style={primaryStyle} disabled={saving || tooLong || !(text ?? "").trim()} onClick={() => void submit()}>
            {saving ? "Saving…" : "Save shape rules"}
          </button>
          {error === "STALE" ? (
            <button type="button" className={buttonClass} style={buttonStyle} onClick={reloadAfterStale}>Reload</button>
          ) : (
            <button type="button" className={buttonClass} style={buttonStyle} disabled={saving} onClick={leaveEdit}>Cancel</button>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--hr-ok-text)" }}>Live preview, updates as you type</div>
        <HealthShapeSummaryList projectId={projectId} text={text} />
      </div>
    </div>
  );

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
    if (tab === "edit" && text !== null) {
      return editor();
    }
    return (
      <div className="flex flex-col gap-3">
        {saved && (
          <div role="status" className="flex flex-wrap items-center gap-2" style={{ color: "var(--hr-ok-text)" }}>
            <span>{desktop ? "Shape rules saved in your working copy. Save the ontology, then check again." : "Shape rules saved. Check again to see the results."}</span>
            {!desktop && <button type="button" className={buttonClass} style={buttonStyle} onClick={onCheck}>Check again</button>}
          </div>
        )}
        {current === null ? (
          <p className="m-0">No shape rules yet.</p>
        ) : tab === "text" ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
              <span>Turtle &middot; {current.length.toLocaleString()} of {SHAPES_MAX_CHARS.toLocaleString()} characters</span>
              <button type="button" className={`${buttonClass} ml-auto`} style={buttonStyle} onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
            </div>
            <pre className="m-0 max-h-[60vh] overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap" style={{ borderColor: "var(--border)" }}>{current}</pre>
          </div>
        ) : (
          <ShapeRulesPanel projectId={projectId} text={current} />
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

  const title = `Shape rules${draft ? " in my draft" : ""}`;
  const tabs = (
    <ShapeRulesTabs tab={tab} editable={editable} dirty={dirty} onSelect={(value) => (value === "edit" && text === null ? startEdit() : setTab(value))} />
  );
  return (
    <div className="flex flex-col gap-2 rounded-md border px-3 py-2.5 text-[13px]" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>
      <div className="flex min-w-0 flex-col">
        <span className="font-medium" style={{ color: "var(--text-primary)" }}>{title}</span>
        <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>The checks your data must pass</span>
      </div>
      <button type="button" className={`${buttonClass} w-full`} style={buttonStyle} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {editable ? "View and edit rules" : "View rules"}
      </button>
      {open && <ShapeRulesDialog title={title} tabs={tabs} onClose={closeDialog}><div>{body()}</div></ShapeRulesDialog>}
    </div>
  );
}
