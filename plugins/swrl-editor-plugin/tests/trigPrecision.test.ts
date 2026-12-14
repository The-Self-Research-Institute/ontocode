import { afterEach, describe, expect, it } from 'vitest';
import { anyRuleUsesTrig, groupUsesTrig, precisionNote } from '../src/trigPrecision';
import { setFullPrecision, withFullPrecision } from '../src/FullPrecisionToggle';
import type { SwrlRule } from '../src/types';

const rule = (ruleName: string, ruleText: string, enabled = true): SwrlRule => ({ id: ruleName, ruleName, ruleText, enabled });

const sin = rule('sin0check', 'Customer(?c) ^ numberOfPizzasPurchased(?c, ?n) ^ swrlb:sin(?r, ?n) -> testSin(?c, ?r)');
const product = rule('multiplycheck', 'Customer(?c) ^ numberOfPizzasPurchased(?c, ?n) ^ swrlb:multiply(?r, ?n, 2) -> testProduct(?c, ?r)');

afterEach(() => setFullPrecision(false));

describe('which rules the full precision switch is about', () => {
  it('is offered only when an enabled rule uses sin, cos or tan', () => {
    expect(anyRuleUsesTrig([sin, product])).toBe(true);
    expect(anyRuleUsesTrig([rule('c', 'a(?x) ^ swrlb:cos(?r, ?x) -> b(?r)')])).toBe(true);
    expect(anyRuleUsesTrig([rule('t', 'a(?x) ^ swrlb:tan(?r, ?x) -> b(?r)')])).toBe(true);
    expect(anyRuleUsesTrig([product])).toBe(false);
    expect(anyRuleUsesTrig([])).toBe(false);
  });

  it('ignores a disabled rule because it will not run', () => {
    expect(anyRuleUsesTrig([rule('sin0check', sin.ruleText, false)])).toBe(false);
  });

  it('does not mistake other functions for sin, cos or tan', () => {
    expect(anyRuleUsesTrig([rule('x', 'a(?x) ^ swrlb:sinh(?r, ?x) -> b(?r)')])).toBe(false);
    expect(anyRuleUsesTrig([rule('y', 'a(?x) ^ swrlm:eval(?r, "sin(x)", ?x) -> b(?r)')])).toBe(false);
  });

  it('puts the note only on the groups made by those rules', () => {
    const rules = [sin, product];

    expect(groupUsesTrig('Could come from sin0check', rules)).toBe(true);
    expect(groupUsesTrig('sin0check', rules)).toBe(true);
    expect(groupUsesTrig('Could come from multiplycheck', rules)).toBe(false);
    expect(groupUsesTrig('Could come from multiplycheck or sin0check', rules)).toBe(true);
  });

  it('says 15 digits when off and 100 digits when on', () => {
    expect(precisionNote(false)).toContain('about 15 digits');
    expect(precisionNote(true)).toContain('100 digits');
  });

  it('does not send the flag when no rule needs it, even if it was ticked before', () => {
    setFullPrecision(true);

    expect(withFullPrecision('/api/swrl/p/execute', false)).toBe('/api/swrl/p/execute');
    expect(withFullPrecision('/api/swrl/p/execute', true)).toBe('/api/swrl/p/execute?fullPrecision=true');
  });
});
