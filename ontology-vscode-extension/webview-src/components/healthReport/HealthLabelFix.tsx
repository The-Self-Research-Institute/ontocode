import React, { useState } from "react";
import { isValidLanguageTag, suggestLabel } from "../../utils/healthLabelSuggestion";

interface HealthLabelFixProps {
  entityIri: string;
  onSave: (label: string, language: string) => Promise<void>;
  onCancel: () => void;
}

const fieldStyle: React.CSSProperties = {
  borderColor: "var(--border)",
  background: "var(--bg)",
  color: "var(--text-primary)",
};

export default function HealthLabelFix({ entityIri, onSave, onCancel }: HealthLabelFixProps) {
  const [label, setLabel] = useState(() => suggestLabel(entityIri));
  const [language, setLanguage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = label.trim();
  const tag = language.trim();
  const valid = trimmed.length > 0 && isValidLanguageTag(tag);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed, tag);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "The label could not be added.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2" aria-label="Add a label">
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-1 min-w-[160px] flex-col gap-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
          Label (rdfs:label)
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            autoFocus
            className="rounded-md border px-2 py-1.5 text-[13px] min-h-[44px] sm:min-h-[32px]"
            style={fieldStyle}
          />
        </label>
        <label className="flex w-24 flex-col gap-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
          Language
          <input
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            placeholder="en"
            aria-invalid={!isValidLanguageTag(tag)}
            className="rounded-md border px-2 py-1.5 text-[13px] min-h-[44px] sm:min-h-[32px]"
            style={fieldStyle}
          />
        </label>
      </div>
      {error && (
        <div role="alert" className="text-xs" style={{ color: "var(--hr-err-text)" }}>
          {error}
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid || saving}
          className="rounded-md border px-2.5 py-1.5 text-[13px] font-medium min-h-[44px] sm:min-h-[32px] disabled:opacity-60 disabled:cursor-not-allowed"
          style={{ background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" }}
        >
          {saving ? "Adding…" : "Add label"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-md border px-2.5 py-1.5 text-[13px] min-h-[44px] sm:min-h-[32px]"
          style={{ borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--text-secondary)" }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
