import React from "react";

export type HealthVersion = "SAVED" | "EDITS" | "BOTH";

interface HealthVersionPickerProps {
  version: HealthVersion;
  disabled: boolean;
  onChange: (version: HealthVersion) => void;
  note?: string;
  rulesChanged?: boolean;
}

const OPTIONS: Array<{ value: HealthVersion; label: string; hint: string }> = [
  { value: "SAVED", label: "Last saved file", hint: "Uses the version on disk." },
  { value: "EDITS", label: "Current edits", hint: "Checks a snapshot of your open editor. Your file stays as it is." },
  { value: "BOTH", label: "Compare both versions", hint: "Checks the saved file, then a snapshot of your edits. This may take longer." },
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
    <fieldset className="health-version-picker m-0 border-0 px-3.5 pt-2.5 pb-0" disabled={disabled}>
      <legend className="text-xs font-semibold p-0 mb-1.5" style={{ color: "var(--text-secondary)" }}>
        Version to check
      </legend>
      <div className="flex flex-col gap-1.5">
        {OPTIONS.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-[13px] min-h-[28px] cursor-pointer">
            <input
              type="radio"
              name="health-version"
              value={option.value}
              checked={version === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
            {rulesChanged && <span className="text-[11px] rounded-full border px-1.5" style={{ color: "var(--text-tertiary)", borderColor: "var(--border)" }}>{RULES_USED[option.value]}</span>}
          </label>
        ))}
      </div>
      <div className="text-xs mt-1.5" style={{ color: "var(--text-tertiary)" }}>
        {note ?? `${chosen.hint} Nothing runs until you press the button.`}
      </div>
    </fieldset>
  );
}
