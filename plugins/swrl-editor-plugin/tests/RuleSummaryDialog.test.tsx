import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  getBlob: vi.fn(),
  postForm: vi.fn(),
}));

vi.mock('../src/apiClient', () => ({ default: api }));

import { SWRLEditor } from '../src/SWRLEditor';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RULES = [
  { id: 'id-hr', ruleName: 'R-ASSESS-HR', ruleText: 'HeartRate(?d) -> Assessable(?d)', comment: '', category: '', enabled: true },
  { id: 'id-low', ruleName: 'R-TR-Low', ruleText: 'Reading(?d) -> OutOfRange(?d)', comment: '', category: '', enabled: true },
  { id: 'id-chain', ruleName: 'R-CHAIN-DataSource', ruleText: 'derived(?d, ?r) ^ from(?r, ?s) -> hasDataSource(?d, ?s)', comment: '', category: '', enabled: true },
];

const RULE_FACT = {
  axiomType: 'ClassAssertion', description: 'ClassAssertion(<x#Assessable> <x#hr_D1>)', readable: 'ClassAssertion(<http://x#Assessable> <http://x#hr_D1>)',
  category: 'conclusion', origin: 'RULE_ENGINE', subjectIri: 'http://x#hr_D1', objectIri: 'http://x#Assessable',
  predicateIri: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', ruleNames: ['R-ASSESS-HR'],
};

const RUN = {
  success: true, executionTimeMs: 1, totalRulesExecuted: 3, inferredAxiomsCount: 20, executionMode: 'all', rounds: 3,
  attributionComplete: true, runId: 'run1', conclusionCount: 20, structureCount: 0,
  counts: { conclusions: 20, ruleConclusions: 1, structure: 0 },
  inferredAxioms: [RULE_FACT],
  ruleSummary: {
    exact: true, unexplained: 0, followOnFacts: 0,
    rules: [
      { ruleName: 'R-ASSESS-HR', ruleId: 'R-ASSESS-HR', result: 'PRODUCED', fired: 1, newFacts: 1, possibleFacts: 0, alreadyKnown: 0, alreadyAsserted: 0 },
      { ruleName: 'R-TR-Low', ruleId: 'R-TR-Low', result: 'NO_MATCH', fired: 0, newFacts: 0, possibleFacts: 0, alreadyKnown: 0, alreadyAsserted: 0, note: 'lessThan(?v, ?l)', closestIndividual: 'http://x#dbp_BP1' },
      { ruleName: 'R-CHAIN-DataSource', ruleId: 'R-CHAIN-DataSource', result: 'NOTHING_NEW', fired: 18, newFacts: 0, possibleFacts: 0, alreadyKnown: 18, alreadyAsserted: 0 },
    ],
  },
};

let container: HTMLDivElement;
let root: Root;

const find = (label: RegExp) => {
  const found = Array.from(document.querySelectorAll('button')).find(b => label.test((b.textContent || '').trim()) || label.test(b.getAttribute('aria-label') || ''));
  if (!found) throw new Error('button not found: ' + label);
  return found as HTMLButtonElement;
};

const click = async (el: HTMLElement) => {
  await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
};

const dialog = () => document.querySelector('[data-testid="rule-summary-dialog"]') as HTMLElement | null;

async function openResults() {
  await act(async () => { root.render(<SWRLEditor projectId="p1" />); });
  await click(find(/^Control$/));
  await click(find(/Load ontology and rules/));
  await click(find(/Run rules \(/));
  await click(find(/Inferred Axioms/));
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(api).forEach(fn => fn.mockReset());
  api.get.mockImplementation((url: string) => {
    if (url.includes('/axioms')) {
      const params = new URL('http://h' + url).searchParams;
      if (params.get('kind') === 'conclusions') return Promise.resolve({ axioms: [], total: params.get('q') ? 18 : 20, offset: 0, limit: 50, kind: 'conclusions' });
      return Promise.resolve({ axioms: params.get('q') ? [] : [RULE_FACT], total: params.get('q') ? 0 : 1, offset: 0, limit: 50, kind: 'rules' });
    }
    return Promise.resolve({ rules: RULES });
  });
  api.post.mockImplementation((url: string) => url.includes('why-not')
    ? Promise.resolve({ result: 'comparison_failed', atoms: [{ text: 'swrlb:lessThan(?v, ?l)', status: 'failed', detail: '120 is not less than 40' }] })
    : Promise.resolve(RUN));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Rule summary dialog', () => {
  it('opens from the Inferred Axioms tab and lists every rule with its result', async () => {
    await openResults();
    await click(find(/Rule summary · 3 rules/));
    expect(dialog()).not.toBeNull();
    expect(dialog()!.getAttribute('aria-modal')).toBe('true');
    expect(dialog()!.textContent).toContain('Last run · 3 rules · finished in 3 rounds');
    expect(document.querySelector('[data-testid="summary-rule-facts"]')!.textContent).toContain('1facts from your rules');
    expect(document.querySelector('[data-testid="summary-standard-facts"]')!.textContent).toContain('19from standard reasoning');
    const kinds = Array.from(document.querySelectorAll('[data-testid="summary-row"]')).map(r => r.getAttribute('data-kind'));
    expect(kinds).toEqual(['produced', 'none', 'nothingNew']);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close');
  });

  it('filters by chip and closes with Escape, returning focus to the button', async () => {
    await openResults();
    const opener = find(/Rule summary · 3 rules/);
    opener.focus();
    await click(opener);
    await click(find(/^No match 1$/));
    expect(document.querySelectorAll('[data-testid="summary-row"]').length).toBe(1);
    await act(async () => { dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('asks why a rule never matched using the closest individual', async () => {
    await openResults();
    await click(find(/Rule summary/));
    await click(find(/Why not\? R-TR-Low/));
    const call = api.post.mock.calls.find(([url]) => String(url).includes('why-not'))!;
    expect(call[0]).toContain('/rules/id-low/why-not');
    expect(call[1]).toEqual({ individual: 'http://x#dbp_BP1' });
    expect(document.querySelector('[data-testid="why-not-detail"]')!.textContent).toContain('120 is not less than 40');
  });

  it('Show facts closes the dialog and asks the server for that rule only', async () => {
    await openResults();
    await click(find(/Rule summary/));
    await click(find(/Show facts R-ASSESS-HR/));
    expect(dialog()).toBeNull();
    expect(api.get.mock.calls.some(([url]) => String(url).includes('rule=R-ASSESS-HR'))).toBe(true);
    expect(document.querySelector('[data-testid="rule-filter-chip"]')!.textContent).toContain('Only R-ASSESS-HR');
  });
});

describe('search hint', () => {
  it('points to All facts about individuals when the rules list has no match', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await openResults();
      const input = container.querySelector('input[placeholder^="Search axioms"]') as HTMLInputElement;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'hasDataSource');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => { vi.advanceTimersByTime(400); });
      await act(async () => { await Promise.resolve(); });
      await act(async () => { await Promise.resolve(); });
      const hint = document.querySelector('[data-testid="search-hint"]');
      expect(hint?.textContent).toContain('0 matches in From your rules · 18 in All facts about individuals');
      await click(find(/^Show them$/));
      expect(api.get.mock.calls.some(([url]) => String(url).includes('kind=conclusions') && String(url).includes('q=hasDataSource'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
