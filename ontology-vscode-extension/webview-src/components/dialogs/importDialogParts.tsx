import React from "react";
import { AlertTriangle, CheckCircle2, FileCode, Info, Loader2, XCircle } from "lucide-react";
import { ImportCheckAnswer } from "../../utils/importIri";

export const IMPORT_LIBRARIES = [
  { label: "OWL", iri: "http://www.w3.org/2002/07/owl#" },
  { label: "RDFS", iri: "http://www.w3.org/2000/01/rdf-schema#" },
  { label: "Dublin Core", iri: "http://purl.org/dc/elements/1.1/" },
  { label: "FOAF", iri: "http://xmlns.com/foaf/0.1/" },
  { label: "SKOS", iri: "http://www.w3.org/2004/02/skos/core#" },
  { label: "Schema.org", iri: "http://schema.org/" },
];

const ICONS = { ok: CheckCircle2, error: XCircle, warn: AlertTriangle, neutral: Info };

export const ToneIcon: React.FC<{ answer: ImportCheckAnswer | null; checking: boolean }> = ({ answer, checking }) => {
  if (checking) {
    return <Loader2 size={12} className="animate-spin flex-shrink-0 mt-0.5" />;
  }
  const Icon = ICONS[answer?.tone ?? "neutral"];
  return <Icon size={12} className="flex-shrink-0 mt-0.5" />;
};

export const FilePickerField: React.FC<{ onPick: (path: string) => void }> = ({ onPick }) => (
  <label
    className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed rounded cursor-pointer transition-all"
    style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
    onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--accent)")}
    onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
  >
    <FileCode size={18} />
    <div className="text-xs">
      <div className="font-medium" style={{ color: "var(--text-primary)" }}>
        Browse for local ontology file
      </div>
      <div className="text-[10px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
        Supports .owl, .rdf, .ttl, .n3, .nt files and .zip ontology packages
      </div>
    </div>
    <input
      type="file"
      accept=".owl,.rdf,.xml,.ttl,.n3,.nt,.jsonld,.zip"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) {
          onPick((file as File & { path?: string }).path || file.name);
        }
      }}
    />
  </label>
);
