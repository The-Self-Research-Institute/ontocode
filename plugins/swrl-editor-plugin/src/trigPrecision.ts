import type { SwrlRule } from './types';
import { labelRuleNames } from './ruleSummary';

const TRIG_BUILTIN = /swrlb[:#](sin|cos|tan)\b/i;

export function ruleUsesTrig(rule: SwrlRule): boolean {
  return rule.enabled && TRIG_BUILTIN.test(rule.ruleText || '');
}

export function anyRuleUsesTrig(rules: SwrlRule[]): boolean {
  return rules.some(ruleUsesTrig);
}

export function groupUsesTrig(label: string, rules: SwrlRule[]): boolean {
  const names = new Set(labelRuleNames(label));
  return rules.some(rule => ruleUsesTrig(rule) && names.has(rule.ruleName));
}

export function precisionNote(fullPrecision: boolean): string {
  return fullPrecision
    ? 'Full precision is on: sin, cos and tan results show 100 digits.'
    : 'sin, cos and tan results show about 15 digits. Tick Full precision and run again to see 100.';
}
