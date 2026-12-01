import { describe, expect, it } from 'vitest';
import {
  COULD_COME_FROM, FOLLOWS_FROM_RULES, applyFilter, factCount, factRuleLabel, filterCounts, rowAction, rowKind, rowNote,
  searchHintText, sharedFactsNote, sortedRows, summarySubtitle, visibleFilters,
} from '../src/ruleSummary';
import { parseRuleHeads } from '../src/ruleGroups';
import type { ExecutionResponse, InferredAxiom, RuleSummaryRow } from '../src/types';

const row = (ruleName: string, result: RuleSummaryRow['result'], extra: Partial<RuleSummaryRow> = {}): RuleSummaryRow => ({
  ruleName, result, fired: 0, newFacts: 0, possibleFacts: 0, alreadyKnown: 0, alreadyAsserted: 0, ...extra,
});

const ROWS: RuleSummaryRow[] = [
  row('R-TR-Low', 'NO_MATCH', { note: 'lessThan(?v, ?l)', closestIndividual: 'http://x#dbp_BP1' }),
  row('R-CHAIN-IsAbout', 'NOTHING_NEW', { fired: 18, alreadyKnown: 18 }),
  row('R-DQ-Valid', 'PRODUCED', { fired: 16, newFacts: 16 }),
  row('R-CTX-Available', 'PRODUCED', { fired: 23, newFacts: 23 }),
  row('R-Fancy', 'UNKNOWN', { possibleFacts: 3, note: 'it uses the function abs, which this summary cannot check' }),
  row('R-Busy', 'NOT_RUN', { note: 'The rule engine is busy.' }),
];

describe('rule summary rows', () => {
  it('sorts rules that produced facts first, largest first, then the rest by kind', () => {
    expect(sortedRows(ROWS).map(r => r.ruleName)).toEqual(['R-CTX-Available', 'R-DQ-Valid', 'R-Fancy', 'R-TR-Low', 'R-CHAIN-IsAbout', 'R-Busy']);
  });

  it('classifies every result and counts each filter chip', () => {
    expect(ROWS.map(rowKind)).toEqual(['none', 'nothingNew', 'produced', 'produced', 'possible', 'notRun']);
    const counts = filterCounts(ROWS);
    expect(counts).toEqual({ all: 6, produced: 2, none: 1, nothingNew: 1, possible: 1, notRun: 1 });
    expect(visibleFilters(counts)).toEqual(['all', 'produced', 'none', 'nothingNew', 'possible', 'notRun']);
    expect(visibleFilters(filterCounts(ROWS.slice(0, 4)))).toEqual(['all', 'produced', 'none', 'nothingNew']);
    expect(applyFilter(ROWS, 'none').map(r => r.ruleName)).toEqual(['R-TR-Low']);
  });

  it('shows the confirmed count for produced rules and the possible count for unconfirmed ones', () => {
    expect(ROWS.map(factCount)).toEqual([0, 0, 16, 23, 3, 0]);
  });

  it('words each result plainly', () => {
    expect(rowNote(ROWS[0])).toBe('No match: nothing got past lessThan(?v, ?l)');
    expect(rowNote(ROWS[1])).toBe('Nothing new: standard reasoning already gives these 18 facts');
    expect(rowNote(row('A', 'NOTHING_NEW', { alreadyKnown: 2, alreadyAsserted: 2 }))).toBe('Nothing new: its 2 facts are already in the ontology');
    expect(rowNote(ROWS[2])).toBe('Produced new facts');
    expect(rowNote(ROWS[4])).toBe('Could come from this rule, not confirmed because it uses the function abs, which this summary cannot check');
    expect(rowNote(ROWS[5])).toBe('Did not run: The rule engine is busy.');
  });

  it('offers Show facts, Why not? or nothing as the row action', () => {
    expect(ROWS.map(rowAction)).toEqual(['whyNot', 'find', 'show', 'show', 'show', null]);
    expect(rowAction(row('A', 'NOTHING_NEW', { alreadyKnown: 2, alreadyAsserted: 2 }))).toBeNull();
  });

  it('explains when one fact counts for two rules', () => {
    const data = { exact: true, rules: [row('A', 'PRODUCED', { newFacts: 2 }), row('B', 'PRODUCED', { newFacts: 1 })] };
    expect(sharedFactsNote(data, 2)).toBe('1 of these facts come from more than one rule, so the rule counts below add up to more.');
    expect(sharedFactsNote(data, 3)).toBeNull();
  });

  it('builds the subtitle from the run', () => {
    const results = { executionMode: 'all', rounds: 2, ruleSummary: { exact: true, rules: ROWS } } as unknown as ExecutionResponse;
    expect(summarySubtitle(results)).toBe('Last run · 6 rules · finished in 2 rounds');
  });
});

describe('fact group labels', () => {
  const heads = parseRuleHeads([
    { id: '1', ruleName: 'R-ASSESS-HR', ruleText: 'A(?d) -> Assessable(?d)', enabled: true },
    { id: '2', ruleName: 'R-ASSESS-BP', ruleText: 'B(?d) -> Assessable(?d)', enabled: true },
  ]);
  const fact = (extra: Partial<InferredAxiom>): InferredAxiom => ({ axiomType: 'ClassAssertion', description: 'd', readable: 'r', ...extra });

  it('names the confirmed rule instead of every rule with the same conclusion', () => {
    expect(factRuleLabel(fact({ ruleNames: ['R-ASSESS-HR'] }), 'Assessable', null, heads)).toBe('R-ASSESS-HR');
    expect(factRuleLabel(fact({ ruleNames: ['R-ASSESS-HR', 'R-ASSESS-BP'] }), 'Assessable', null, heads)).toBe('R-ASSESS-HR and R-ASSESS-BP');
  });

  it('says could come from when the rule is not confirmed', () => {
    expect(factRuleLabel(fact({ possibleRuleNames: ['R-ASSESS-HR'] }), 'Assessable', null, heads)).toBe(`${COULD_COME_FROM} R-ASSESS-HR`);
    expect(factRuleLabel(fact({}), 'Assessable', null, heads)).toBe(`${COULD_COME_FROM} R-ASSESS-HR or R-ASSESS-BP`);
    expect(factRuleLabel(fact({ possibleRuleNames: [] }), 'Assessable', null, heads)).toBe(FOLLOWS_FROM_RULES);
  });
});

describe('search hint', () => {
  it('shows only when the rules list has no match but all facts do', () => {
    expect(searchHintText('hasDataSource', 0, 18)).toBe('0 matches in From your rules · 18 in All facts about individuals');
    expect(searchHintText('hasDataSource', 2, 18)).toBeNull();
    expect(searchHintText('hasDataSource', 0, 0)).toBeNull();
    expect(searchHintText('hasDataSource', 0, null)).toBeNull();
    expect(searchHintText('  ', 0, 18)).toBeNull();
  });
});
