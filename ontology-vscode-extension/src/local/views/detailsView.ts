import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Session } from '../check/session';
import { indexOfDocument } from '../entityIndex';
import { count } from '../numbers';
import { FIND_BY_NAME } from './entitiesView';
import { Outline, sortedByName } from './outline';
import { Row, command, limited } from './row';

const OPEN_LIST_BELOW = 30;
const MOST_LINE_TEXT = 90;

export function detailsView(session: Session, selected = session.selected): Row[] {
    const { file } = session;
    if (!file || !selected) { return []; }
    const outline = Outline.of(file);
    const details = file.details[selected] ?? {};
    const linked = (type: string, direction: 'from' | 'to'): string[] => outline.linked(selected, type, direction);
    const names = (title: string, iris: string[], icon: string): Row[] => nameRows(session, outline, title, iris, icon);
    const described = [
        ...(details.note ? [new Row('Definition', { description: details.note, tooltip: details.note })] : []),
        ...names('Kind of', linked('subClassOf', 'from'), 'symbol-class'),
        ...names('Instance of', linked('instanceOf', 'from'), 'symbol-class'),
        ...(details.must?.length ? [new Row('Must have', {
            description: count(details.must.length), open: true,
            children: () => (details.must ?? []).map(text => new Row(text, { icon: 'link' }))
        })] : []),
        ...names('Narrower classes', linked('subClassOf', 'to'), 'symbol-class'),
        ...names('Members', linked('instanceOf', 'to'), 'person'),
        ...names('Same members as', [...linked('equivalentClass', 'from'), ...linked('equivalentClass', 'to')], 'arrow-both'),
        ...names('Can share no members with', [...linked('disjointWith', 'from'), ...linked('disjointWith', 'to')], 'circle-slash')
    ];
    return [
        new Row('Label', { description: file.byIri.get(selected)?.label ?? 'none' }),
        ...described,
        new Row('Web address (IRI)', { description: selected, tooltip: selected }),
        ...useRows(file, selected, !described.length)
    ];
}

function nameRows(session: Session, outline: Outline, title: string, iris: string[], icon: string): Row[] {
    if (!iris.length) { return []; }
    const row = (iri: string): Row => new Row(session.name(iri), {
        icon, description: outline.sharesItsLabel(iri) ? localName(iri) : '', command: command('select', 'Select', iri)
    });
    return [new Row(title, {
        description: count(iris.length), open: iris.length < OPEN_LIST_BELOW,
        children: () => limited(sortedByName(iris, iri => session.name(iri)), row, FIND_BY_NAME)
    })];
}

function useRows(file: CheckedFile, iri: string, open: boolean): Row[] {
    const document = file.large ? undefined : vscode.workspace.textDocuments.find(d => d.fileName === file.file);
    if (!document) { return []; }
    const index = indexOfDocument(document);
    const definition = index.definition(iri)?.use;
    const ranges = index.uses(iri).filter(use => use !== definition).map(use => index.rangeOf(use));
    if (!ranges.length) { return []; }
    return [new Row('Used in this file', {
        description: count(ranges.length), open,
        children: () => limited(ranges, range => {
            const text = document.lineAt(range.start.line).text.trim();
            return new Row('Line ' + (range.start.line + 1), {
                description: text.slice(0, MOST_LINE_TEXT), tooltip: text, command: command('goTo', 'Go to line', range)
            });
        }, { description: 'use Find all uses', command: command('findUses', 'Find all uses', iri) })
    })];
}
