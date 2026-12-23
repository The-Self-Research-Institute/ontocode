import React, { useEffect, useState } from 'react';
import apiClient from '../../services/apiClient';
import { withDraftScope } from '../../utils/draftScope';
import {
  PROPERTY_USAGE_SECTIONS, PropertyUsageItem, isNavigableIri, usageNavType, usageSectionKey,
} from '../../utils/propertyUsage';
import { useStrikeDeprecated } from './common';

interface Props {
  projectId: string;
  propertyIri: string;
  label: string;
  propertyIsData?: boolean;
  onNavigate?: (iri: string, type: string) => void;
}

const PropertyUsageTab: React.FC<Props> = ({ projectId, propertyIri, label, propertyIsData = false, onNavigate }) => {
  const [usageItems, setUsageItems] = useState<PropertyUsageItem[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const strike = useStrikeDeprecated();

  useEffect(() => {
    let cancelled = false;
    const loadUsage = async () => {
      setLoading(true);
      try {
        const res = await apiClient.get<any>(withDraftScope(`/api/ontology/properties/usage/${projectId}`), { propertyIri });
        const items = res?.data?.data ?? res?.data ?? res;
        if (!cancelled) setUsageItems(Array.isArray(items) ? items : []);
      } catch (error) {
        console.error('[PropertyUsageTab] Failed to load usage:', error);
        if (!cancelled) setUsageItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadUsage();
    return () => { cancelled = true; };
  }, [projectId, propertyIri]);

  const lowerQuery = query.trim().toLowerCase();
  const filtered = lowerQuery
    ? usageItems.filter(item => [item.type, item.subjectLabel, item.subject, item.targetLabel, item.target, item.value]
      .filter(Boolean).join(' ').toLowerCase().includes(lowerQuery))
    : usageItems;

  const grouped = filtered.reduce<Record<string, PropertyUsageItem[]>>((acc, item) => {
    const key = usageSectionKey(item.type);
    (acc[key] = acc[key] || []).push(item);
    return acc;
  }, {});

  const visible = PROPERTY_USAGE_SECTIONS.filter(section => grouped[section.key]?.length);

  const subjectNode = (item: PropertyUsageItem, key: string) => {
    const text = item.subjectLabel || item.subject;
    if (!text) return null;
    if (onNavigate && isNavigableIri(item.subject)) {
      return (
        <button type="button" className="font-semibold text-blue-700 hover:underline"
          onClick={() => onNavigate(item.subject!, usageNavType(key, propertyIsData))}><span className={strike(item.subject).trim() || undefined}>{text}</span></button>
      );
    }
    return <span className={'font-semibold' + strike(item.subject)}>{text}</span>;
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xs">
      <div className="px-3 py-2 border-b border-gray-200 flex items-center justify-between">
        <div className="text-xs font-semibold text-gray-700">Usage: {label}</div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter usage..."
          className="px-2 py-1 text-[11px] border rounded-sm" />
      </div>
      {loading ? (
        <div className="p-4 text-xs text-gray-500 italic">Loading usage…</div>
      ) : visible.length === 0 ? (
        <div className="p-4 text-xs text-gray-500 italic">No usage found.</div>
      ) : (
        <div className="p-3 space-y-3 text-xs">
          {visible.map(section => (
            <div key={section.key} className="space-y-1">
              <div className="font-semibold text-gray-700">{section.label} ({grouped[section.key].length})</div>
              <div className="space-y-1">
                {grouped[section.key].map((item, idx) => (
                  <div key={`${section.key}-${idx}`} className="text-[11px] text-gray-600">
                    {section.key === 'annotation' ? (
                      <span><span className={strike(propertyIri).trim() || undefined}>{label}</span> {item.predicateLabel || item.predicate} "{item.value}"</span>
                    ) : (
                      <>
                        {subjectNode(item, section.key)}
                        {item.targetLabel || item.target ? (
                          <span>{item.subjectLabel || item.subject ? ' → ' : ''}{item.targetLabel || item.target}</span>
                        ) : null}
                        {item.value ? <span className="font-mono"> {item.value}</span> : null}
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PropertyUsageTab;
