import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import axiomAnnotationService, { type AxiomAnnotation } from "../../services/axiomAnnotationService";

const COMMENT = "http://www.w3.org/2000/01/rdf-schema#comment";
const PROPERTIES: Array<[string, string]> = [
  [COMMENT, "rdfs:comment"],
  ["http://www.w3.org/2000/01/rdf-schema#label", "rdfs:label"],
  ["http://www.w3.org/2000/01/rdf-schema#seeAlso", "rdfs:seeAlso"],
  ["http://www.w3.org/2000/01/rdf-schema#isDefinedBy", "rdfs:isDefinedBy"],
  ["http://www.w3.org/2002/07/owl#deprecated", "owl:deprecated"],
];

export interface AxiomRef {
  projectId: string;
  entityIri: string;
  relatedIri: string;
  sectionName: string;
  detail?: string;
}

export default function AxiomAnnotationPanel({ axiom, title }: { axiom: AxiomRef; title: string }) {
  const [annotations, setAnnotations] = useState<AxiomAnnotation[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [property, setProperty] = useState(COMMENT);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { projectId, entityIri, relatedIri, sectionName, detail } = axiom;

  const load = useCallback(async () => {
    try {
      setAnnotations(await axiomAnnotationService.getAnnotations(projectId, entityIri, relatedIri, sectionName, detail));
      setLoadFailed(false);
    } catch {
      setAnnotations([]);
      setLoadFailed(true);
    }
  }, [projectId, entityIri, relatedIri, sectionName, detail]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setError(null);
    try {
      await axiomAnnotationService.addAnnotation(projectId, { entityIri, relatedIri, sectionName, detail, annotationProperty: property, value: value.trim() });
      setAdding(false);
      setValue("");
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.error ?? e?.message ?? "Could not save the annotation");
    }
  };

  const remove = async (annotation: AxiomAnnotation) => {
    setError(null);
    try {
      await axiomAnnotationService.deleteAnnotation(projectId, { entityIri, relatedIri, sectionName, detail, annotationProperty: annotation.property, value: annotation.value });
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.error ?? e?.message ?? "Could not remove the annotation");
    }
  };

  return (
    <div className="mx-1.5 mb-1.5 p-2 bg-amber-50 border border-amber-200 rounded-sm text-xs" onClick={(e) => e.stopPropagation()}>
      <div className="text-[10px] font-semibold text-amber-700 uppercase tracking-wide mb-1.5">Annotations for {title}</div>
      {!adding && (
        <button type="button" className="flex items-center gap-0.5 text-amber-600 hover:text-amber-800 text-[10px] mb-1" onClick={() => setAdding(true)}>
          <Plus size={11} /> Add
        </button>
      )}
      {adding && (
        <div className="mb-2 p-2 bg-white border border-amber-300 rounded-sm">
          <select aria-label="Annotation property" value={property} onChange={(e) => setProperty(e.target.value)} className="w-full mb-1 px-2 py-1 text-[10px] border border-amber-200 rounded-sm bg-white text-gray-700">
            {PROPERTIES.map(([iri, name]) => <option key={iri} value={iri}>{name}</option>)}
          </select>
          <textarea aria-label="Annotation value" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Annotation value..." rows={2} className="w-full mb-1 px-2 py-1 text-[10px] border border-amber-200 rounded-sm bg-white text-gray-700 resize-none" />
          <div className="flex justify-end gap-1">
            <button type="button" className="px-2 py-0.5 text-[10px] bg-gray-100 text-gray-600 rounded-sm hover:bg-gray-200" onClick={() => { setAdding(false); setValue(""); }}>Cancel</button>
            <button type="button" disabled={!value.trim()} className="px-2 py-0.5 text-[10px] bg-amber-500 text-white rounded-sm hover:bg-amber-600 disabled:opacity-40" onClick={save}>Save</button>
          </div>
        </div>
      )}
      {error && <div role="alert" className="text-[10px] text-red-600 mb-1">{error}</div>}
      {loadFailed && <div className="text-[10px] text-red-600 mb-1">Could not load the annotations.</div>}
      {annotations.map((annotation, index) => (
        <div key={index} className="flex items-start justify-between bg-white border border-amber-100 rounded-sm px-2 py-1 mb-1">
          <div>
            <div className="text-[10px] font-medium text-amber-700">{annotation.property.split("#").pop()}</div>
            <div className="text-[10px] text-gray-700">{annotation.value}</div>
          </div>
          <button type="button" onClick={() => remove(annotation)} className="ml-1 p-0.5 text-gray-400 hover:text-red-500" title="Remove annotation" aria-label="Remove annotation">
            <Trash2 size={10} />
          </button>
        </div>
      ))}
      {!loadFailed && annotations.length === 0 && !adding && <div className="text-[10px] text-gray-400 italic">No annotations on this axiom.</div>}
    </div>
  );
}
