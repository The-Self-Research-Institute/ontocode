import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { rt } from './resultsTheme';
import apiClient from './apiClient';
import { axiomsPagePath } from './ruleModel';
import type { AxiomsPageResponse } from './types';
import { searchHintText } from './ruleSummary';

export function useAllFactsMatches(projectId: string, runId: string, query: string, wanted: boolean, draftMode: boolean): number | null {
  const [found, setFound] = useState<{ key: string; total: number } | null>(null);
  const key = `${runId}|${query.trim()}`;
  useEffect(() => {
    if (!wanted || !runId || !query.trim() || found?.key === key) return;
    let cancelled = false;
    apiClient.get<AxiomsPageResponse>(axiomsPagePath(projectId, runId, { offset: 0, limit: 1, kind: 'conclusions', query }, draftMode))
      .then(res => { if (!cancelled) setFound({ key, total: typeof res?.total === 'number' ? res.total : 0 }); })
      .catch(() => { if (!cancelled) setFound({ key, total: 0 }); });
    return () => { cancelled = true; };
  }, [projectId, runId, query, wanted, draftMode, key, found]);
  return wanted && found?.key === key ? found.total : null;
}

export const SearchHint: React.FC<{ query: string; inRules: number; inAll: number | null; onShow: () => void }> = ({ query, inRules, inAll, onShow }) => {
  const text = searchHintText(query, inRules, inAll);
  if (!text) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs" style={rt.label} data-testid="search-hint">
      <span>{text}</span>
      <button type="button" onClick={onShow} className="font-semibold underline" style={rt.link}>Show them</button>
    </div>
  );
};

export const RuleFilterChip: React.FC<{ ruleName: string | null; onClear: () => void }> = ({ ruleName, onClear }) => {
  if (!ruleName) return null;
  return (
    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full" style={rt.chipOn} data-testid="rule-filter-chip">
      Only {ruleName}
      <button type="button" onClick={onClear} aria-label={`Show facts from all rules, not only ${ruleName}`} className="inline-flex">
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
};
