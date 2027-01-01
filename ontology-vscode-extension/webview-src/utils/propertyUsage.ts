export type PropertyUsageItem = {
  type: string;
  subject?: string;
  subjectLabel?: string;
  target?: string;
  targetLabel?: string;
  value?: string;
  context?: string;
  predicate?: string;
  predicateLabel?: string;
};

export const PROPERTY_USAGE_SECTIONS: Array<{ key: string; label: string }> = [
  { key: 'assertion_object', label: 'Object assertions' },
  { key: 'assertion_data', label: 'Data assertions' },
  { key: 'domain', label: 'Domain' },
  { key: 'range', label: 'Range' },
  { key: 'superProperty', label: 'Super properties' },
  { key: 'subProperty', label: 'Sub properties' },
  { key: 'inverse', label: 'Inverse properties' },
  { key: 'equivalent', label: 'Equivalent properties' },
  { key: 'disjoint', label: 'Disjoint properties' },
  { key: 'propertyChain', label: 'Property chains' },
  { key: 'restriction', label: 'Used in class restrictions' },
  { key: 'annotation', label: 'Annotations' },
];

const ALIASES: Record<string, string> = {
  assertion: 'assertion_object',
  subproperty: 'subProperty',
  superproperty: 'superProperty',
  propertychain: 'propertyChain',
};

export function usageSectionKey(type: string): string {
  return ALIASES[type.toLowerCase()] ?? type;
}

export function usageNavType(sectionKey: string, propertyIsData: boolean): string {
  if (sectionKey.startsWith('assertion')) return 'individual';
  if (sectionKey === 'domain' || sectionKey === 'range' || sectionKey === 'restriction') {
    return sectionKey === 'range' && propertyIsData ? 'datatype' : 'class';
  }
  return propertyIsData ? 'dataProperty' : 'objectProperty';
}

export function isNavigableIri(value: string | undefined): value is string {
  return !!value && /^(https?:|urn:)/.test(value);
}

const CLASS_USAGE_TYPES = new Set(['subclass', 'superclass', 'equivalent', 'disjoint', 'restriction', 'union', 'intersection']);

export function classUsageNavType(type: string, subject: string | undefined): string | null {
  if (!isNavigableIri(subject)) return null;
  if (type === 'instance') return 'individual';
  return CLASS_USAGE_TYPES.has(type) ? 'class' : null;
}
