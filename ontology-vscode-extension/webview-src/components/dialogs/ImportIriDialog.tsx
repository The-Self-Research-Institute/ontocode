import React, { useState } from "react";
import { Download, Info, X } from "lucide-react";
import { notificationService } from "../../services/notificationService";
import { useImportIriCheck } from "../../hooks/useImportIriCheck";
import { TONE_COLORS, addButtonLabel, blocksAdding } from "../../utils/importIri";
import { FilePickerField, IMPORT_LIBRARIES, ToneIcon } from "./importDialogParts";

export interface ImportDialogData {
  iri: string;
  isEdit: boolean;
  originalIri: string;
}

interface ImportIriDialogProps {
  data: ImportDialogData;
  onChange: (iri: string) => void;
  onClose: () => void;
  onSave: (iri: string, isEdit: boolean, originalIri: string) => void;
  isSaving: boolean;
  projectId?: string | null;
  existingImports: string[];
}

const ImportIriDialog: React.FC<ImportIriDialogProps> = ({
  data,
  onChange,
  onClose,
  onSave,
  isSaving,
  projectId,
  existingImports,
}) => {
  const [fromFilePicker, setFromFilePicker] = useState(false);
  const { answer, checking, checkNow } = useImportIriCheck(data.iri, {
    projectId,
    enabled: !fromFilePicker,
    existing: existingImports,
    originalIri: data.isEdit ? data.originalIri : undefined,
  });
  const colors = TONE_COLORS[checking || !answer ? "neutral" : answer.tone];
  const blocked = blocksAdding(answer);

  const type = (value: string) => {
    setFromFilePicker(false);
    onChange(value);
  };

  const save = () => {
    if (!data.iri.trim()) {
      notificationService.error("Validation Error", "Import IRI is required.");
      return;
    }
    if (blocked) {
      return;
    }
    onSave(data.iri, data.isEdit, data.originalIri);
  };

  return (
    <div className="fixed inset-0 z-70 bg-black/50 flex items-center justify-center">
      <div
        className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4"
        style={{ backgroundColor: "var(--surface-1)", border: "1px solid var(--border)" }}
      >
        <div
          className="px-5 py-3 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
        >
          <div className="flex items-center gap-2">
            <Download size={16} style={{ color: "var(--accent)" }} />
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              {data.isEdit ? "Edit Ontology Import" : "Import Ontology"}
            </h3>
          </div>
          <button onClick={onClose} className="text-xs hover:opacity-70" style={{ color: "var(--text-secondary)" }}>
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: "var(--text-primary)" }}>
              Import IRI or File Path
            </label>
            <div
              className="text-[11px] mb-3 p-2 rounded-sm flex items-start gap-2"
              style={{ backgroundColor: "var(--surface-2)", color: "var(--text-secondary)" }}
            >
              <Info size={12} className="shrink-0 mt-0.5" style={{ color: "var(--accent)" }} />
              <span>
                Specify the IRI of the ontology to import. This can be a web URL (http/https) or a local file path.
                Web addresses are checked while you type.
              </span>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={data.iri}
                onChange={(e) => type(e.target.value)}
                placeholder="Enter ontology IRI or file path (e.g., C:\\ontologies\\import.owl)"
                className="w-full px-3 py-2.5 text-sm border rounded-sm font-mono"
                style={{ backgroundColor: "var(--bg)", color: "var(--text-primary)", borderColor: "var(--border)" }}
                autoFocus
              />
              {(checking || answer) && (
                <div
                  role="status"
                  data-testid="import-check-status"
                  data-tone={checking ? "checking" : answer?.tone}
                  className="text-[11px] px-2 py-1.5 rounded-sm flex items-start gap-1.5"
                  style={{ color: colors.color, backgroundColor: colors.background }}
                >
                  <ToneIcon answer={answer} checking={checking} />
                  <span>{checking ? "Checking this address…" : answer?.message}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <div className="flex-1 h-px" style={{ backgroundColor: "var(--border)" }}></div>
                <span className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                  OR
                </span>
                <div className="flex-1 h-px" style={{ backgroundColor: "var(--border)" }}></div>
              </div>

              <FilePickerField
                onPick={(path) => {
                  setFromFilePicker(true);
                  onChange(path);
                }}
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-medium mb-2" style={{ color: "var(--text-primary)" }}>
              Common Ontology Libraries
            </div>
            <div className="grid grid-cols-2 gap-2">
              {IMPORT_LIBRARIES.map((ontology) => {
                const selected = data.iri === ontology.iri;
                return (
                  <button
                    key={ontology.iri}
                    onClick={() => {
                      type(ontology.iri);
                      checkNow(ontology.iri);
                    }}
                    className="px-3 py-2 text-[11px] rounded-sm text-left border transition-colors"
                    style={{
                      backgroundColor: selected ? "var(--accent-tint)" : "var(--surface-2)",
                      color: selected ? "var(--accent)" : "var(--text-primary)",
                      borderColor: selected ? "var(--accent)" : "var(--border)",
                    }}
                  >
                    <div className="font-medium">{ontology.label}</div>
                    <div className="text-[9px] font-mono mt-0.5 opacity-70 truncate">{ontology.iri}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between items-center pt-3 border-t" style={{ borderColor: "var(--border)" }}>
            <div className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
              <Info size={10} className="inline mr-1" />
              The imported ontology will be added to your imports list
            </div>
            <div className="flex gap-2">
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs rounded-sm transition-colors"
                style={{ backgroundColor: "var(--surface-3)", color: "var(--text-primary)" }}
              >
                Cancel
              </button>
              <button
                onClick={save}
                disabled={isSaving || blocked}
                className="px-4 py-2 text-xs rounded-sm transition-colors flex items-center gap-1.5 disabled:opacity-60"
                style={{ backgroundColor: "var(--accent)", color: "var(--on-accent)" }}
              >
                <Download size={12} />
                {addButtonLabel(answer, data.isEdit, isSaving)}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImportIriDialog;
