import { describe, expect, it } from 'vitest';
import { parseSwrlError } from '../src/SWRLEditor';

describe('parseSwrlError unsupported argument type', () => {
  it('reads a normal message', () => {
    const r = parseSwrlError('unsupported argument type, expecting xsd:integer, got xsd:string]');
    expect(r.detail).toBe('Got xsd:string. Expected: xsd:integer.');
  });

  it('keeps a whole "a, b, or c" list', () => {
    const r = parseSwrlError('unsupported argument type expecting integer, decimal, or float, got string]');
    expect(r.detail).toContain('integer, decimal, or float');
  });

  it('stays fast on crafted and huge text', () => {
    const crafted = 'unsupported argument type expecting ' + 'a, '.repeat(44) + '!';
    const huge = 'unsupported argument type expecting ' + 'a, '.repeat(400_000);
    const start = Date.now();
    parseSwrlError(crafted);
    parseSwrlError(huge);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('falls through when there is no "got"', () => {
    const r = parseSwrlError('unsupported argument type expecting integer');
    expect(r.title).not.toMatch(/Type mismatch/);
  });
});
