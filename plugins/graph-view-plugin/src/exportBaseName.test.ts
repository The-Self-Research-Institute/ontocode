import { describe, expect, it } from 'vitest';
import { exportBaseName } from './exportBaseName';

describe('exportBaseName', () => {
  it('turns spaces into dashes', () => {
    expect(exportBaseName('My Ontology', undefined, 'p1')).toBe('My-Ontology');
  });
  it('trims leading and trailing dashes', () => {
    expect(exportBaseName('--Pizza--', undefined, 'p1')).toBe('Pizza');
  });
  it('collapses runs and keeps underscores', () => {
    expect(exportBaseName('a--b_c', undefined, 'p1')).toBe('a-b_c');
  });
  it('falls back to the IRI tail, then the project id, then a fixed name', () => {
    expect(exportBaseName('', 'http://ex.org/onto#Pizza', 'p1')).toBe('Pizza');
    expect(exportBaseName('', '', 'proj-9')).toBe('proj-9');
    expect(exportBaseName('###', undefined, 'p1')).toBe('ontology-graph');
  });
  it('is fast on 200k dashes', () => {
    const start = Date.now();
    expect(exportBaseName('-'.repeat(200_000), undefined, 'p1')).toBe('ontology-graph');
    expect(Date.now() - start).toBeLessThan(50);
  });
});
