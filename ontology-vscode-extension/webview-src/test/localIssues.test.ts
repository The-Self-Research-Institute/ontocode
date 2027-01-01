import { describe, expect, it } from 'vitest';
import { checkedFile, type CheckedFile } from '../../src/local/check/checkedFile';
import { markNew, setIssues } from '../../src/local/check/issuesOfRun';
import { issuesAsCsv } from '../../src/local/commands/saveIssues';
import { TextSnapshot } from '../../src/local/documents';
import { holdsOnlyData, holdsOnlyShaclRules, holdsShaclRules } from '../../src/local/fileKind';
import { Severity, type Issue } from '../../src/local/issues/issue';
import { unknownNames } from '../../src/local/names';
import type { CheckReport, Entity } from '../../src/local/report';

const FARM = 'http://example.org/farm#';
const PREFIXES = `@prefix : <${FARM}> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
`;
const ONTOLOGY = `${PREFIXES}
<http://example.org/farm> a owl:Ontology .
:Animal a owl:Class ; rdfs:label "animal" .
:Plant a owl:Class ; rdfs:label "plant" ; owl:disjointWith :Animal .
:Vegetarian a owl:Class ; rdfs:label "vegetarian" .
:Coral a owl:Class ; rdfs:label "coral" ;
    rdfs:subClassOf :Animal ;
    rdfs:subClassOf :Plant .
`;

function entity(name: string, label: string | null = name.toLowerCase()): Entity {
  return { iri: FARM + name, kind: 'class', label };
}

const ENTITIES = ['Animal', 'Plant', 'Vegetarian', 'Coral'].map((name) => entity(name));

function check(text: string, report: Partial<CheckReport>): CheckedFile {
  const document = new TextSnapshot('C:/farm/farm.ttl', text);
  const file = checkedFile(document, { file: document.fileName, brief: false, entities: ENTITIES, ...report }, {
    nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: text,
  });
  setIssues(file, document);
  return file;
}

function lineOf(issue: Issue): string {
  return ONTOLOGY.split('\n')[issue.range.start.line];
}

function undeclared(amount: number, what: string, names: string): CheckReport['findings'][number] {
  const message = `${amount} ${what} are used but never declared: ${names}. OWL 2 DL needs a declaration.`;
  return { code: 'NOT_OWL_2_DL', iri: null, label: null, message };
}

describe('turning a check into a list of issues', () => {
  it('explains a class that cannot have members, with the telling reason first', () => {
    const { issues } = check(ONTOLOGY, {
      impossible: [FARM + 'Coral'],
      why: [{
        iri: FARM + 'Coral',
        because: [
          { text: 'it is a kind of plant', iris: [FARM + 'Coral', FARM + 'Plant'] },
          { text: 'plant and animal cannot overlap', iris: [FARM + 'Plant', FARM + 'Animal'] },
        ],
      }],
    });
    expect(issues.map((issue) => issue.text)).toEqual(['coral can\'t have members']);
    expect(issues[0].severity).toBe(Severity.Serious);
    expect(lineOf(issues[0]).trim()).toBe('rdfs:subClassOf :Plant .');
    expect(issues[0].reasons.map((reason) => reason.short)).toEqual(['no overlap: plant, animal', 'a kind of plant']);
    expect(issues[0].reasons.map((reason) => ONTOLOGY.split('\n')[reason.range.start.line].trim())).toEqual([
      ':Plant a owl:Class ; rdfs:label "plant" ; owl:disjointWith :Animal .',
      'rdfs:subClassOf :Plant .',
    ]);
  });

  it('suggests the right name for a typing mistake', () => {
    const text = ONTOLOGY + ':Cow a owl:Class ; rdfs:label "cow" ; rdfs:subClassOf :Vegitarian .\n';
    const report = { entities: [...ENTITIES, entity('Cow'), entity('Vegitarian', null)] };
    const { issues } = check(text, report);
    expect(issues.map((issue) => issue.text)).toEqual([
      'Vegitarian is described nowhere. Did you mean Vegetarian?',
    ]);
    expect(issues[0].suggestion).toBe(FARM + 'Vegetarian');
    expect(text.split('\n')[issues[0].range.start.line]).toContain(':Vegitarian');
  });

  it('does not call a name unknown while an import is missing', () => {
    const text = ONTOLOGY + ':Cow a owl:Class ; rdfs:label "cow" ; rdfs:subClassOf :Vegitarian .\n';
    const { issues } = check(text, {
      entities: [...ENTITIES, entity('Vegitarian', null)], missing: ['http://example.org/base'],
    });
    expect(issues.map((issue) => issue.text)).toEqual(['This file imports http://example.org/base, which is not in this folder']);
  });

  it('points to the line of each import that is not here, and calls only a missing file a problem', () => {
    const text = ONTOLOGY + `<${FARM}> owl:imports <http://example.org/x> ,\n    <http://example.org/x/y> ,\n    <parts/base.ttl> .\n`;
    const { issues } = check(text, { missing: ['http://example.org/x', 'http://example.org/x/y', 'file:/C:/farm/parts/base.ttl'] });
    const lines = text.split('\n');
    expect(issues.map((issue) => [issue.severity, issue.short, lines[issue.range.start.line].trim()])).toEqual([
      [Severity.Hint, 'Not in this folder: x', `<${FARM}> owl:imports <http://example.org/x> ,`],
      [Severity.Hint, 'Not in this folder: y', '<http://example.org/x/y> ,'],
      [Severity.Problem, 'File not found: base.ttl', '<parts/base.ttl> .'],
    ]);
  });

  it('gives one hint for a data file instead of one problem per group', () => {
    const data = `${PREFIXES}:daisy :eats :grass .\n`;
    const findings = [undeclared(1, 'properties', 'eats'), undeclared(12, 'classes', 'A, B, C and 9 more')];
    const { issues } = check(data, { entities: [], findings });
    expect(issues.map((issue) => [issue.severity, issue.text])).toEqual([
      [Severity.Hint, 'This file is data, not an ontology'],
    ]);
    expect(issues[0].reasons.map((reason) => reason.text)).toEqual([
      '1 property is described in another file: eats',
      '12 classes are described in another file: A, B, C and 9 more',
    ]);
  });

  it('still reports undeclared names in an ontology, unless all imports were found', () => {
    const findings = [undeclared(2, 'properties', 'eats, likes')];
    expect(check(ONTOLOGY, { findings }).issues.map((issue) => issue.short)).toEqual(['2 undeclared properties']);
    expect(check(ONTOLOGY, { findings, solved: true }).issues).toEqual([]);
  });

  it('leaves out missing labels of deprecated classes and counts them', () => {
    const findings = ['Animal', 'Plant'].map((name) => ({
      code: 'MISSING_LABEL', iri: FARM + name, label: null, message: 'No label',
    }));
    const file = check(ONTOLOGY, { findings, deprecated: [FARM + 'Plant'] });
    expect(file.issues.map((issue) => issue.text)).toEqual(['Animal has no label']);
    expect(file.leftOut).toBe(1);
  });

  it('reports two classes with the same label once', () => {
    const file = check(ONTOLOGY, { entities: [entity('Animal', 'thing'), entity('Plant', 'thing'), entity('Coral')] });
    expect(file.issues.map((issue) => issue.text)).toEqual(['2 entities are called "thing"']);
    expect(file.issues[0].reasons.map((reason) => reason.text)).toEqual(['Animal', 'Plant']);
  });

  it('names the line of a typing mistake that stops the check', () => {
    const { issues } = check(ONTOLOGY, { error: 'ParseException', errorLine: 7, errorText: 'A dot is missing' });
    expect(issues.map((issue) => issue.text)).toEqual(['Not checked: a typing mistake in or just above line 7']);
    expect(issues[0].range.start.line).toBe(6);
  });
});

describe('marking what is new since the last commit', () => {
  const missing = (name: string) => ({ code: 'MISSING_LABEL', iri: FARM + name, label: null, message: 'No label' });

  it('marks only issues that were not there before', () => {
    const file = check(ONTOLOGY, { findings: [missing('Animal'), missing('Plant')] });
    file.older = { content: Buffer.from(ONTOLOGY), text: ONTOLOGY };
    const older = { file: '', brief: true, entities: ENTITIES, findings: [missing('Animal')] };
    markNew(file, older, 'your last commit');
    expect(file.issues.map((issue) => [issue.text, issue.isNew])).toEqual([
      ['Animal has no label', false],
      ['Plant has no label', true],
    ]);
    expect(file.since).toBe('your last commit');
  });

  it('marks nothing when there is no earlier version', () => {
    const file = check(ONTOLOGY, { findings: [missing('Animal')] });
    markNew(file, null, 'your last commit');
    expect(file.issues.some((issue) => issue.isNew)).toBe(false);
    expect(file.since).toBe('');
  });
});

describe('recognising names and files', () => {
  const described = (names: string[]) => new Set(names.map((name) => FARM + name));

  it('needs three neighbours before it calls a name unknown', () => {
    expect(unknownNames([FARM + 'Cow'], described(['Animal', 'Plant']))).toEqual([]);
    expect(unknownNames([FARM + 'Cow'], described(['Animal', 'Plant', 'Coral']))).toEqual([{ iri: FARM + 'Cow' }]);
  });

  it('finds a slip in the words of a numbered name when the same number exists', () => {
    const samples = described(['LiquidSample_1485', 'LiquidSample_0002', 'SolidSample_1485', 'OBI_0000012']);
    expect(unknownNames([FARM + 'LiuqidSample_1485'], samples)).toEqual([
      { iri: FARM + 'LiuqidSample_1485', suggestion: FARM + 'LiquidSample_1485' },
    ]);
    expect(unknownNames([FARM + 'LiuqidSample_7777', FARM + 'OBIB_0000012'], samples)).toEqual([]);
  });

  it('suggests nothing for numbered or very short names', () => {
    const numbered = described(['GO_0000001', 'GO_0000002', 'GO_0000003', 'Pig', 'Hen', 'Dog']);
    expect(unknownNames([FARM + 'GO_0000004', FARM + 'Pit'], numbered).map((u) => u.suggestion)).toEqual([
      undefined, undefined,
    ]);
  });

  it('finds swapped letters', () => {
    const [found] = unknownNames([FARM + 'Aniaml'], described(['Animal', 'Plant', 'Coral']));
    expect(found.suggestion).toBe(FARM + 'Animal');
  });

  it('does not treat a web address without a name as a name', () => {
    const others = ['http://a.example/x#', 'http://b.example/y#', 'http://c.example/z/'];
    const all = new Set([...others, ...described(['Animal', 'Plant', 'Coral'])]);
    expect(unknownNames([FARM, 'http://example.org/farm/'], all)).toEqual([]);
  });

  it('tells ontologies, data and SHACL rules apart', () => {
    const rules = '@prefix sh: <http://www.w3.org/ns/shacl#> .\n:CowShape a sh:NodeShape .\n';
    expect([ONTOLOGY, rules, ':daisy :eats :grass .'].map(holdsOnlyData)).toEqual([false, false, true]);
    expect([ONTOLOGY, rules, rules + ONTOLOGY].map(holdsOnlyShaclRules)).toEqual([false, true, false]);
  });

  it('knows an ontology term by its namespace, whatever short name the file gives it', () => {
    const rules = '@prefix sh: <http://www.w3.org/ns/shacl#> .\n:CowShape a sh:NodeShape .\n';
    const renamed = '@prefix o: <http://www.w3.org/2002/07/owl#> .\n:Cow a o:Class .\n';
    const empty = '@prefix : <http://www.w3.org/2002/07/owl#> .\n<urn:a> a :Class .\n';
    expect([rules + renamed, rules + empty].map(holdsOnlyShaclRules)).toEqual([false, false]);
    expect([renamed, empty].map(holdsOnlyData)).toEqual([false, false]);
  });

  it('does not read a quoted word as an ontology term', () => {
    const text = '@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix v: <http://www.w3.org/2002/07/owl#> .\n<urn:S> a sh:NodeShape ; sh:message "v:Class" .\n';
    expect(holdsOnlyShaclRules(text)).toBe(true);
  });

  it('needs more than a SHACL prefix to count as rules', () => {
    const shacl = 'http://www.w3.org/ns/shacl#';
    const without = [
      `@prefix sh: <${shacl}> .\n:Fish a owl:Class .`,
      `PREFIX sh: <${shacl}>\n:Bush a owl:Class ; rdfs:seeAlso ex.sh:Fish .`,
      `<rdf:RDF xmlns:sh="${shacl}"><owl:Class rdf:about="#Fish"/></rdf:RDF>`,
      `<!DOCTYPE rdf:RDF [<!ENTITY sh "${shacl}">]><rdf:RDF xmlns:sh="${shacl}"/>`,
    ];
    const withRules = [
      `@prefix sh: <${shacl}> .\n:FishShape a sh:NodeShape .`,
      `@prefix : <${shacl}> .\nex:FishShape a :NodeShape .`,
      `@prefix sh: <${shacl}> .\n:FishShape a <${shacl}NodeShape> .`,
      `<rdf:RDF xmlns:sh="${shacl}"><sh:NodeShape rdf:about="#FishShape"/></rdf:RDF>`,
      `<!DOCTYPE rdf:RDF [<!ENTITY sh "${shacl}">]><rdf:RDF><rdf:type rdf:resource="&sh;NodeShape"/></rdf:RDF>`,
    ];
    expect(without.map(holdsShaclRules)).toEqual(without.map(() => false));
    expect(withRules.map(holdsShaclRules)).toEqual(withRules.map(() => true));
  });
});

describe('saving the list as a spreadsheet', () => {
  it('writes one row for each issue, in the order of the headings', () => {
    const file = check(ONTOLOGY, { findings: [{ code: 'MISSING_LABEL', iri: FARM + 'Coral', label: null, message: 'x' }] });
    const [heading, row, end] = issuesAsCsv(file).split('\r\n');
    expect(heading).toBe('\ufeff"File","New","How serious","Kind","Problem","Reason","Line","Web address"');
    expect(row).toBe(`"farm.ttl","","Problem","Missing label","Coral has no label","","9","${FARM}Coral"`);
    expect(end).toBe('');
  });

  it('stops a spreadsheet from running text as a formula', () => {
    const file = check(ONTOLOGY, { entities: [entity('Animal', '=1+1'), entity('Plant', '=1+1')] });
    file.issues[0].text = '=HYPERLINK("http://example.org")';
    expect(issuesAsCsv(file)).toContain('"\'=HYPERLINK(""http://example.org"")"');
  });
});
