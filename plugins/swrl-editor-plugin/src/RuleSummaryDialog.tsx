import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart2, X } from 'lucide-react';
import { rt } from './resultsTheme';
import apiClient from './apiClient';
import { withDraft } from './ruleModel';
import type { ExecutionResponse, RuleSummaryRow, SwrlRule } from './types';
import {
  FILTER_LABELS, SummaryFilter, applyFilter, factCount, filterCounts, rowAction, rowKind, rowNote, ruleCount,
  ruleFactTotal, sharedFactsNote, sortedRows, standardFactTotal, summarySubtitle, visibleFilters,
} from './ruleSummary';

interface AtomReport { text: string; status: string; detail?: string }
interface WhyNotResult { result: string; summary?: string; atoms?: AtomReport[] }

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const ATOM_STATUS: Record<string, string> = { satisfied: 'met', failed: 'not met', unsupported: 'cannot check', not_evaluated: 'not checked' };
const shortName = (iri: string): string => iri.split(/[#/]/).pop() || iri;

export const RuleSummaryButton: React.FC<{ results: ExecutionResponse; onOpen: () => void }> = ({ results, onOpen }) => {
  if (!results.ruleSummary || results.ruleSummary.rules.length === 0) return null;
  const n = ruleCount(results);
  return (
    <button type="button" onClick={onOpen} className="ml-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-lg font-semibold"
      style={rt.buttonPrimary} data-testid="rule-summary-button" aria-haspopup="dialog">
      <BarChart2 size={14} aria-hidden="true" />
      Rule summary · {n.toLocaleString()} rule{n === 1 ? '' : 's'}
    </button>
  );
};

const WhyNotDetail: React.FC<{ projectId: string; ruleId: string; row: RuleSummaryRow; draftMode: boolean; draftUserId?: string }> = ({ projectId, ruleId, row, draftMode, draftUserId }) => {
  const [result, setResult] = useState<WhyNotResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const individual = row.closestIndividual;

  useEffect(() => {
    if (!individual) return;
    let cancelled = false;
    apiClient.post<WhyNotResult>(withDraft(`/api/swrl/${projectId}/rules/${encodeURIComponent(ruleId)}/why-not`, draftMode, draftUserId), { individual })
      .then(res => { if (!cancelled) setResult(res); })
      .catch(() => { if (!cancelled) setError('Checking this rule failed. Please try again.'); });
    return () => { cancelled = true; };
  }, [projectId, ruleId, individual, draftMode, draftUserId]);

  if (!individual) {
    return <p className="text-sm" style={rt.value}>{row.note ? `Nothing in the results matches ${row.note}, so this rule had nothing to work with.` : 'Nothing in the results matches the first condition of this rule.'}</p>;
  }
  if (error) return <p className="text-sm" role="alert" style={rt.value}>{error}</p>;
  if (!result) return <p className="text-sm" style={rt.label}>Checking {shortName(individual)}…</p>;
  return (
    <div className="space-y-1 text-sm" data-testid="why-not-detail">
      <p style={rt.value}>Checked {shortName(individual)}, the individual that came closest{result.summary ? `: ${result.summary}` : ''}</p>
      <ul className="space-y-1">
        {(result.atoms ?? []).map((atom, i) => (
          <li key={i} className="text-xs" style={atom.status === 'failed' ? rt.value : rt.label}>
            <span className="font-mono">{atom.text}</span> · {ATOM_STATUS[atom.status] ?? atom.status.replace(/_/g, ' ')}
            {atom.detail ? ` · ${atom.detail}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
};

interface DialogProps {
  projectId: string;
  results: ExecutionResponse;
  rules: SwrlRule[];
  draftMode?: boolean;
  draftUserId?: string;
  onClose: () => void;
  onShowFacts: (ruleName: string) => void;
  onFindFacts: (ruleName: string) => void;
}

export const RuleSummaryDialog: React.FC<DialogProps> = ({ projectId, results, rules, draftMode = false, draftUserId, onClose, onShowFacts, onFindFacts }) => {
  const data = results.ruleSummary;
  const [filter, setFilter] = useState<SummaryFilter>('all');
  const [whyOpen, setWhyOpen] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rows = useMemo(() => sortedRows(data?.rules ?? []), [data]);
  const counts = useMemo(() => filterCounts(rows), [rows]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => { opener?.focus?.(); };
  }, []);

  if (!data) return null;
  const ruleTotal = ruleFactTotal(results);
  const standardTotal = standardFactTotal(results);
  const shared = sharedFactsNote(data, ruleTotal);
  const ruleIdFor = (row: RuleSummaryRow): string => rules.find(r => r.ruleName === row.ruleName)?.id ?? row.ruleId ?? row.ruleName;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const actionFor = (row: RuleSummaryRow) => {
    const action = rowAction(row);
    if (!action) return null;
    const label = action === 'whyNot' ? 'Why not?' : 'Show facts';
    const onClick = action === 'whyNot' ? () => setWhyOpen(prev => (prev === row.ruleName ? null : row.ruleName))
      : action === 'find' ? () => onFindFacts(row.ruleName) : () => onShowFacts(row.ruleName);
    return (
      <button type="button" onClick={onClick} className="text-sm font-semibold underline" style={rt.link}
        aria-expanded={action === 'whyNot' ? whyOpen === row.ruleName : undefined} aria-label={`${label} ${row.ruleName}`}>
        {label}
      </button>
    );
  };

  const rowStyle = (row: RuleSummaryRow): React.CSSProperties => {
    const kind = rowKind(row);
    if (kind === 'none') return { backgroundColor: 'var(--warning-tint)', borderTop: '1px solid var(--divider)' };
    return { borderTop: '1px solid var(--divider)' };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4" style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="rule-summary-title" onKeyDown={onKeyDown}
        className="w-full max-w-3xl rounded-xl shadow-xl flex flex-col overflow-hidden" style={{ ...rt.panel, maxHeight: 'calc(100vh - 2rem)' }}
        data-testid="rule-summary-dialog">
        <header className="flex items-start gap-x-3 gap-y-2 px-6 py-4" style={rt.panelHeader}>
          <div className="flex flex-col gap-1">
            <h2 id="rule-summary-title" className="text-lg font-bold" style={rt.heading}>Rule summary</h2>
            <span className="text-sm" style={rt.label}>{summarySubtitle(results)}</span>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="ml-auto p-2 rounded-lg" style={rt.button}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="grid gap-3 px-6 py-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', borderBottom: '1px solid var(--border)' }}>
          <div className="rounded-lg px-4 py-3" style={{ ...rt.card, border: '1px solid var(--text-primary)' }} data-testid="summary-rule-facts">
            <span className="block text-2xl font-bold" style={rt.value}>{ruleTotal.toLocaleString()}</span>
            <span className="block font-semibold" style={rt.value}>facts from your rules</span>
            {shared && <span className="block text-xs mt-1" style={rt.label}>{shared}</span>}
          </div>
          {standardTotal !== null && (
            <div className="rounded-lg px-4 py-3" style={rt.card} data-testid="summary-standard-facts">
              <span className="block text-2xl font-bold" style={rt.value}>{standardTotal.toLocaleString()}</span>
              <span className="block font-semibold" style={rt.value}>from standard reasoning</span>
              {(data.followOnFacts ?? 0) > 0 && (
                <span className="block text-xs mt-1" style={rt.label}>{data.followOnFacts!.toLocaleString()} of these build on facts from your rules</span>
              )}
            </div>
          )}
        </div>

        {!data.exact && (
          <p className="px-6 pt-3 text-xs" style={rt.label} data-testid="summary-guess-note">
            Some facts could not be traced to one rule. For those, “could come from” means the rule concludes facts of that kind, not that it was confirmed.
          </p>
        )}

        <div className="flex flex-wrap gap-2 px-6 pt-3 pb-2" role="group" aria-label="Show rules">
          {visibleFilters(counts).map(key => (
            <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key}
              className="px-3 py-1 rounded-full text-sm" style={filter === key ? rt.chipOn : rt.chip}>
              {FILTER_LABELS[key]} {counts[key].toLocaleString()}
            </button>
          ))}
        </div>

        <div className="overflow-auto px-2">
          <table className="w-full text-sm min-w-[560px] max-sm:min-w-0 max-sm:[&_td]:px-2 max-sm:[&_th]:px-2" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide" style={rt.label}>
                <th scope="col" className="px-4 py-2 font-semibold">Rule</th>
                <th scope="col" className="px-3 py-2 font-semibold text-right">Facts</th>
                <th scope="col" className="px-4 py-2 font-semibold">Result</th>
                <th scope="col" className="px-4 py-2"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {applyFilter(rows, filter).map(row => (
                <React.Fragment key={row.ruleName}>
                  <tr style={rowStyle(row)} data-testid="summary-row" data-kind={rowKind(row)}>
                    <td className="px-4 py-2 font-mono wrap-anywhere" style={rt.value}>{row.ruleName}</td>
                    <td className="px-3 py-2 text-right font-bold" style={rowKind(row) === 'nothingNew' ? rt.muted : rt.value}>
                      {rowKind(row) === 'possible' && factCount(row) > 0 ? `up to ${factCount(row).toLocaleString()}` : factCount(row).toLocaleString()}
                    </td>
                    <td className="px-4 py-2" style={rowKind(row) === 'nothingNew' ? rt.muted : rt.value}>{rowNote(row)}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">{actionFor(row)}</td>
                  </tr>
                  {whyOpen === row.ruleName && (
                    <tr style={{ backgroundColor: 'var(--warning-tint)' }}>
                      <td colSpan={4} className="px-6 pb-3">
                        <WhyNotDetail projectId={projectId} ruleId={ruleIdFor(row)} row={row} draftMode={draftMode} draftUserId={draftUserId} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3" style={rt.divider}>
          <span className="text-xs flex-1" style={{ ...rt.label, flexBasis: 320 }}>
            “Show facts” closes this and shows only that rule’s facts in Inferred Axioms. “Why not?” shows which part of the rule found no match.
          </span>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg font-semibold" style={rt.buttonPrimary}>Close</button>
        </footer>
      </div>
    </div>
  );
};
