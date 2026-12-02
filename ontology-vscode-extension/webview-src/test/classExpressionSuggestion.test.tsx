import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const parseExpression = vi.fn();

vi.mock('../services/expressionService', () => ({
  default: { parseExpression: (...args: unknown[]) => parseExpression(...args) },
}));
vi.mock('../components/EntityHierarchy', () => ({ default: () => null }));
vi.mock('../services/notificationService', () => ({
  notificationService: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import ClassExpressionDialog from '../components/dialogs/ClassExpressionDialog';

const TYPED = 'has specified numeric value exactly 1';
const FIXED = "'has specified numeric value' exactly 1";

let host: HTMLDivElement;
let root: Root;

const settle = async () => {
  await act(async () => {
    vi.advanceTimersByTime(500);
  });
  await act(async () => {
    await Promise.resolve();
  });
};

describe('class expression suggestion', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    parseExpression.mockReset();
    parseExpression.mockImplementation(async (_projectId: string, expression: string) =>
      expression === FIXED
        ? { success: true }
        : { success: false, error: "'has' isn't a name in this ontology.", suggestion: FIXED });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(
        <ClassExpressionDialog
          isOpen
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          classHierarchy={[]}
          objectProperties={[]}
          dataProperties={[]}
          initialTab="classExpression"
          allowedTabs={['classExpression']}
          initialValue={TYPED}
          projectId="p"
        />,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('offers the corrected expression and uses it on click', async () => {
    await settle();
    expect(host.textContent).toContain(`Did you mean ${FIXED}?`);
    const useThis = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Use this');
    expect(useThis).toBeDefined();

    act(() => useThis?.click());
    await settle();

    expect((host.querySelector('textarea') as HTMLTextAreaElement).value).toBe(FIXED);
    expect(parseExpression).toHaveBeenLastCalledWith('p', FIXED);
    expect(host.textContent).not.toContain('Did you mean');
    expect(host.textContent).toContain('Valid Manchester expression');
  });
});
