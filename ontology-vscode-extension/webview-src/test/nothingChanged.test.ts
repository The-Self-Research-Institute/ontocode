import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
vi.mock('../services/apiClient', () => ({ default: { post: (...args: unknown[]) => post(...args) } }));

import { ontologyMutationService } from '../services/ontologyMutationService';
import { throwIfNothingChanged } from '../utils/nothingChanged';

const edit = { type: 'updateAnnotation' };
const add = { type: 'addAnnotation' };

describe('nothing changed reply', () => {
  beforeEach(() => post.mockReset());

  it('rejects an annotation edit the server says changed nothing', () => {
    expect(() => throwIfNothingChanged([edit], { changed: false }))
      .toThrowError('Nothing was changed');
  });

  it('marks the rejection so screens can tell it from a failure', () => {
    try {
      throwIfNothingChanged([edit], { changed: false });
    } catch (e: any) {
      expect(e.reason).toBe('nothingChanged');
    }
  });

  it('accepts a reply that changed something or does not say', () => {
    expect(() => throwIfNothingChanged([edit], { changed: true })).not.toThrow();
    expect(() => throwIfNothingChanged([edit], {})).not.toThrow();
    expect(() => throwIfNothingChanged([edit], undefined)).not.toThrow();
  });

  it('stays quiet when a save re-sends several annotations and some are unchanged', () => {
    expect(() => throwIfNothingChanged([edit, edit], { changed: false })).not.toThrow();
    expect(() => throwIfNothingChanged([edit, add], { changed: false })).not.toThrow();
  });

  it('keeps adding something that already exists quiet', () => {
    expect(() => throwIfNothingChanged([add], { changed: false })).not.toThrow();
  });

  it('reaches the screen through the mutation service for a label edit', async () => {
    post.mockResolvedValue({ success: true, changed: false, undoable: false });
    await expect(
      ontologyMutationService.updateAnnotation('p1', 'iri', 'http://www.w3.org/2000/01/rdf-schema#label', 'New', 'u', 'U', 'Old', 'en'),
    ).rejects.toMatchObject({ reason: 'nothingChanged' });
  });

  it('lets a real change through the mutation service', async () => {
    post.mockResolvedValue({ success: true, changed: true, undoable: true, changeSetId: 'c1' });
    await expect(
      ontologyMutationService.updateAnnotation('p1', 'iri', 'http://www.w3.org/2000/01/rdf-schema#label', 'New', 'u', 'U', 'Old', 'en'),
    ).resolves.toBeUndefined();
  });
});

