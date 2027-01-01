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

  it('says what to do when nothing describes the value', () => {
    const found = [{ ...tooOld, constraint: 'ClassConstraintComponent', value: `<${FARM}acme>`, valueHasNoType: true }];
    const [{ reasons }] = ruleResults(document, [nearby], [{ n: 0, found }]).issues;
    expect(reasons.map((reason) => reason.short)).toContain('nothing here says what acme is');
    expect(reasons[2].text).toBe('Nothing here says what acme is. If another file describes it, import that file with owl:imports.');
  });

  it('does not call a file without rules a rule file', () => {
    expect(ruleResults(document, [nearby], [{ n: 0, rules: 0, warnings: [], status: 'COMPLETE', found: [] }]).rows).toEqual([]);
  });

  it('says what stayed open because an imported file is not here', () => {
    const { rows } = ruleResults(document, [nearby], [{ n: 0, status: 'COMPLETE', found: [], undecided: 2, missing: ['http://example.org/base'] }]);
    expect(rows[0].note).toBe('2 results left open');
    expect(rows[0].notes).toEqual([
      'It imports a file that is not in this folder: http://example.org/base',
      '2 results left open, because an imported file is not here',
    ]);
  });

  it('names the value when several values break the same rule', () => {
    const text = `@prefix : <${FARM}> .\n:daisy a :Cow ;\n    :name :DaisyName ;\n    :name "Daisy" ;\n    :name "Daisy"@de .\n`;
    const language = { ...tooOld, path: `<${FARM}name>`, constraint: 'LanguageInConstraintComponent' };
    const found = [
      { ...language, message: 'LanguageIn[en, mi]: Not a literal', value: `<${FARM}DaisyName>` },
      { ...language, message: 'LanguageIn[en, mi]: No matching language tag', value: '"Daisy"' },
      { ...language, message: 'LanguageIn[en, mi]: No matching language tag de', value: '"Daisy"@de' },
    ];
    const { issues } = ruleResults(new TextSnapshot('C:/farm/cows.ttl', text), [nearby], [{ n: 0, found }]);
    expect(issues.map((issue) => issue.text)).toEqual([
      'daisy, name DaisyName: language not allowed',
      'daisy, name “Daisy”: language not allowed',
      'daisy, name “Daisy” (de): language not allowed',
    ]);
    expect(issues.map(({ reasons: [what] }) => [what.text, what.range?.start.line])).toEqual([
      ['Not text, so it has no language. Allowed: en, mi', 2],
      ['No language is given. Allowed: en, mi', 3],
      ['The language is de. Allowed: en, mi', 4],
    ]);
    expect(new Set(issues.map((issue) => issue.id)).size).toBe(3);
  });

  it('reports a mistake in the rules only in the rule file itself', () => {
    const warning = 'sh:maxInclusiv is not a SHACL term. Did you mean sh:maxInclusive?';
    const own: RuleSource = { ...nearby, place: 'own' };
    const inRules = ruleResults(new TextSnapshot(own.file, RULES), [own], [{ n: 0, warnings: [warning] }]);
    expect(inRules.issues.map((issue) => [issue.short, issue.range.start.line])).toEqual([
      ['1 check never runs, because of “sh:maxInclusiv”', 6],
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

  it('counts the checks that never run and offers the word that was meant', () => {
    const text = RULES.replace('sh:maxInclusive 30', 'sh:maxInclusiv 40 ;\n        sh:length 16 ; sh:commment "x"');
    const own: RuleSource = { ...nearby, place: 'own', text };
    const warnings = ['maxInclusiv', 'length', 'commment'].map((word) => `sh:${word} is not a SHACL term, so it has no effect. Check the spelling.`);
    const { issues } = ruleResults(new TextSnapshot(own.file, text), [own], [{ n: 0, status: 'COMPLETE', warnings }]);
    const words = (iris?: string[]) => iris?.map((iri) => iri.split('#')[1]);
    expect(issues.map((issue) => [issue.short, words(issue.splitInto ?? (issue.suggestion ? [issue.suggestion] : undefined)), issue.reasons.length])).toEqual([
      ['2 checks never run, because of “sh:maxInclusiv”', ['maxInclusive'], 2],
      ['1 check never runs, because of “sh:length”', ['minLength', 'maxLength'], 1],
      ['sh:commment: unknown SHACL word', undefined, 1],
    ]);
  });

  it('warns when a rule in the other file has a mistake', () => {
    const warnings = ['sh:length is not a SHACL term, so it has no effect. Check the spelling.'];
    const { rows } = ruleResults(document, [nearby], [{ n: 0, status: 'COMPLETE', warnings, found: [] }]);
    expect(rows).toMatchObject([{ note: 'no problems, but 1 mistake in these rules', faulty: true, unusable: false }]);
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
    ['DatatypeConstraint[xsd:integer]: Expected xsd:integer : Actual xsd:string : Node "1435 mm"', '“1435 mm” is text, but the rule wants a whole number'],
    ['DatatypeConstraint[xsd:date]: Expected xsd:date : Actual xsd:integer : Node "2025"^^xsd:integer', '“2025” is a whole number, but the rule wants a date'],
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
