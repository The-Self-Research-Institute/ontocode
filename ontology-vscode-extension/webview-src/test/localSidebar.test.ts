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
    expect(labels(issuesView(sessionWith({})))).toEqual(['Check this file', 'No problems found']);
  });

  it('does not say "no problems" when only a part was checked', () => {
    const session = sessionWith({ health: [['MISSING_LABEL', 'UNAVAILABLE', null]] });
    expect(labels(issuesView(session))).toEqual([
      'Check this file', 'Labels were not checked', 'No contradictions found',
    ]);
  });

  it('shows only the reason when the file could not be read', () => {
    const rows = issuesView(sessionWith({ error: 'ParseException', errorLine: 2, errorText: 'A dot is missing' }));
    expect(labels(rows)).toEqual(['Check this file', 'Not checked: a typing mistake in or just above line 2']);
    expect(labels(rows[1].children())).toEqual(['A dot is missing']);
  });

  it('puts serious problems first and groups many of one kind', () => {
    const session = sessionWith({ findings: NAMES.map(missingLabel), impossible: [FARM + 'Cow'] });
    const [, serious, problems] = issuesView(session);
    expect([serious.label, serious.description]).toEqual(['Serious problems', '1']);
    expect(labels(serious.children())).toEqual(['Cow can\'t have members']);
    expect([problems.label, problems.description]).toEqual(['Problems', '5']);
    const [group] = problems.children();
    expect([group.label, group.description]).toEqual(['Missing label', '5']);
    expect(labels(group.children())).toEqual(['Fix…', ...NAMES.map((name) => name + ' has no label')]);
  });

  it('separates new problems from those of the last commit', () => {
    const session = sessionWith({ findings: ['Cow', 'Pig'].map(missingLabel) }, { since: 'your last commit' });
    session.file.issues[1].isNew = true;
    const [, fresh, old] = issuesView(session);
    expect([fresh.label, labels(fresh.children())]).toEqual([
      'New since your last commit', ['Pig has no label'],
    ]);
    expect([old.label, labels(old.children())]).toEqual(['Already in your last commit', ['Cow has no label']]);
  });

  it('tells how many issues are hidden and how to get them back', () => {
    const session = sessionWith({ findings: NAMES.map(missingLabel) });
    session.hidden.add('MISSING_LABEL');
    const rows = issuesView(session);
    expect(labels(rows)).toEqual(['Check this file', 'No problems found', '5 hidden']);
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
