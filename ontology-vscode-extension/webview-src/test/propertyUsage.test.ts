import { describe, it, expect } from 'vitest';
import { usageSectionKey, usageNavType, isNavigableIri, classUsageNavType } from '../utils/propertyUsage';

describe('property usage helpers', () => {
  it('maps the names the OWL API path sends onto the section keys', () => {
    expect(usageSectionKey('assertion')).toBe('assertion_object');
    expect(usageSectionKey('subproperty')).toBe('subProperty');
    expect(usageSectionKey('superproperty')).toBe('superProperty');
    expect(usageSectionKey('domain')).toBe('domain');
    expect(usageSectionKey('assertion_data')).toBe('assertion_data');
  });

  it('picks where a click should go', () => {
    expect(usageNavType('assertion_object', false)).toBe('individual');
    expect(usageNavType('domain', false)).toBe('class');
    expect(usageNavType('range', true)).toBe('datatype');
    expect(usageNavType('subProperty', true)).toBe('dataProperty');
    expect(usageNavType('inverse', false)).toBe('objectProperty');
  });

  it('only links real IRIs', () => {
    expect(isNavigableIri('http://x.org/a')).toBe(true);
    expect(isNavigableIri('Paper or Book')).toBe(false);
    expect(isNavigableIri(undefined)).toBe(false);
  });

  it('links class usage rows to the right kind of entity', () => {
    expect(classUsageNavType('instance', 'http://x.org/i')).toBe('individual');
    expect(classUsageNavType('subclass', 'http://x.org/c')).toBe('class');
    expect(classUsageNavType('annotation', 'http://x.org/c')).toBeNull();
    expect(classUsageNavType('restriction', 'Paper or Book')).toBeNull();
  });
});
