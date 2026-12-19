import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import apiClient from "../../services/apiClient";
import { DEFAULT_REPLACED_BY, deprecationSettingsUrl } from "../../utils/deprecationRelease";

const REPLACED_BY_OPTIONS = [
  { value: DEFAULT_REPLACED_BY, label: "dcterms:isReplacedBy (default)" },
  { value: "http://purl.obolibrary.org/obo/IAO_0100001", label: "IAO:replaced_by (OBO)" },
];

interface DeprecationSettingsDialogProps {
  projectId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

const DeprecationSettingsDialog: React.FC<DeprecationSettingsDialogProps> = ({ projectId, onClose, onSaved, onError }) => {
  const [value, setValue] = useState(DEFAULT_REPLACED_BY);
  const [saved, setSaved] = useState(DEFAULT_REPLACED_BY);
  const [canChange, setCanChange] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiClient
      .get<any>(deprecationSettingsUrl(projectId))
      .then((response) => {
        if (cancelled) return;
        const data = response?.data || response;
        const current = data?.replacedByProperty || DEFAULT_REPLACED_BY;
        setValue(current);
        setSaved(current);
        setCanChange(Boolean(data?.canChange));
      })
      .catch(() => {
        if (!cancelled) onError("Could not load the project's deprecation settings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const handleSave = async () => {
    if (!canChange || value === saved) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await apiClient.put(deprecationSettingsUrl(projectId), { replacedByProperty: value });
      onSaved("Deprecation settings saved");
      onClose();
    } catch {
      onError("Could not save. Only the project owner or an admin can change this.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[9999]" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <h3 className="text-base font-semibold text-gray-800">Deprecation settings</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" title="Close">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">Deprecation: "replaced by" property</label>
          <select
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={loading || !canChange}
            className={`w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent ${loading || !canChange ? "bg-gray-100 cursor-not-allowed" : ""}`}
          >
            {REPLACED_BY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-gray-500">
            Used when a term is deprecated in any file of this project. Terms deprecated earlier keep what they were saved with.
            {!loading && !canChange && " Only the project owner or an admin can change it."}
          </p>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={loading || saving || !canChange}
            className="px-4 py-2 text-sm text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeprecationSettingsDialog;
