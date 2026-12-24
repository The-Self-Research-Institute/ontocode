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
import { setFullPrecision } from '../src/FullPrecisionToggle';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const NS = 'http://example.org/p#';
const SIN_RULE = { id: 'r1', ruleName: 'sin0check', ruleText: 'Customer(?c) ^ n(?c, ?n) ^ swrlb:sin(?r, ?n) -> testSin(?c, ?r)', comment: '', category: '', enabled: true };
const PRODUCT_RULE = { id: 'r2', ruleName: 'multiplycheck', ruleText: 'Customer(?c) ^ n(?c, ?n) ^ swrlb:multiply(?r, ?n, 2) -> testProduct(?c, ?r)', comment: '', category: '', enabled: true };

const dataFact = (property: string, value: string, ruleName: string) => ({
  axiomType: 'DataPropertyAssertion',
  description: `DataPropertyAssertion(<${NS}${property}> <${NS}Customer1> "${value}")`,
  readable: `Customer1 ${property} ${value}`,
  category: 'conclusion',
  subjectIri: `${NS}Customer1`,
  predicateIri: `${NS}${property}`,
  objectLiteral: value,
  ruleNames: [ruleName],
});

const RUN = {
  success: true,
  executionTimeMs: 1,
  totalRulesExecuted: 2,
  inferredAxiomsCount: 2,
  conclusionCount: 2,
  structureCount: 0,
  inferredAxioms: [dataFact('testSin', '0.8414709848078965', 'sin0check'), dataFact('testProduct', '6', 'multiplycheck')],
  errorMessage: null,
};

let container: HTMLDivElement;
let root: Root;

const checkbox = () => container.querySelector('input[aria-label="Full precision"]') as HTMLInputElement | null;
const notes = () => Array.from(container.querySelectorAll('[data-testid="precision-note"]')).map(n => n.textContent || '');

function button(label: RegExp) {
  const found = Array.from(container.querySelectorAll('button')).find(b => label.test((b.textContent || '').trim()));
  if (!found) throw new Error('button not found: ' + label);
  return found as HTMLButtonElement;
}

async function click(el: HTMLElement) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function open(rules: unknown[]) {
  api.get.mockResolvedValue({ rules });
  api.post.mockResolvedValue(RUN);
  await act(async () => {
    root.render(<SWRLEditor projectId="p1" />);
  });
}

async function openGroups() {
  const headers = Array.from(container.querySelectorAll('[data-testid="group-header"]')) as HTMLElement[];
  for (const header of headers) {
    if (header.getAttribute('aria-expanded') === 'false') await click(header);
  }
}

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  setFullPrecision(false);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  setFullPrecision(false);
});

describe('full precision in the SWRL editor', () => {
  it('shows the checkbox when a rule uses sin, cos or tan', async () => {
    await open([SIN_RULE, PRODUCT_RULE]);

    expect(checkbox()).not.toBeNull();
    expect(container.textContent).toContain('Full precision (sin, cos, tan)');
  });

  it('hides the checkbox when no rule uses sin, cos or tan', async () => {
    await open([PRODUCT_RULE]);

    expect(checkbox()).toBeNull();
  });

  it('does not send the flag when no rule needs it, even if it was ticked before', async () => {
    setFullPrecision(true);
    await open([PRODUCT_RULE]);

    await click(button(/Execute All/));

    expect(api.post.mock.calls[0][0]).not.toContain('fullPrecision');
  });

  it('sends the flag only after the box is ticked', async () => {
    await open([SIN_RULE, PRODUCT_RULE]);

    await click(button(/Execute All/));
    expect(api.post.mock.calls[0][0]).not.toContain('fullPrecision');

    await click(checkbox() as HTMLInputElement);
    await click(button(/Execute All/));
    expect(api.post.mock.calls[1][0]).toContain('fullPrecision=true');
  });

  it('puts the precision note only in the group made by the sin rule', async () => {
    await open([SIN_RULE, PRODUCT_RULE]);
    await click(button(/Execute All/));
    await openGroups();

    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toContain('about 15 digits');
  });

  it('says 100 digits once a run was made with the box ticked', async () => {
    await open([SIN_RULE, PRODUCT_RULE]);
    await click(checkbox() as HTMLInputElement);
    await click(button(/Execute All/));
    await openGroups();

    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toContain('100 digits');
  });
});
