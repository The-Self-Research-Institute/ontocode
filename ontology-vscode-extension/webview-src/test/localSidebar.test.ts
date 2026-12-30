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
import type { Row } from '../../src/local/views/row';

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
    expect([serious.label, serious.description]).toEqual(['Not ready: 1 serious problem', 'start at line 7']);
    const [, smaller] = issuesView(sessionWith({ findings: NAMES.map(missingLabel) }));
    expect([smaller.label, smaller.description]).toEqual(['5 problems, 1 cause', 'start at line 5']);
    expect(issueLabels(issuesView(sessionWith({ findings: [missingLabel('Cow')] })))).toEqual(['Check this file', 'Problems']);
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
  });
});
