import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClassEditor from '../components/details/ClassEditor';
import apiClient from '../services/apiClient';
import { COMMITTED_CHANGE_EVENT } from '../utils/committedChange';
import type { TreeNode } from '../types';

vi.mock('../services/apiClient', () => ({ default: { get: vi.fn() } }));
vi.mock('../custom-hook/useAuth', () => ({ useAuth: () => ({ user: { userId: 'reader' } }) }));
vi.mock('../contexts/CollaborationContext', () => ({
  useCollaboration: () => ({ state: { locks: new Map(), activeUsers: new Map() } }),
}));

const subject = { id: 'urn:test:Child', label: 'Child', annotations: {}, children: [] } as TreeNode;
const parent = { iri: 'urn:test:Parent', label: 'Parent' };
const get = vi.mocked(apiClient.get);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

function Fixture({ allowRename = false }: { allowRename?: boolean }) {
  const [item, setItem] = useState(subject);
  return <>
    {allowRename && <button onClick={() => setItem(current => ({ ...current, label: 'New label' }))}>Rename</button>}
    <ClassEditor item={item} projectId="test" onUpdate={updated => setItem(updated as TreeNode)}
      onAddAnnotation={() => {}} onEditAnnotation={() => {}} onDeleteAnnotation={() => {}}
      objectProperties={[{ id: 'urn:test:property' }]} />
  </>;
}

describe('progressive class Description', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    get.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const callsFor = (part: string) => get.mock.calls.filter(([path]) => String(path).includes(part));

  async function clickTab(title: string) {
    const button = [...host.querySelectorAll('button')].find(el => el.textContent?.trim() === title);
    expect(button).toBeDefined();
    await act(async () => { button!.click(); });
  }

  it('shows direct parents before axioms and keeps annotations in their own tab', async () => {
    const annotations = deferred<unknown>();
    const parents = deferred<unknown>();
    const axioms = deferred<unknown>();
    get.mockImplementation(async path => {
      if (path.includes('view=parents')) return parents.promise;
      if (path.includes('/classes/details/')) return axioms.promise;
      if (path.includes('/classes/annotations/')) return annotations.promise;
      return [];
    });

    await act(async () => { root.render(<Fixture />); });
    expect(host.textContent).toContain('Loading direct parents');
    expect(callsFor('/classes/details/')).toHaveLength(1);
    expect(callsFor('/classes/usage/')).toHaveLength(0);

    await act(async () => { parents.resolve([parent]); });
    expect(host.querySelector('[aria-label="Direct parents"]')?.textContent).toContain('Parent');
    expect(host.textContent).toContain('Loading axioms and restrictions');
    expect(callsFor('/classes/details/')).toHaveLength(2);
    expect(callsFor('/classes/usage/')).toHaveLength(0);

    await act(async () => { annotations.resolve({ annotations: { 'rdfs:comment': 'Early comment' } }); });
    expect(host.textContent).not.toContain('Early comment');
    await act(async () => { axioms.resolve({ subClassOfAxioms: [], annotations: { 'rdfs:comment': 'Early comment' } }); });
    expect(host.textContent).toContain('SubClass Of');
    expect(host.textContent).not.toContain('Loading axioms and restrictions');
    expect(host.textContent).not.toContain('Early comment');
    await clickTab('Annotations (1)');
    expect(host.textContent).toContain('Early comment');
  });

  it('loads Usage on demand and reuses it when revisiting the tab', async () => {
    const usage = deferred<unknown>();
    get.mockImplementation(async path => {
      if (path.includes('/classes/usage/')) return usage.promise;
      if (path.includes('view=parents')) return [parent];
      if (path.includes('/classes/details/')) return {};
      if (path.includes('/classes/annotations/')) return { annotations: {} };
      return [];
    });

    await act(async () => { root.render(<Fixture />); });
    expect(callsFor('/classes/usage/')).toHaveLength(0);
    await clickTab('Usage');
    expect(callsFor('/classes/usage/')).toHaveLength(1);
    await act(async () => { usage.resolve([{ type: 'subclass', subject: 'An example use' }]); });
    expect(host.textContent).toContain('An example use');
    await clickTab('Description');
    await clickTab('Usage');
    expect(callsFor('/classes/usage/')).toHaveLength(1);
  });

  it('does not replace a newer label with a delayed class-details response', async () => {
    const details = deferred<unknown>();
    get.mockImplementation(async path => {
      if (path.includes('view=parents')) return [parent];
      if (path.includes('/classes/details/')) return details.promise;
      if (path.includes('/classes/annotations/')) return { annotations: {} };
      return [];
    });

    await act(async () => { root.render(<Fixture allowRename />); });
    expect(callsFor('/classes/details/')).toHaveLength(2);
    await clickTab('Rename');
    expect(host.textContent).toContain('New label');
    await act(async () => { details.resolve({ label: 'Old label', annotations: {} }); });
    expect(host.textContent).toContain('New label');
    expect(host.textContent).not.toContain('Old label');
  });

  it('offers Retry after a failed read and renders the grouped desktop result', async () => {
    let attempt = 0;
    get.mockImplementation(async path => {
      if (!path.includes('/classes/usage/')) return [];
      if (++attempt === 1) throw new Error('Temporary read failure');
      return { data: { subClasses: [{ iri: 'urn:Child', label: 'Recovered child' }], instances: [] } };
    });
    await act(async () => { root.render(<Fixture />); });
    await clickTab('Usage');
    expect(host.textContent).toContain('Could not load usage');
    expect(host.textContent).not.toContain('No usages found');
    await clickTab('Retry');
    expect(host.textContent).toContain('Recovered child');
    expect(attempt).toBe(2);
  });

  it('ignores a late response from before an edit', async () => {
    const beforeEdit = deferred<unknown>();
    let reads = 0;
    get.mockImplementation(async path => {
      if (!path.includes('/classes/usage/')) return [];
      if (++reads === 1) return beforeEdit.promise;
      return [{ type: 'subclass', subject: 'Updated child' }];
    });
    await act(async () => { root.render(<Fixture />); });
    await clickTab('Usage');
    await act(async () => {
      window.dispatchEvent(new CustomEvent(COMMITTED_CHANGE_EVENT, { detail: { projectId: 'test' } }));
    });
    await act(async () => { beforeEdit.resolve([{ type: 'subclass', subject: 'Removed child' }]); });
    expect(reads).toBe(2);
    expect(host.textContent).toContain('Updated child');
    expect(host.textContent).not.toContain('Removed child');
  });
});
