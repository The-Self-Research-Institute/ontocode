import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import PropertyAssertionDialog from '../components/dialogs/PropertyAssertionDialog';

vi.mock('../components/EntityHierarchy', () => ({
  default: ({ onSelectItem }: { onSelectItem: (node: { id: string; label: string }) => void }) =>
    <button onClick={() => onSelectItem({ id: 'urn:external:parent', label: 'has parent' })}>Select imported property</button>,
}));

it.each([true, false])('submits the selected property IRI when isObjectProperty=%s', async isObjectProperty => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const confirm = vi.fn();
  const properties = [{ id: 'urn:local:parent', label: 'has parent', children: [] },
    { id: 'urn:external:parent', label: 'has parent', children: [] }];
  try {
    await act(async () => root.render(<PropertyAssertionDialog isOpen title="Assertion"
      isObjectProperty={isObjectProperty} objectPropertiesTree={properties} dataPropertiesTree={properties}
      initialTargetLabel={isObjectProperty ? 'urn:external:Ada' : 'value'} onConfirm={confirm} onCancel={() => {}} />));
    const buttons = () => Array.from(host.querySelectorAll('button'));
    await act(async () => buttons().find(button => button.textContent === 'Select imported property')!.click());
    await act(async () => buttons().find(button => button.textContent?.trim() === 'OK')!.click());
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ propertyIri: 'urn:external:parent', propertyLabel: 'has parent' }));
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
