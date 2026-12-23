import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import apiClient from '../../services/apiClient';
import { localStorage } from '../../utils/appStorage';
import { withDraftScope } from '../../utils/draftScope';
import { dispatchCollaborationNavigate } from '../../utils/collaborationNavigation';
import {
  PROPERTY_USAGE_SECTIONS,
  classUsageNavType,
  isNavigableIri,
  usageNavType,
  usageSectionKey,
} from '../../utils/propertyUsage';
import { usageRows } from '../details/ClassUsageTab';

export type DeprecatedKind = 'class' | 'objectProperty' | 'dataProperty' | 'annotationProperty' | 'individual';

const INDIVIDUAL_GROUPS: Record<string, string> = {
  assertion: 'Used as a value in',
  same: 'Same as',
  different: 'Different from',
  annotation: 'Used as an annotation value',
};

const ANNOTATION_PROPERTY_GROUPS: Record<string, string> = {
  annotation: 'Used as a note on',
  subproperty: 'Sub-properties',
  superproperty: 'Parent properties',
};

interface DeprecateResultDialogProps {
  result: { id: string; label: string; kind: DeprecatedKind } | null;
  projectId?: string;
  onClose: () => void;
}

interface UsageRow {
  group: string;
  iri?: string;
  label: string;
  navType: string | null;
}

const CLASS_GROUPS: Record<string, string> = {
  subclass: 'Subclasses',
  instance: 'Instances',
  domain: 'Domain of',
  range: 'Range of',
  restriction: 'Used in restrictions',
  equivalent: 'Equivalent classes',
  disjoint: 'Disjoint with',
  union: 'Used in unions',
  intersection: 'Used in intersections',
  annotation: 'Used as an annotation value',
  superclass: 'Parent classes',
};

const MAX_ROWS = 50;

const DeprecateResultDialog: React.FC<DeprecateResultDialogProps> = ({ result, projectId, onClose }) => {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!result || !projectId) return;
    let cancelled = false;
    setRows([]);
    setFailed(false);
    setLoading(true);

    const load = async () => {
      try {
        if (result.kind === 'class') {
          const response = await apiClient.get<any>(
            withDraftScope(`/api/ontology/classes/usage/${projectId}?classIri=${encodeURIComponent(result.id)}`),
          );
          const items = usageRows(response?.data?.data ?? response?.data ?? response);
          const list = items
            .filter((item) => item.type in CLASS_GROUPS)
            .map((item) => ({
              group: CLASS_GROUPS[item.type],
              iri: item.subject,
              label: item.subjectLabel || item.subject,
              navType: classUsageNavType(item.type, item.subject),
            }));
          if (!cancelled) setRows(list);
        } else if (result.kind === 'individual') {
          const response = await apiClient.get<any>(
            withDraftScope(`/api/ontology/individuals/usage/${projectId}?individualIri=${encodeURIComponent(result.id)}`),
          );
          const items = response?.data?.data ?? response?.data ?? response;
          const list = (Array.isArray(items) ? items : [])
            .filter((item: any) => item.subject !== result.id)
            .map((item: any) => ({
              group: INDIVIDUAL_GROUPS[item.type] || item.type,
              iri: item.subject,
              label: item.subjectLabel || item.subject || '',
              navType: item.type !== 'annotation' && isNavigableIri(item.subject) ? 'individual' : null,
            }));
          if (!cancelled) setRows(list);
        } else if (result.kind === 'annotationProperty') {
          const response = await apiClient.get<any>(
            withDraftScope(`/api/ontology/annotation-properties/${projectId}/usage?propertyIri=${encodeURIComponent(result.id)}`),
          );
          const items = response?.data?.data ?? response?.data ?? response;
          const list = (Array.isArray(items) ? items : [])
            .filter((item: any) => item.type !== 'declaration' && item.subject !== result.id)
            .map((item: any) => ({
              group: ANNOTATION_PROPERTY_GROUPS[item.type] || item.type,
              iri: item.subject,
              label: item.subjectLabel || item.subject || item.value || '',
              navType: null,
            }));
          if (!cancelled) setRows(list);
        } else {
          const isData = result.kind === 'dataProperty';
          const response = await apiClient.get<any>(
            withDraftScope(`/api/ontology/properties/usage/${projectId}`),
            { propertyIri: result.id },
          );
          const items = response?.data?.data ?? response?.data ?? response;
          const list = (Array.isArray(items) ? items : []).map((item: any) => {
            const key = usageSectionKey(item.type);
            const section = PROPERTY_USAGE_SECTIONS.find((s) => s.key === key);
            return {
              group: section ? section.label : item.type,
              iri: item.subject,
              label: item.subjectLabel || item.subject || item.value || '',
              navType: isNavigableIri(item.subject) ? usageNavType(key, isData) : null,
            };
          });
          if (!cancelled) setRows(list);
        }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [result, projectId]);

  if (!result) return null;

  const shown = rows.slice(0, MAX_ROWS);
  const groups = shown.reduce<Record<string, UsageRow[]>>((acc, row) => {
    (acc[row.group] = acc[row.group] || []).push(row);
    return acc;
  }, {});

  const open = (row: UsageRow) => {
    if (!projectId || !row.iri || !row.navType) return;
    dispatchCollaborationNavigate({ projectId, entityIRI: row.iri, entityType: row.navType });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden border border-gray-200">
        <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
          <h3 className="text-sm font-bold text-gray-800">
            “{result.label || result.id}” is deprecated
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-gray-700 max-h-[60vh] overflow-y-auto">
          <p className="text-gray-500">
            {localStorage.getItem('ontocode.showDeprecatedEntities') === 'true'
              ? 'It is now shown crossed out in the tree.'
              : 'It is now hidden in the tree. Use View > Show deprecated entities to see it.'}
          </p>
          {loading && <p className="text-gray-500">Checking what still uses it…</p>}
          {failed && <p className="text-red-600">Could not load where it is used. Open its Usage tab to check.</p>}
          {!loading && !failed && rows.length === 0 && (
            <p className="text-gray-600">Nothing else uses it.</p>
          )}
          {!loading && !failed && rows.length > 0 && (
            <>
              <p className="text-gray-600">{result.label || result.id} is still linked to these terms. You can review them.</p>
              {Object.entries(groups).map(([group, list]) => (
                <div key={group} className="space-y-1">
                  <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">{group}</div>
                  {list.map((row, index) => (
                    row.navType ? (
                      <button
                        key={`${row.iri}-${index}`}
                        onClick={() => open(row)}
                        className="block text-left text-blue-700 hover:underline"
                      >
                        {row.label}
                      </button>
                    ) : (
                      <div key={`${row.iri}-${index}`}>{row.label}</div>
                    )
                  ))}
                </div>
              ))}
              {rows.length > MAX_ROWS ? (
                <p className="text-gray-500">
                  And {rows.length - MAX_ROWS} more. See the Usage tab for the full list.
                </p>
              ) : (
                <p className="text-gray-500">See the Usage tab for full details.</p>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end px-4 py-3 bg-gray-50 border-t">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-sm shadow-xs transition-all"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeprecateResultDialog;
