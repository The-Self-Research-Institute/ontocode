import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();

vi.mock('../services/apiClient', () => ({
  default: { post: (...args: unknown[]) => post(...args) },
  getBaseUrl: () => 'http://localhost',
}));
vi.mock('../utils/draftScope', () => ({
  withDraftScope: (url: string) => url,
  draftBodyFields: () => ({}),
}));
vi.mock('../services/notificationService', () => ({
  notificationService: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import ImportIriDialog from '../components/dialogs/ImportIriDialog';

const CHECK_URL = '/api/ontology/metadata/proj-1/imports/check';

let host: HTMLDivElement;
let root: Root;
let setIri: (iri: string) => void = () => undefined;
const saved = vi.fn();

const Harness: React.FC<{ start: string; existing?: string[] }> = ({ start, existing = [] }) => {
  const [iri, update] = useState(start);
  setIri = update;
  return (
    <ImportIriDialog
      data={{ iri, isEdit: false, originalIri: '' }}
      onChange={update}
      onClose={() => undefined}
      onSave={saved}
      isSaving={false}
      projectId="proj-1"
      existingImports={existing}
    />
  );
};

const status = () => host.querySelector('[data-testid="import-check-status"]');
const addButton = () =>
  Array.from(host.querySelectorAll('button')).find((b) => /Add Import|Add anyway/.test(b.textContent ?? '')) as
    | HTMLButtonElement
    | undefined;

function render(start: string, existing?: string[]) {
  act(() => root.render(<Harness start={start} existing={existing} />));
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('import address check while typing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    post.mockReset();
    saved.mockReset();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('waits until typing stops before asking the server', async () => {
    post.mockResolvedValue({ status: 'found', tone: 'ok', message: 'Found: 3 triples.' });
    render('http://xmlns.com/foaf/0.1/');

    act(() => vi.advanceTimersByTime(599));
    expect(post).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    await flush();
    expect(post).toHaveBeenCalledWith(CHECK_URL, { importIri: 'http://xmlns.com/foaf/0.1/' }, expect.anything());
    expect(status()?.textContent).toContain('Found: 3 triples.');
    expect(addButton()?.textContent).toContain('Add Import');
    expect(addButton()?.disabled).toBe(false);
  });

  it('offers Add anyway for a warning and blocks adding for an error', async () => {
    post.mockResolvedValueOnce({ status: 'unreachable', tone: 'warn', message: "Couldn't reach this address." });
    render('http://example.org/missing.owl');
    act(() => vi.advanceTimersByTime(600));
    await flush();
    expect(addButton()?.textContent).toContain('Add anyway');
    expect(addButton()?.disabled).toBe(false);

    post.mockResolvedValueOnce({ status: 'blocked', tone: 'error', message: "Addresses inside private networks aren't allowed." });
    act(() => setIri('http://localhost:8086/x.owl'));
    act(() => vi.advanceTimersByTime(600));
    await flush();
    expect(status()?.getAttribute('data-tone')).toBe('error');
    expect(addButton()?.disabled).toBe(true);
  });

  it('ignores a slow answer for an address the user already changed', async () => {
    let finishFirst: (value: unknown) => void = () => undefined;
    post.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)));
    post.mockResolvedValueOnce({ status: 'found', tone: 'ok', message: 'Second address found.' });
    render('http://example.org/first.owl');
    act(() => vi.advanceTimersByTime(600));

    act(() => setIri('http://example.org/second.owl'));
    act(() => vi.advanceTimersByTime(600));
    await flush();
    finishFirst({ status: 'found', tone: 'ok', message: 'First address found.' });
    await flush();

    expect(status()?.textContent).toContain('Second address found.');
  });

  it('says an address is already imported without asking the server', async () => {
    render('http://x.org/a', ['http://x.org/a']);
    await flush();

    expect(status()?.textContent).toContain('Already imported.');
    expect(addButton()?.disabled).toBe(true);
    act(() => vi.advanceTimersByTime(1_000));
    expect(post).not.toHaveBeenCalled();
  });

  it('checks a common library straight away when it is picked', async () => {
    post.mockResolvedValue({ status: 'found', tone: 'ok', message: 'Found FOAF.' });
    render('');
    const foaf = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('FOAF'));

    act(() => foaf?.click());
    await flush();

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toEqual({ importIri: 'http://xmlns.com/foaf/0.1/' });
  });
});
