import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuiltInReference } from '../src/BuiltInReference';
import { SWRL_BUILTINS } from '../src/builtinCatalog';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const onInsert = vi.fn();
const onExpand = vi.fn();

const all = SWRL_BUILTINS.flatMap(category => category.builtIns.map(builtin => ({ category: category.name, builtin })));
const working = all.find(entry => entry.builtin.fullName === 'temporal:during')!;
const unavailable = all.find(entry => entry.builtin.status === 'unavailable')!;

const show = (expanded: string | null, isEditing: boolean) =>
  act(async () => root.render(<BuiltInReference expanded={expanded} onExpand={onExpand} isEditing={isEditing} onInsert={onInsert} />));

const entry = (fullName: string) => container.querySelector(`[data-testid="builtin-${fullName}"]`) as HTMLElement;
const click = (el: HTMLElement) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('function list', () => {
  it('shows the signature and the example exactly as written in the list', async () => {
    await show(working.category, false);
    expect(entry('temporal:during').textContent).toContain(working.builtin.signature);
    expect(entry('temporal:during').textContent).toContain(working.builtin.example);
  });

  it('inserts the signature only while a rule is being edited', async () => {
    await show(working.category, false);
    await click(entry('temporal:during'));
    expect(onInsert).not.toHaveBeenCalled();
    await show(working.category, true);
    await click(entry('temporal:during'));
    expect(onInsert).toHaveBeenCalledExactlyOnceWith(working.builtin.signature);
  });

  it('never inserts a function the engine cannot run', async () => {
    await show(unavailable.category, true);
    await click(entry(unavailable.builtin.fullName));
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('opens a closed group and closes the open one', async () => {
    const header = () => Array.from(container.querySelectorAll('button')).find(b => b.textContent!.startsWith(working.category))!;
    await show(null, false);
    await click(header());
    expect(onExpand).toHaveBeenLastCalledWith(working.category);
    await show(working.category, false);
    await click(header());
    expect(onExpand).toHaveBeenLastCalledWith(null);
  });
});
