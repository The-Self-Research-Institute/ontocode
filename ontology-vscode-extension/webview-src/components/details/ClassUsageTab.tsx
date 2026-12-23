import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import apiClient from '../../services/apiClient';
import { COMMITTED_CHANGE_EVENT, type CommittedChange } from '../../utils/committedChange';
import { withDraftScope } from '../../utils/draftScope';
import { classUsageNavType } from '../../utils/propertyUsage';
import { useStrikeDeprecated } from './common';

interface UsageItem {
  type: string;
  subject: string;
  subjectLabel?: string;
  predicate?: string;
  object?: string;
  context?: string;
}

const desktopGroups: Record<string, string> = {
  superClasses: 'superclass', subClasses: 'subclass', equivalentClasses: 'equivalent',
  disjointClasses: 'disjoint', restrictions: 'restriction', domainOf: 'domain',
  rangeOf: 'range', instances: 'instance', annotations: 'annotation', classAnnotations: 'annotation_on_class',
};

export function usageRows(data: unknown): UsageItem[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object' || !Object.keys(data).some(key => key in desktopGroups)) {
    throw new Error('Unexpected Class Usage response');
  }
  return Object.entries(data).flatMap(([group, rows]) => {
    const type = desktopGroups[group];
    if (!type || !Array.isArray(rows)) return [];
    return rows.map(row => ({ type, subject: row.iri, subjectLabel: row.label, context: row.context ?? row.property }));
  });
}

const ClassUsageTab: React.FC<{
  classIri: string;
  projectId: string;
  label: string;
  active: boolean;
  onNavigate?: (iri: string, type: string) => void;
}> = ({ classIri, projectId, label, active, onNavigate }) => {
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [usages, setUsages] = useState<UsageItem[]>([]);
  const [filter, setFilter] = useState('');
  const [showTypes, setShowTypes] = useState({
    instance: true,
    subclass: true,
    superclass: true,
    disjoint: true,
    domain: true,
    range: true,
    restriction: true,
    equivalent: true,
    union: true,
    intersection: true,
    annotation: true,
    annotation_on_class: true
  });

  const usageAbortRef = React.useRef<AbortController | null>(null);

  useEffect(() => () => usageAbortRef.current?.abort(), []);

  const loadUsages = async () => {
    usageAbortRef.current?.abort();
    setLoading(true);
    setErrorMessage('');
    const controller = new AbortController();
    usageAbortRef.current = controller;
    const watchdog = setTimeout(() => {
      if (usageAbortRef.current !== controller) return;
      controller.abort();
      setLoading(false);
      setErrorMessage('The Usage request timed out.');
    }, 30_000);
    try {
      const response = await apiClient.get<any>(
        withDraftScope(`/api/ontology/classes/usage/${projectId}?classIri=${encodeURIComponent(classIri)}`),
        undefined,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setUsages(usageRows(response?.data?.data ?? response?.data ?? response));
      setLoaded(true);
    } catch (error: any) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      console.error('Failed to load usage data:', error);
      setErrorMessage('Could not load usage for this class.');
    } finally {
      clearTimeout(watchdog);
      if (usageAbortRef.current === controller) setLoading(false);
    }
  };

  useEffect(() => {
    const invalidate = (event: Event) => {
      if ((event as CustomEvent<CommittedChange>).detail?.projectId !== projectId) return;
      usageAbortRef.current?.abort();
      usageAbortRef.current = null;
      setLoading(false);
      setLoaded(false);
      setErrorMessage('');
    };
    window.addEventListener(COMMITTED_CHANGE_EVENT, invalidate);
    return () => window.removeEventListener(COMMITTED_CHANGE_EVENT, invalidate);
  }, [projectId]);

  useEffect(() => {
    if (active && !loaded && !loading && !errorMessage) {
      void loadUsages();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, classIri, projectId, loaded, loading, errorMessage]);

  const strike = useStrikeDeprecated();
  const name = (iri: string | undefined, text: string | undefined) => (
    <span className={strike(iri).trim() || undefined}>{text || iri}</span>
  );
  const sentence = (usage: UsageItem): React.ReactNode => {
    const other = name(usage.subject, usage.subjectLabel);
    const self = name(classIri, label);
    switch (usage.type) {
      case 'subclass': return <>{other} SubClassOf {self}</>;
      case 'superclass': return <>{self} SubClassOf {other}</>;
      case 'equivalent': return <>{self} EquivalentTo {other}</>;
      case 'disjoint': return <>{self} DisjointWith {other}</>;
      case 'instance': return <>{other} Type {self}</>;
      case 'domain': return <>{other} Domain {self}</>;
      case 'range': return <>{other} Range {self}</>;
      case 'annotation_on_class': return <>{self} {usage.subjectLabel} "{usage.context}"</>;
      default: return usage.context;
    }
  };

  const filteredUsages = usages.filter(u =>
    (u.subjectLabel || u.subject || '').toLowerCase().includes(filter.toLowerCase()) &&
    showTypes[u.type as keyof typeof showTypes] !== false
  );
  const usagesByType = {
    instance: filteredUsages.filter(u => u.type === 'instance'),
    subclass: filteredUsages.filter(u => u.type === 'subclass'),
    superclass: filteredUsages.filter(u => u.type === 'superclass'),
    disjoint: filteredUsages.filter(u => u.type === 'disjoint'),
    domain: filteredUsages.filter(u => u.type === 'domain'),
    range: filteredUsages.filter(u => u.type === 'range'),
    restriction: filteredUsages.filter(u => u.type === 'restriction'),
    equivalent: filteredUsages.filter(u => u.type === 'equivalent'),
    union: filteredUsages.filter(u => u.type === 'union'),
    intersection: filteredUsages.filter(u => u.type === 'intersection'),
    annotation: filteredUsages.filter(u => u.type === 'annotation'),
    annotation_on_class: filteredUsages.filter(u => u.type === 'annotation_on_class')
  };

  if (!loaded && !loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[200px] py-12 p-6 text-center">
        {errorMessage ? (
          <>
            <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 max-w-sm">
              {errorMessage}
            </div>
            <button
              onClick={loadUsages}
              data-testid="load-usage-btn"
              className="px-4 py-2 text-sm rounded-sm bg-amber-600 text-white hover:bg-amber-700"
            >
              Retry
            </button>
          </>
        ) : (
          <div className="text-sm text-gray-500">Loading usage information...</div>
        )}
      </div>
    );
  }

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">Loading usage information...</div>;
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-2 border-b border-gray-200 space-y-2">
        <div className="text-xs text-gray-600">
          Found <span className="font-bold text-purple-600">{usages.length}</span> uses of <span className="font-semibold">{label}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Filter usages..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full pl-7 pr-2 py-1 text-xs rounded-sm focus:outline-hidden theme-input"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.instance} onChange={(e) => setShowTypes({...showTypes, instance: e.target.checked})} className="w-3 h-3" />
            <span>instances ({usagesByType.instance.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.subclass} onChange={(e) => setShowTypes({...showTypes, subclass: e.target.checked})} className="w-3 h-3" />
            <span>subclasses ({usagesByType.subclass.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.superclass} onChange={(e) => setShowTypes({...showTypes, superclass: e.target.checked})} className="w-3 h-3" />
            <span>superclasses ({usagesByType.superclass.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.disjoint} onChange={(e) => setShowTypes({...showTypes, disjoint: e.target.checked})} className="w-3 h-3" />
            <span>disjoints ({usagesByType.disjoint.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.domain} onChange={(e) => setShowTypes({...showTypes, domain: e.target.checked})} className="w-3 h-3" />
            <span>domains ({usagesByType.domain.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.range} onChange={(e) => setShowTypes({...showTypes, range: e.target.checked})} className="w-3 h-3" />
            <span>ranges ({usagesByType.range.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.restriction} onChange={(e) => setShowTypes({...showTypes, restriction: e.target.checked})} className="w-3 h-3" />
            <span>restrictions ({usagesByType.restriction.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.equivalent} onChange={(e) => setShowTypes({...showTypes, equivalent: e.target.checked})} className="w-3 h-3" />
            <span>equivalent ({usagesByType.equivalent.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.union} onChange={(e) => setShowTypes({...showTypes, union: e.target.checked})} className="w-3 h-3" />
            <span>unions ({usagesByType.union.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.intersection} onChange={(e) => setShowTypes({...showTypes, intersection: e.target.checked})} className="w-3 h-3" />
            <span>intersections ({usagesByType.intersection.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.annotation} onChange={(e) => setShowTypes({...showTypes, annotation: e.target.checked})} className="w-3 h-3" />
            <span>annotations ({usagesByType.annotation.length})</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showTypes.annotation_on_class} onChange={(e) => setShowTypes({...showTypes, annotation_on_class: e.target.checked})} className="w-3 h-3" />
            <span>class annotations ({usagesByType.annotation_on_class.length})</span>
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {filteredUsages.length === 0 ? (
          <div className="text-xs text-gray-400 italic text-center py-4">No usages found</div>
        ) : (
          <div className="space-y-1">
            {filteredUsages.map((usage, idx) => (
              <div key={idx} className="p-2 bg-gray-50 rounded-sm border border-gray-200 hover:bg-gray-100">
                <div className="flex items-start gap-2">
                  <span className="text-xs font-semibold text-orange-600 uppercase min-w-[80px]">{usage.type}</span>
                  <div className="flex-1 text-xs">
                    {onNavigate && classUsageNavType(usage.type, usage.subject) ? (
                      <button type="button" className="font-mono text-purple-700 hover:underline text-left"
                        onClick={() => onNavigate(usage.subject, classUsageNavType(usage.type, usage.subject)!)}>
                        {name(usage.subject, usage.subjectLabel)}
                      </button>
                    ) : (
                      <div className="font-mono text-purple-700">
                        {usage.type === 'annotation_on_class' ? usage.subjectLabel : name(usage.subject, usage.subjectLabel)}
                      </div>
                    )}
                    {sentence(usage) ? <div className="text-gray-600 mt-1">{sentence(usage)}</div> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ClassUsageTab;
