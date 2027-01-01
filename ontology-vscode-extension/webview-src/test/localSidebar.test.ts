import { ONTOLOGY_ENDINGS } from '../../src/local/documents';
import { readFileSync } from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile, type CheckedFile } from '../../src/local/check/checkedFile';
import { Display } from '../../src/local/check/display';
import { setIssues } from '../../src/local/check/issuesOfRun';
import { Session } from '../../src/local/check/session';
import { TextSnapshot } from '../../src/local/documents';
import type { CheckReport, Entity } from '../../src/local/report';
import { detailsView } from '../../src/local/views/detailsView';
import { entitiesView } from '../../src/local/views/entitiesView';
import { issuesView } from '../../src/local/views/issuesView';
import { ProblemView, issuesToExplain, problemPage } from '../../src/local/views/problemView';
import { Row, command } from '../../src/local/views/row';

const FARM = 'http://example.org/farm#';
const NAMES = ['Animal', 'Plant', 'Cow', 'Pig', 'Hen'];
const TEXT = `@prefix : <${FARM}> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
<http://example.org/farm> a owl:Ontology .
${NAMES.map((name) => `:${name} a owl:Class .`).join('\n')}
:Cow rdfs:subClassOf :Animal .
`;
const ENTITIES: Entity[] = NAMES.map((name) => ({ iri: FARM + name, kind: 'class', label: null }));

const missingLabel = (name: string) => ({ code: 'MISSING_LABEL', iri: FARM + name, label: null, message: 'No label' });

function sessionWith(report: Partial<CheckReport>, more: Partial<CheckedFile> = {}): Session {
  const document = new TextSnapshot('C:/farm/farm.ttl', TEXT);
  const file = checkedFile(document, { file: document.fileName, brief: false, entities: ENTITIES, ...report }, {
    nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: TEXT,
  });
  setIssues(file, document);
  Object.assign(file, more);
  const session = new Session();
  session.file = file;
  session.refresh();
  return session;
}

const labels = (rows: Row[]) => rows.map((row) => row.label);
const issueLabels = (rows: Row[]) => {
  expect(rows.at(-1)?.command?.command).toBe('ontocode.reportProblem');
  return labels(rows.slice(0, -1));
};

describe('the Entities list', () => {
  const RULES = `@prefix ex: <http://example.org/hills#> .
@prefix other: <http://example.org/other#> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:Berg ex:name "Berg" ; other:height 3 ; ex:height 3 .
ex:Hill a owl:Class .
ex:HillShape a sh:NodeShape ; sh:targetClass ex:Hill ; sh:property ex:NameRule .
ex:NameRule sh:path ex:name .
`;
  const EX = 'http://example.org/hills#';
  const SH = 'http://www.w3.org/ns/shacl#';
  const names: Entity[] = [
    { iri: EX + 'Hill', kind: 'class', label: null }, { iri: SH + 'NodeShape', kind: 'class', label: null },
    { iri: EX + 'HillShape', kind: 'individual', label: null }, { iri: 'file:/C:/farm/hills.ttl', kind: 'individual', label: null },
    ...[EX + 'name', EX + 'height', 'http://example.org/other#height', SH + 'path', SH + 'property'].map((iri): Entity => ({ iri, kind: 'annotationProperty', label: null })),
  ];

  it('shows the names of the file, not the words of SHACL', () => {
    const document = new TextSnapshot('C:/farm/hills.ttl', RULES);
    const session = new Session();
    session.file = checkedFile(document, { file: document.fileName, brief: false, entities: names }, {
      nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: RULES,
    });
    const rows = entitiesView(session, true);
    expect(rows.map((row) => [row.label, row.description, row.children ? labels(row.children()) : []])).toEqual([
      ['Classes', '1', ['Hill']],
      ['Properties', '3', ['height', 'height', 'name']],
      ['SHACL rules', '2', ['HillShape', 'NameRule']],
      ['Other names', '1', ['Berg']],
      ['3 standard words not shown', undefined, []],
    ]);
    expect(rows[1].children().map((row) => row.description).sort()).toEqual(['', 'ex:height', 'other:height']);
  });
});

describe('the Issues list', () => {
  it('always starts with "Check this file"', () => {
    const states = [
      sessionWith({}),
      sessionWith({ findings: NAMES.map(missingLabel) }),
      sessionWith({ consistent: false }),
      sessionWith({ error: 'ParseException', errorLine: 2 }),
    ];
    for (const session of states) {
      session.folder = [];
      session.fixes.record('Label added to Cow', 'before', 'after');
      const [first] = issuesView(session);
      expect(first.label).toBe('Check this file');
      expect(first.command.command).toBe('ontocode.check');
    }
  });

  it('says so when nothing was found', () => {
    expect(issueLabels(issuesView(sessionWith({})))).toEqual(['Check this file', 'No problems found']);
  });

  it('does not say "no problems" when only a part was checked', () => {
    const session = sessionWith({ health: [['MISSING_LABEL', 'UNAVAILABLE', null]] });
    expect(issueLabels(issuesView(session))).toEqual([
      'Check this file', 'Labels were not checked', 'No contradictions found',
    ]);
  });

  it('says that SWRL rules were left out', () => {
    expect(issueLabels(issuesView(sessionWith({ rules: 2 })))).toEqual([
      'Check this file', 'SWRL rules were not run', 'No problems found in what was checked',
    ]);
  });

  it('names a rule file only when it is another file or could not be used', () => {
    const rule = { name: 'the rules in this file', sameFile: true, uri: vscode.Uri.file('C:/farm/farm.ttl'), note: '1 problem', unusable: false, faulty: false, notes: [] };
    const other = { ...rule, name: 'rules.ttl', sameFile: false };
    const ruleRows = [rule, { ...rule, unusable: true }, other, { ...other, unusable: true }];
    expect(issueLabels(issuesView(sessionWith({}, { ruleRows }))).slice(2)).toEqual([
      'Not checked against the rules in this file', 'Also checked against rules.ttl', 'Not checked against rules.ttl',
    ]);
  });

  it('never shows a tick when the rules were not checked', () => {
    const item = { text: '', show: vi.fn(), dispose: vi.fn() };
    vscode.window.createStatusBarItem = () => item;
    const rule = { name: 'rules.ttl', sameFile: false, uri: vscode.Uri.file('C:/farm/rules.ttl'), note: 'not used', unusable: true, faulty: false, notes: [] };
    const statusFor = (report: Partial<CheckReport>, ruleRows: object[]) => {
      new Display(sessionWith(report, { ruleRows } as Partial<CheckedFile>)).update();
      return item.text;
    };
    expect(statusFor({}, [])).toBe('$(pass) Ontology: no problems');
    expect(statusFor({ findings: [missingLabel('Cow')], rules: 3 }, [])).toBe('$(warning) Ontology: 1 problem, SWRL rules not run');
    expect(statusFor({}, [rule])).toBe('$(warning) Ontology: not checked against the rules');
    expect(statusFor({ findings: [missingLabel('Cow')] }, [rule])).toBe('$(warning) Ontology: 1 problem, not checked against the rules');
    expect(statusFor({}, [{ ...rule, unusable: false, faulty: true }])).toBe('$(warning) Ontology: no problems, but the rules have mistakes');
  });

  it('points to every place where an unknown word is used', () => {
    const message = 'Unknown OWL word. rdfs:subClassOf is not a word of that standard vocabulary, and it is used 1 times. To fix: replace it in Code view.';
    const session = sessionWith({ findings: [{ code: 'STRUCTURAL_INTEGRITY', iri: 'http://example.org/x', label: null, message }] });
    const [issue] = session.file!.issues;
    expect([issue.short, issue.range?.start.line]).toEqual(['Unknown word: rdfs:subClassOf', 9]);
    expect(issue.text).toContain('replace it in the file');
  });

  it('starts with a verdict that says where to begin', () => {
    const [, serious] = issuesView(sessionWith({ findings: NAMES.map(missingLabel), impossible: [FARM + 'Cow'] }));
    expect([serious.label, serious.description]).toEqual(['Not ready: 1 serious problem', 'line 7']);
    const [, smaller] = issuesView(sessionWith({ findings: NAMES.map(missingLabel) }));
    expect([smaller.label, smaller.description]).toEqual(['5 missing labels', 'line 5']);
    expect(issueLabels(issuesView(sessionWith({ findings: [missingLabel('Cow')] })))).toEqual(['Check this file', 'Problems']);
  });

  it('separates skipped rules from missing labels and previews an editable suggestion', () => {
    const session = sessionWith({ rules: 3, findings: [missingLabel('Cow'), missingLabel('Hen')] });
    const [, summary, skipped] = issuesView(session);
    expect(summary.label).toBe('2 missing labels');
    expect(summary.command.arguments.at(-1)).toBe(FARM + 'Cow');
    expect(skipped.description).toBe('3 rules');
    expect(skipped.children()[0].tooltip).toContain('contradictions');
    const page = problemPage(session.file, [{ ...session.file.issues[0], iri: FARM + 'PrawnTopping' }]);
    expect(page).toContain('SWRL skipped');
    expect(page).toContain('Suggested label <strong>Prawn Topping</strong>');
    expect(page).not.toContain('1 cause');
  });

  it('groups broken rules by cause, the biggest first', () => {
    const issue = (n: number, cause: string) => ({ id: cause + n, code: 'SHACL', severity: 1, text: `Track ${n}, ${cause}`, reasons: [{ text: 'why' }], fromRules: true, cause: { key: cause, text: cause } });
    const issues = [issue(1, 'speed: too high'), issue(1, 'date: wrong type'), issue(2, 'date: wrong type'), ...[1, 2, 3].map((n) => issue(n, 'gauge: wrong type'))];
    const [, , problems] = issuesView(sessionWith({}, { issues } as unknown as Partial<CheckedFile>));
    const rows = problems.children();
    expect(rows.map((row) => [row.label, row.description])).toEqual([
      ['gauge: wrong type', '3 places'], ['date: wrong type', '2 places'], ['Track 1, speed: too high', undefined],
    ]);
    expect(labels(rows[0].children())).toEqual(['Track 1, gauge: wrong type', 'Track 2, gauge: wrong type', 'Track 3, gauge: wrong type']);
  });

  it('points to the last written line when the file ends too early', () => {
    const document = new TextSnapshot('C:/farm/cut.ttl', TEXT + ':Goat a owl:Class ;\n\n');
    const file = checkedFile(document, { file: document.fileName, brief: false, error: 'Unparsable', errorText: 'Unexpected end of file' }, {
      nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: undefined,
    });
    setIssues(file, document);
    expect([file.issues[0].text, file.issues[0].range?.start.line]).toEqual(['Not checked: the last statement is not finished', TEXT.split('\n').length - 1]);
  });

  it('shows only the reason when the file could not be read', () => {
    const rows = issuesView(sessionWith({ error: 'ParseException', errorLine: 2, errorText: 'A dot is missing' }));
    expect(issueLabels(rows)).toEqual(['Check this file', 'Not checked: a typing mistake in or just above line 2']);
    expect(labels(rows[1].children())).toEqual(['A dot is missing']);
  });

  it('puts serious problems first and groups many of one kind', () => {
    const session = sessionWith({ findings: NAMES.map(missingLabel), impossible: [FARM + 'Cow'] });
    const [, , serious, problems] = issuesView(session);
    expect([serious.label, serious.description]).toEqual(['Serious problems', '1']);
    expect(labels(serious.children())).toEqual(['7: Cow can\'t have members']);
    expect([problems.label, problems.description]).toEqual(['Problems', '5']);
    const [group] = problems.children();
    expect([group.label, group.description]).toEqual(['Missing label', '5']);
    expect(labels(group.children())).toEqual(['Fix…', ...NAMES.map((name, i) => `${i + 5}: ${name} has no label`)]);
  });

  it('separates new problems from those of the last commit', () => {
    const session = sessionWith({ findings: ['Cow', 'Pig'].map(missingLabel) }, { since: 'your last commit' });
    session.file.issues[1].isNew = true;
    const [, , fresh, old] = issuesView(session);
    expect([fresh.label, labels(fresh.children())]).toEqual([
      'New since your last commit', ['8: Pig has no label'],
    ]);
    expect([old.label, labels(old.children())]).toEqual(['Already in your last commit', ['7: Cow has no label']]);
  });

  it('tells how many issues are hidden and how to get them back', () => {
    const session = sessionWith({ findings: NAMES.map(missingLabel) });
    session.hidden.add('MISSING_LABEL');
    const rows = issuesView(session);
    expect(issueLabels(rows)).toEqual(['Check this file', 'No problems found', '5 hidden']);
    expect(rows[2].command.command).toBe('ontocode.issues.showAll');
  });

  it('offers a longer check when the thorough check ran out of time', () => {
    const row = issuesView(sessionWith({}, { thorough: 'stopped' }))[1];
    expect([row.label, row.command.command]).toEqual(['Thorough check not finished', 'ontocode.check.longer']);
  });
});

describe('the Details list', () => {
  beforeEach(() => {
    vscode.workspace.textDocuments = [
      Object.assign(new TextSnapshot('C:/farm/farm.ttl', TEXT), { uri: vscode.Uri.file('C:/farm/farm.ttl') }),
    ];
  });

  it('describes the selected class', () => {
    const session = sessionWith({ edges: [{ from: FARM + 'Cow', to: FARM + 'Animal', type: 'subClassOf' }] });
    session.select(FARM + 'Cow');
    const rows = detailsView(session);
    expect(labels(rows)).toEqual(['Label', 'Kind of', 'Web address (IRI)', 'Used in this file']);
    expect(labels(rows[1].children())).toEqual(['Animal']);
  });

  it('distinguishes individual membership from class inheritance', () => {
    const session = sessionWith({ edges: [{ from: FARM + 'Daisy', to: FARM + 'Animal', type: 'instanceOf' }] });
    session.select(FARM + 'Daisy');
    expect(labels(detailsView(session))).toContain('Instance of');
    expect(labels(detailsView(session))).not.toContain('Kind of');
  });

  it('shows where a name is used when the file says nothing else about it', () => {
    const session = sessionWith({});
    session.select(FARM + 'Animal');
    const used = detailsView(session).find((row) => row.label === 'Used in this file');
    expect(used.collapsibleState).toBe(vscode.TreeItemCollapsibleState.Expanded);
    expect(used.children().map((row) => row.description)).toEqual([':Cow rdfs:subClassOf :Animal .']);
  });
});

describe('the status bar and the marks in the text', () => {
  const status = { text: '', tooltip: '', show: vi.fn(), dispose: vi.fn() };
  let marks: vscode.Diagnostic[];
  const shown = (session: Session): string => {
    new Display(session).update();
    return status.text;
  };

  beforeEach(() => {
    marks = [];
    vscode.window.createStatusBarItem = () => status;
    vscode.languages.createDiagnosticCollection = () => ({
      set: (_: vscode.Uri, all: vscode.Diagnostic[]) => { marks = all; }, dispose: vi.fn(),
    });
  });

  it('never says "no problems" about a file that was not checked', () => {
    expect(shown(sessionWith({ error: 'ParseException' }))).toBe('$(error) Ontology: not checked');
    const failure = { kind: 'missing', detail: '' } as const;
    expect(shown(sessionWith({}, { failure }))).toBe('$(error) Ontology: not checked');
  });

  it('says what was found and what is still running', () => {
    expect(shown(sessionWith({}))).toBe('$(pass) Ontology: no problems');
    expect(shown(sessionWith({}, { thorough: 'running' }))).toBe('$(pass) Ontology: no problems $(sync~spin)');
    expect(shown(sessionWith({}, { thorough: 'stopped' }))).toBe('$(pass) Ontology: no problems (quick check only)');
    expect(shown(sessionWith({}, { unchecked: true }))).toContain('labels not checked');
    expect(shown(sessionWith({ consistent: false }))).toBe('$(error) Ontology: 1 problem');
    const findings = ['Cow', 'Pig'].map(missingLabel);
    expect(shown(sessionWith({ findings }, { stale: true }))).toBe(
      '$(warning) Ontology: 2 problems (before your last change)',
    );
  });

  it('marks the lines, but not those of hidden kinds', () => {
    const session = sessionWith({ findings: [missingLabel('Pig')] });
    shown(session);
    expect(marks.map((mark) => [mark.message, mark.range.start.line])).toEqual([['Pig has no label', 7]]);
    session.hidden.add('MISSING_LABEL');
    shown(session);
    expect(marks).toEqual([]);
  });
});

describe('something that is two things that cannot overlap', () => {
  const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
  const NIGHT = `@prefix : <${FARM}> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
:Animal a owl:Class .
:Plant a owl:Class ; owl:disjointWith :Animal .
:Daisy a owl:NamedIndividual ;
  a :Animal ;
  a :Plant .
`;
  const type = (kind: string) => ({
    text: `Daisy is a ${kind}`, iris: [FARM + 'Daisy', FARM + kind], rm: [FARM + 'Daisy', RDF_TYPE, FARM + kind] as [string, string, string],
  });
  const rule = { text: 'Animal and Plant cannot overlap', iris: [FARM + 'Animal', FARM + 'Plant'] };
  const contradiction = (because: object[]) => {
    const document = new TextSnapshot('C:/farm/night.ttl', NIGHT);
    const entities = ['Animal', 'Plant'].map((name) => ({ iri: FARM + name, kind: 'class', label: null }))
      .concat([{ iri: FARM + 'Daisy', kind: 'individual', label: null }]) as Entity[];
    const file = checkedFile(document, {
      file: document.fileName, brief: false, entities, consistent: false, why: [{ iri: '', because }],
    } as CheckReport, { nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: NIGHT });
    setIssues(file, document);
    const session = new Session();
    session.file = file;
    session.refresh();
    return session;
  };

  it('names the thing, starts at the line that clashes and says that more may be hidden', () => {
    const session = contradiction([rule, type('Animal'), type('Plant')]);
    const [problem] = issuesView(session).find((row) => row.label === 'Serious problems').children();
    expect(problem.label).toBe('6: Daisy is Animal and Plant');
    expect(String(problem.tooltip)).toContain("Daisy can't be both Animal and Plant");
    expect(labels(problem.children())).toEqual([
      'Fix…',
      'Nothing can belong to both',
      'no overlap: Animal, Plant',
      'Daisy is a Animal',
      'Daisy is a Plant',
      'Another may show up after this fix',
    ]);
  });

  it('lists a class that can never have members beside the contradiction', () => {
    const session = contradiction([rule, type('Animal'), type('Plant')]);
    const { file } = session;
    file.report = { ...file.report, impossible: [FARM + 'Plant'] };
    setIssues(file, new TextSnapshot(file.file, NIGHT));
    session.refresh();
    const serious = issuesView(session).find((row) => row.label === 'Serious problems').children();
    expect(serious.map((row) => String(row.label).replace(/^\d+: /, ''))).toEqual([
      'Daisy is Animal and Plant', "Plant can't have members",
    ]);
  });

  it('shows only the title in the list when the panel beside it explains the rest', () => {
    const [problem] = issuesView(contradiction([rule, type('Animal'), type('Plant')]), true)
      .find((row) => row.label === 'Serious problems').children();
    expect(problem.label).toBe('6: Daisy is Animal and Plant');
    expect(String(problem.tooltip)).toContain("Daisy can't be both Animal and Plant");
    expect(problem.children).toBeUndefined();
    expect(problem.contextValue).toContain('fixable');
    expect(problem.command?.arguments).toContain(FARM + 'Daisy');
  });

  it('explains the problem in the panel, with working links to the lines and the fix', () => {
    const session = contradiction([rule, type('Animal'), type('Plant')]);
    const [issue] = issuesToExplain(session);
    const page = problemPage(session.file, [issue]);
    expect(page).toContain('<h2>Daisy can&#39;t be both Animal and Plant</h2>');
    expect(page).toContain('The file says that nothing can be both, so it contradicts itself. Only one contradiction is explained at a time, so another may show up after this fix.');
    expect(page).toContain('Compare the fixes');
    expect(page).toContain('Web address (IRI): ' + FARM + 'Daisy');
    const links = [...page.matchAll(/href="command:ontocode\.(\w+)\?([^"]+)"/g)]
      .map(([, command, args]) => [command, ...JSON.parse(decodeURIComponent(args))]);
    expect(links).toEqual([['goToReason', issue.id, 1], ['goToReason', issue.id, 2], ['goToReason', issue.id, 0], ['fix', issue.id]]);
    expect(session.issue(issue.id)).toBe(issue);
  });

  it('links the actual example to the disjoint rule and both types, even with a misleading mention', () => {
    const name = path.resolve(__dirname, '../../../test-data/inconsistent-ontology.owl');
    const ns = 'http://www.example.org/inconsistent#';
    const kind = (label: string) => ({
      text: 'Creature 1 is a ' + label, iris: [ns + 'Creature1', ns + label],
      rm: [ns + 'Creature1', RDF_TYPE, ns + label] as [string, string, string],
    });
    const because = [
      kind('Animal'), kind('Plant'),
      { ...rule, iris: [ns + 'Animal', ns + 'Plant'], rm: [ns + 'Animal', 'http://www.w3.org/2002/07/owl#disjointWith', ns + 'Plant'] as [string, string, string] },
    ];
    const original = readFileSync(name, 'utf8');
    for (const text of [original, original.replace('>Animal</rdfs:label>', '>Animal, see #Plant</rdfs:label>')]) {
      const document = new TextSnapshot(name, text);
      const file = checkedFile(document, {
        file: name, brief: false, entities: [], consistent: false, why: [{ iri: '', because }],
      } as CheckReport, { nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: text });
      setIssues(file, document);
      const issue = file.issues.find(i => i.code === 'CONTRADICTION')!;
      expect(issue.reasons.map(r => r.range!.start.line + 1)).toEqual([27, 80, 81]);
      expect(issue.reasons[0].statement).toBeUndefined();
      expect(problemPage(file, [issue])).toContain('line 27');
    }
  });

  it('does not offer edits or old line links for an outdated result', () => {
    const session = contradiction([rule, type('Animal'), type('Plant')]);
    session.file.stale = true;
    const page = problemPage(session.file, session.file.issues);
    expect(page).not.toContain('href="command:');
    expect(page).toContain('Check this file again');
    const [problem] = issuesView(session).find(row => row.label === 'Serious problems').children();
    expect(labels(problem.children())).not.toContain('Fix…');
    expect(problem.command).toBeUndefined();
    expect(problem.children().find(row => row.label.startsWith('no overlap')).command).toBeUndefined();
  });

  it('keeps the general words when the reasons do not fit one thing', () => {
    const session = contradiction([rule, { text: 'something else', iris: [FARM + 'Daisy'] }]);
    expect(session.file.issues[0].text).toBe('The ontology contradicts itself');
    expect(session.file.issues[0].explained).toBeUndefined();
  });

  it('colours only the lines that clash, and only in the checked file', () => {
    const editor = (fileName: string) => ({ document: { fileName }, setDecorations: vi.fn() });
    const [night, other] = [editor('C:/farm/night.ttl'), editor('C:/farm/other.ttl')];
    new Display(contradiction([rule, type('Plant'), type('Animal'), type('Animal')])).colour([night, other] as unknown as vscode.TextEditor[]);
    expect(night.setDecorations.mock.calls[0][1].map((range: vscode.Range) => range.start.line)).toEqual([5, 6, 3]);
    expect(other.setDecorations.mock.calls[0][1]).toEqual([]);
  });
});

describe('the Problem panel', () => {
  const farm = () => sessionWith({ findings: [missingLabel('Cow'), missingLabel('Pig')] } as Partial<CheckReport>);

  it('shows the problems of the selected name, and nothing for a name without one', () => {
    const session = farm();
    expect(issuesToExplain(session)).toHaveLength(1);
    session.select(FARM + 'Cow');
    expect(issuesToExplain(session).map((issue) => issue.iri)).toEqual([FARM + 'Cow']);
    session.select(FARM + 'Hen');
    expect(issuesToExplain(session)).toEqual([]);
  });

  it('never treats text from the file as part of the page', () => {
    const session = farm();
    const issue = { ...session.file.issues[0], text: '<img src=x onerror=alert(1)>', reasons: [{ text: '"><script>' }] };
    const page = problemPage(session.file, [issue]);
    expect(page).not.toMatch(/<img|<script/);
    expect(page).toContain("default-src 'none'");
  });

  it('has no fix button when the file cannot be changed here', () => {
    const session = farm();
    expect(problemPage(session.file, session.file.issues)).toContain('Preview fix: add a label');
    session.file.editable = false;
    expect(problemPage(session.file, session.file.issues)).not.toContain('class="fix"');
  });

  it('allows only its own commands, runs no scripts and does not redraw the same page', () => {
    const session = farm();
    const pages: string[] = [];
    const webview = { options: {}, onDidReceiveMessage() {}, set html(page: string) { pages.push(page); } };
    session.select(FARM + 'Cow');
    const panel = new ProblemView(session);
    panel.resolveWebviewView({ webview, onDidDispose() {}, onDidChangeVisibility() {} } as unknown as vscode.WebviewView);
    session.refresh();
    expect(pages).toHaveLength(1);
    session.select(FARM + 'Pig');
    expect(pages).toHaveLength(2);
    session.select(FARM + 'Hen');
    expect(pages).toHaveLength(3);
    expect(pages[2]).toBe('');
    expect(webview.options).toEqual({
      enableCommandUris: ['ontocode.fix', 'ontocode.goToReason', 'ontocode.answer', 'ontocode.problem.step', 'ontocode.undoFix', 'ontocode.labels.review', 'ontocode.select', 'ontocode.goTo'],
      enableScripts: true,
      localResourceRoots: [],
    });
    panel.dispose();
  });
});

describe('choosing and confirming a fix inside the panel', () => {
  const opened = () => {
    const session = sessionWith({ findings: [missingLabel('Cow'), missingLabel('Pig')] } as Partial<CheckReport>);
    const pages: string[] = [];
    let send: (message: unknown) => void = () => undefined;
    const webview = { options: {}, onDidReceiveMessage(handler: typeof send) { send = handler; }, set html(page: string) { pages.push(page); } };
    const panel = new ProblemView(session);
    panel.resolveWebviewView({ webview, visible: true, onDidDispose() {}, onDidChangeVisibility() {} } as unknown as vscode.WebviewView);
    session.select(FARM + 'Cow');
    return { session, panel, last: () => pages[pages.length - 1], send: (message: unknown) => send(message) };
  };
  const token = (page: string) => JSON.parse(decodeURIComponent(page.match(/ontocode\.answer\?([^"]+)"/)![1]))[0] as number;

  it('steps through the names that have a problem', () => {
    const { last } = opened();
    expect(last()).toContain('1 of 2');
    expect(last()).toContain('aria-label="Next problem"');
  });

  it('answers a choice and ignores an old answer', async () => {
    const { panel, last } = opened();
    const picked = panel.choose('What is wrong?', 'Nothing changes yet', [{ label: '<b>', description: 'line 3' }]);
    expect(last()).toContain('&lt;b&gt;');
    panel.answer(token(last()) - 1, 0);
    panel.answer(token(last()), 0);
    expect(await picked).toBe(0);
    panel.close();
    expect(last()).toContain('1 of 2');
  });

  it('fills in the results one at a time and stops when the question is gone', async () => {
    const { panel, last, send } = opened();
    const posted: unknown[] = [];
    (panel as unknown as { view: { webview: { postMessage: (message: unknown) => void } } }).view.webview.postMessage = message => posted.push(message);
    let finish: (text: string) => void = () => undefined;
    const second = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
    const third = vi.fn(async () => 'never');
    const picked = panel.choose('What is wrong?', 'Nothing changes yet',
      [{ label: 'a', description: '' }, { label: 'b', description: '' }, { label: 'c', description: '' }], [async () => 'first', second, third]);
    expect(last()).toContain('Trying it out…');
    await vi.waitFor(() => expect(second).toHaveBeenCalled());
    expect(posted).toEqual([{ result: 0, text: 'first' }]);
    send({ token: token(last()), ready: true });
    expect(posted).toHaveLength(2);
    panel.answer(token(last()), -1);
    finish('late');
    expect(await picked).toBeUndefined();
    await Promise.resolve();
    expect(third).not.toHaveBeenCalled();
    expect(posted).toHaveLength(2);
  });

  it('titles a choice with what it removes', () => {
    const { panel, last } = opened();
    void panel.choose('What is wrong?', 'Nothing changes yet', [
      { label: 'Cow is not a Pig', description: 'line 3', action: 'Remove line 3', code: '<Cow> a <Pig> .' },
    ]);
    expect(last()).toContain('<strong>Remove line 3</strong>');
    expect(last()).toContain('&lt;Cow&gt; a &lt;Pig&gt; .');
    expect(last()).toContain('Choose this if: Cow is not a Pig');
    expect(last()).toContain('Preview this change');
  });

  it('links each line the details name', () => {
    const range = new vscode.Range(11, 0, 11, 5);
    const used = new Row('Used in this file', { children: () => [new Row('Line 12', { command: command('goTo', 'Go to line', range) })] });
    const page = problemPage(sessionWith({} as Partial<CheckReport>).file!, [], { details: { name: 'Cow', rows: [used] } });
    expect(page).toContain('command:ontocode.goTo?' + encodeURIComponent(JSON.stringify([range])));
    expect(page).toContain('>Line 12</a>');
  });

  it('shows what is removed and takes Cancel as no', async () => {
    const { panel, last } = opened();
    const sure = panel.confirm({ question: 'Remove it?', change: 'Line 3 is deleted.', removed: [':Cow a :Plant .'], effect: 'Solves it', yes: 'Remove' });
    expect(last()).toContain('− :Cow a :Plant .');
    panel.answer(token(last()), -1);
    expect(await sure).toBe(false);
  });

  it('takes only known rows with words from the label page', async () => {
    const { panel, last, send } = opened();
    const chosen = panel.reviewLabels([{ name: 'Cow', suggested: '"><b>' }, { name: 'Pig', suggested: 'Pig' }], 0);
    expect(last()).toContain('value="&quot;&gt;&lt;b&gt;"');
    const id = JSON.parse(decodeURIComponent(last().match(/ontocode\.answer\?([^"]+)"/)![1]))[0];
    send({ token: id - 1, labels: [{ index: 0, text: 'old' }] });
    send({ token: id, labels: [{ index: 7, text: 'x' }, { index: 1, text: '   ' }, { index: 0, text: ' A cow ' }] });
    expect(await chosen).toEqual([{ index: 0, text: 'A cow' }]);
  });

  it('gives up an open question when the result becomes old', async () => {
    const { session, panel } = opened();
    const sure = panel.confirm({ question: 'Remove it?', change: '', removed: [], effect: '', yes: 'Remove' });
    session.file!.stale = true;
    session.refresh();
    expect(await sure).toBe(false);
  });
});

describe('the order in the sidebar', () => {
  const { contributes } = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'));

  it('starts with the check and ends with the closed sign-in part', () => {
    const views = contributes.views.ontocodeSidebar;
    expect(views[0].id).toBe('ontocode.issues');
    expect(views[views.length - 1]).toMatchObject({ id: 'ontocode.sidebarView', visibility: 'collapsed' });
  });

  it('offers the check first in an empty Issues list', () => {
    const texts = contributes.viewsWelcome.filter((welcome: { view: string }) => welcome.view === 'ontocode.issues');
    expect(texts.length).toBeGreaterThan(0);
    for (const { contents } of texts) {
      expect(contents).not.toMatch(/sign.?in/i);
    }
    expect(texts.some(({ contents }: { contents: string }) => contents.includes('(command:ontocode.check)'))).toBe(true);
    const [ready, other] = texts;
    expect(other.when).toBe('!(' + ready.when + ')');
    const endings = new RegExp(ready.when.slice(ready.when.indexOf('/') + 1, ready.when.lastIndexOf('/')), 'i');
    expect(ONTOLOGY_ENDINGS.filter(ending => !endings.test('.' + ending))).toEqual([]);
    expect(endings.test('.md')).toBe(false);
    expect(other.contents).not.toContain('Check this file');
  });
});
