import type { ExecutionResponse, InferredAxiom, RuleSummaryData, RuleSummaryRow } from './types';
import { RuleHeads, UNIDENTIFIED_RULE, rulesProducing } from './ruleGroups';

export type RowKind = 'produced' | 'none' | 'nothingNew' | 'possible' | 'notRun';
export type SummaryFilter = 'all' | RowKind;

export const FOLLOWS_FROM_RULES = 'Follows from other rule results';
export const COULD_COME_FROM = 'Could come from';

const ORDER: RowKind[] = ['produced', 'possible', 'none', 'nothingNew', 'notRun'];

export const FILTER_LABELS: Record<SummaryFilter, string> = {
  all: 'All',
  produced: 'Produced facts',
  possible: 'Not confirmed',
  none: 'No match',
  nothingNew: 'Nothing new',
  notRun: 'Did not run',
};

export const rowKind = (row: RuleSummaryRow): RowKind => {
  switch (row.result) {
    case 'PRODUCED': return 'produced';
    case 'NO_MATCH': return 'none';
    case 'NOTHING_NEW': return 'nothingNew';
    case 'NOT_RUN': return 'notRun';
    default: return 'possible';
  }
};

export const factCount = (row: RuleSummaryRow): number => {
  const kind = rowKind(row);
  if (kind === 'produced') return row.newFacts;
  return kind === 'possible' ? row.possibleFacts : 0;
};

export const sortedRows = (rows: RuleSummaryRow[]): RuleSummaryRow[] =>
  [...rows].sort((a, b) =>
    ORDER.indexOf(rowKind(a)) - ORDER.indexOf(rowKind(b)) || factCount(b) - factCount(a) || a.ruleName.localeCompare(b.ruleName));

export const filterCounts = (rows: RuleSummaryRow[]): Record<SummaryFilter, number> => {
  const counts: Record<SummaryFilter, number> = { all: rows.length, produced: 0, possible: 0, none: 0, nothingNew: 0, notRun: 0 };
  rows.forEach(row => { counts[rowKind(row)] += 1; });
  return counts;
};

export const visibleFilters = (counts: Record<SummaryFilter, number>): SummaryFilter[] =>
  (['all', 'produced', 'none', 'nothingNew', 'possible', 'notRun'] as SummaryFilter[])
    .filter(key => key === 'all' || key === 'produced' || key === 'none' || key === 'nothingNew' || counts[key] > 0);

export const applyFilter = (rows: RuleSummaryRow[], filter: SummaryFilter): RuleSummaryRow[] =>
  filter === 'all' ? rows : rows.filter(row => rowKind(row) === filter);

const plural = (n: number, word: string): string => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

export const rowNote = (row: RuleSummaryRow): string => {
  switch (rowKind(row)) {
    case 'produced':
      return row.alreadyKnown > 0 ? `Produced new facts. ${plural(row.alreadyKnown, 'other fact')} it concluded were already known` : 'Produced new facts';
    case 'none':
      return row.note ? `No match: nothing got past ${row.note}` : 'No match: its conditions never all held';
    case 'nothingNew':
      if (row.alreadyAsserted >= row.alreadyKnown) return `Nothing new: its ${plural(row.alreadyKnown, 'fact')} are already in the ontology`;
      if (row.alreadyAsserted === 0) return `Nothing new: standard reasoning already gives these ${plural(row.alreadyKnown, 'fact')}`;
      return `Nothing new: its ${plural(row.alreadyKnown, 'fact')} were already known (${row.alreadyAsserted.toLocaleString()} in the ontology)`;
    case 'notRun':
      return row.note ? `Did not run: ${row.note}` : 'Did not run';
    default:
      return row.possibleFacts > 0
        ? `Could come from this rule, not confirmed${row.note ? ` because ${row.note}` : ''}`
        : `Not checked${row.note ? ` because ${row.note}` : ''}`;
  }
};

export type RowAction = 'show' | 'whyNot' | 'find' | null;

export const rowAction = (row: RuleSummaryRow): RowAction => {
  const kind = rowKind(row);
  if (kind === 'produced' || (kind === 'possible' && row.possibleFacts > 0)) return 'show';
  if (kind === 'none') return 'whyNot';
  return kind === 'nothingNew' && row.alreadyAsserted < row.alreadyKnown ? 'find' : null;
};

export const ruleFactTotal = (results: ExecutionResponse): number => {
  if (typeof results.counts?.ruleConclusions === 'number') return results.counts.ruleConclusions;
  return results.inferredAxioms.filter(ax => (ax.ruleNames?.length ?? 0) > 0).length;
};

export const standardFactTotal = (results: ExecutionResponse): number | null => {
  const rules = results.counts?.ruleConclusions;
  return typeof rules === 'number' ? Math.max((results.counts?.conclusions ?? 0) - rules, 0) : null;
};

export const ruleCount = (results: ExecutionResponse): number =>
  results.ruleSummary?.rules.length ?? results.executedRuleNames?.length ?? results.totalRulesExecuted ?? 0;

export const summarySubtitle = (results: ExecutionResponse): string => {
  const parts = [results.executionMode === 'selected' ? 'Selected rules' : 'Last run', plural(ruleCount(results), 'rule')];
  if (results.rounds && results.rounds > 0) parts.push(`finished in ${plural(results.rounds, 'round')}`);
  return parts.join(' · ');
};

export const sharedFactsNote = (data: RuleSummaryData, total: number): string | null => {
  const perRule = data.rules.reduce((sum, row) => sum + (rowKind(row) === 'produced' ? row.newFacts : 0), 0);
  return perRule > total ? `${(perRule - total).toLocaleString()} of these facts come from more than one rule, so the rule counts below add up to more.` : null;
};

const joinNames = (names: string[]): string =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

export const factRuleLabel = (ax: InferredAxiom, name: string, literal: string | null, heads: RuleHeads[]): string => {
  if (ax.ruleNames && ax.ruleNames.length > 0) return joinNames(ax.ruleNames);
  if (ax.possibleRuleNames && ax.possibleRuleNames.length > 0) return `${COULD_COME_FROM} ${ax.possibleRuleNames.join(' or ')}`;
  if (ax.possibleRuleNames) return FOLLOWS_FROM_RULES;
  const guessed = rulesProducing(name, literal, heads);
  return guessed.length > 0 ? `${COULD_COME_FROM} ${guessed.join(' or ')}` : UNIDENTIFIED_RULE;
};

export const labelRuleNames = (label: string): string[] =>
  label.replace(`${COULD_COME_FROM} `, '').split(/, | and | or /);

export const concludedBy = (ax: InferredAxiom, ruleName: string): boolean =>
  !!ax.ruleNames?.includes(ruleName) || !!ax.possibleRuleNames?.includes(ruleName);

export const searchHintText = (query: string, inRules: number, inAll: number | null): string | null => {
  if (!query.trim() || inRules > 0 || !inAll) return null;
  return `0 matches in From your rules · ${inAll.toLocaleString()} in All facts about individuals`;
};

export const headSearchTerm = (ruleName: string, heads: RuleHeads[]): string =>
  heads.find(h => h.ruleName === ruleName)?.atoms[0]?.name ?? '';
