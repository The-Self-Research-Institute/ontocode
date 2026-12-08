import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({
  listDefinitions: vi.fn(),
  createDefinition: vi.fn(),
  deleteDefinition: vi.fn(),
}));

vi.mock('../services/datatypeDefinitionService', () => ({ default: svc, datatypeDefinitionService: svc }));
vi.mock('../contexts/CollaborationContext', () => ({
  useCollaboration: () => ({ state: { activeUsers: new Map(), locks: new Map(), isConnected: false }, lockEntity: vi.fn(), unlockEntity: vi.fn(), requestLock: vi.fn(), releaseLock: vi.fn() }),
}));
vi.mock('../services/apiClient', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { data: [] } }) } }));

import DatatypeEditor from '../components/details/DatatypeEditor';

const item: any = { id: 'http://x.org/Age', label: 'Age', type: 'Datatype', annotations: {} };
const def = { id: 'd1', projectId: 'p', datatypeIri: item.id, expression: 'xsd:integer[>= 0]', definitionType: 'restriction' };

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const byTitle = (t: string) => host!.querySelector(`[title="${t}"]`) as HTMLButtonElement | null;

async function show(extra: Record<string, unknown> = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<DatatypeEditor item={item} onUpdate={vi.fn()} onAddAnnotation={vi.fn()} onEditAnnotation={vi.fn()}
      onDeleteAnnotation={vi.fn()} projectId="p" {...extra} />);
  });
  await flush();
}

const dialogInput = () => document.body.querySelector('textarea, input[value="xsd:integer[>= 0]"]') as HTMLTextAreaElement | null;

beforeEach(() => {
  Object.values(svc).forEach(f => f.mockReset());
  svc.listDefinitions.mockResolvedValue([def]);
  svc.deleteDefinition.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
  root = null;
  host = null;
});

describe('datatype definition rows', () => {
  it('shows an edit button that opens the dialog with the current expression', async () => {
    await show();
    await act(async () => { byTitle('Edit definition')!.click(); });
    expect(dialogInput()?.value).toBe('xsd:integer[>= 0]');
  });

  it('view-only users get the notice and no dialog', async () => {
    const onViewOnlyAction = vi.fn();
    await show({ isViewOnly: true, onViewOnlyAction });
    await act(async () => { byTitle('Edit definition')!.click(); });
    await act(async () => { byTitle('Delete definition')!.click(); });
    expect(onViewOnlyAction).toHaveBeenCalledTimes(2);
    expect(svc.deleteDefinition).not.toHaveBeenCalled();
    expect(dialogInput()).toBeNull();
  });
});
