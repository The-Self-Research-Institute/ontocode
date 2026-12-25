import { describe, expect, it } from 'vitest';
import { TextSnapshot } from '../../src/local/documents';
import { Severity } from '../../src/local/issues/issue';
import type { RuleFinding } from '../../src/local/report';
import { ruleResults } from '../../src/local/rules/ruleIssues';
import type { RuleSource } from '../../src/local/rules/ruleSources';
import { plainMessage, shortMessage, shortMistake } from '../../src/local/rules/ruleWords';

const FARM = 'http://example.org/farm#';
const DATA = `@prefix : <${FARM}> .
:daisy a :Cow ;
    :age 40 .
`;
const RULES = `@prefix : <${FARM}> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
:CowShape a sh:NodeShape ;
    sh:targetClass :Cow ;
    sh:property [
        sh:path :age ;
        sh:maxInclusiv 30 ;
        sh:maxInclusive 30
    ] .
`;

const document = new TextSnapshot('C:/farm/cows.ttl', DATA);
const nearby: RuleSource = { file: 'C:/farm/rules.ttl', place: 'nearby', text: RULES, unsaved: false };
const tooOld: RuleFinding = {
  severity: 'ERROR',
  message: 'Data value 40 is not less than or equal to 30',
  iri: FARM + 'daisy',
  label: null,
  shape: FARM + 'CowShape',
  shapeLabel: null,
  path: `<${FARM}age>`,
  value: '40',
  constraint: 'MaxInclusiveConstraintComponent',
};

describe('showing the results of SHACL rules', () => {
  it('points to the value in the file and to the rule in the other file', () => {
    const { issues, rows } = ruleResults(document, [nearby], [{ n: 0, rules: 1, found: [tooOld] }]);
    expect(issues).toHaveLength(1);
    expect(issues[0].text).toMatch(/^daisy, age: /);
    expect(issues[0].range.start.line).toBe(2);
    const [what, rule] = issues[0].reasons;
    expect(what.text).toBe('40 is above the maximum, 30');
    expect(rule.text).toBe('Rule in rules.ttl');
    expect(rule.uri.fsPath).toBe('C:/farm/rules.ttl');
    expect(rule.range.start.line).toBe(5);
    expect(rows).toMatchObject([{ name: 'rules.ttl', note: '1 problem', unusable: false }]);
  });

  it('reports a mistake in the rules only in the rule file itself', () => {
    const warning = 'sh:maxInclusiv is not a SHACL term. Did you mean sh:maxInclusive?';
    const own: RuleSource = { ...nearby, place: 'own' };
    const inRules = ruleResults(new TextSnapshot(own.file, RULES), [own], [{ n: 0, warnings: [warning] }]);
    expect(inRules.issues.map((issue) => [issue.short, issue.range.start.line])).toEqual([
      ['sh:maxInclusiv: unknown SHACL term', 6],
    ]);
    const inData = ruleResults(document, [nearby], [{ n: 0, warnings: [warning] }]);
    expect(inData.issues).toEqual([]);
    expect(inData.rows[0].notes).toEqual(['In the rules: ' + warning]);
  });

  it('says when rules could not be used', () => {
    const { rows } = ruleResults(document, [nearby], [{ n: 0, refused: 'These rules need the internet' }]);
    expect(rows).toMatchObject([{ note: 'not used', unusable: true, notes: ['These rules need the internet'] }]);
    expect(ruleResults(document, [nearby], []).rows[0].note).toBe('could not be checked');
  });

  it('shows information from a rule as a hint, not as a problem', () => {
    const { issues } = ruleResults(document, [nearby], [{ n: 0, found: [{ ...tooOld, severity: 'INFO' }] }]);
    expect(issues[0].severity).toBe(Severity.Hint);
  });
});

describe('wording of rule messages', () => {
  it.each([
    ['Data value 3 is not greater than or equal to 18', '3 is below the minimum, 18'],
    ['minCount[1]: Invalid cardinality: expected min 1: Got count = 0', 'At least 1 needed, 0 found'],
    ['maxCount[1]: Invalid cardinality: expected max 1: Got count = 2', 'At most 1 allowed, 2 found'],
    ['A message the rule author wrote', 'A message the rule author wrote'],
  ])('%s', (message, plain) => {
    expect(plainMessage(message)).toBe(plain);
  });

  it('shortens a text that has the wrong form', () => {
    const plain = plainMessage('Pattern[^[A-Z]+$]: Does not match: \'abc\'');
    expect(plain).toBe('“abc” does not match ^[A-Z]+$');
    expect(shortMessage(plain)).toBe('“abc” has the wrong form');
    expect(shortMessage('At least 1 needed, 0 found')).toBeUndefined();
  });

  it('shortens mistakes in rules', () => {
    expect(shortMistake('CowShape has no constraints, so it checks nothing')).toBe('CowShape checks nothing');
    expect(shortMistake('the rule on age: sh:minInclusive 9 is bigger than sh:maxInclusive 3, so nothing can pass'))
      .toBe('age: minInclusive 9 is above maxInclusive 3');
  });
});
