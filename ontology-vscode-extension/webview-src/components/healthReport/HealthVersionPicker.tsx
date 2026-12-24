import React from "react";

export type HealthVersion = "SAVED" | "EDITS" | "BOTH";

interface HealthVersionPickerProps {
  version: HealthVersion;
  disabled: boolean;
  onChange: (version: HealthVersion) => void;
  note?: string;
  rulesChanged?: boolean;
}

const OPTIONS: Array<{ value: HealthVersion; label: string; short: string; hint: string }> = [
  { value: "SAVED", label: "Last saved file", short: "Saved file", hint: "Uses the version on disk." },
  { value: "EDITS", label: "Current edits", short: "Current edits", hint: "Checks a snapshot of your open editor. Your file stays as it is." },
  { value: "BOTH", label: "Compare both versions", short: "Compare", hint: "Checks the saved file, then a snapshot of your edits. This may take longer." },
];

export const VERSION_ACTION: Record<HealthVersion, string> = {
  SAVED: "Check saved file",
  EDITS: "Check current edits",
  BOTH: "Compare both versions",
};

const RULES_USED: Record<HealthVersion, string> = {
  SAVED: "Rules saved in the file",
  EDITS: "Your new rules, not saved yet",
  BOTH: "Your current rules on both versions",
};

export default function HealthVersionPicker({ version, disabled, onChange, note, rulesChanged = false }: HealthVersionPickerProps) {
  const chosen = OPTIONS.find((option) => option.value === version) ?? OPTIONS[0];
  return (
    <fieldset className="health-version-picker m-0 border-0 px-3.5 pt-2 pb-1.5" disabled={disabled}>
      <legend className="sr-only">Version to check</legend>
      <div className="flex gap-0.5 rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }}>
        {OPTIONS.map((option) => {
          const on = version === option.value;
          return (
            <label key={option.value} title={option.label}
              className="flex min-h-[30px] flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-1.5 text-[13px] focus-within:outline-solid focus-within:outline-2"
              style={{ background: on ? "var(--surface-2, var(--surface-1))" : "transparent", color: on ? "var(--text-primary)" : "var(--text-secondary)", fontWeight: on ? 600 : 400, opacity: disabled ? 0.6 : 1 }}>
              <input type="radio" name="health-version" value={option.value} checked={on} className="sr-only"
                aria-label={option.label} onChange={() => onChange(option.value)} />
              {option.short}
            </label>
          );
        })}
      </div>
      <div className="mt-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
        {note ?? `${rulesChanged ? `${RULES_USED[version]}. ` : ""}${chosen.hint} Nothing runs until you press the button.`}
      </div>
    </fieldset>
  );
}
