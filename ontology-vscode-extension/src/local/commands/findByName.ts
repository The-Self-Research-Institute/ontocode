import * as vscode from 'vscode';
import type { Session } from '../check/session';
import type { EditorPlaces } from '../editor';
import { count } from '../numbers';
import type { EntityKind } from '../report';
import { compareNames } from '../views/outline';

interface NameItem extends vscode.QuickPickItem {
    label: string;
    detail: string;
}

const MOST_SHOWN = 200;
const KINDS: Record<EntityKind, string> = {
    class: 'class', objectProperty: 'property', dataProperty: 'property', individual: 'individual', annotationProperty: 'annotation property'
};

export function findByName(session: Session, places: EditorPlaces, typed = ''): void {
    const names = session.file?.names;
    const entities = (session.file?.entities ?? []).filter(e => !names?.standard.has(e.iri));
    const items: NameItem[] = [
        ...entities.map(e => ({ iri: e.iri, kind: KINDS[e.kind] })), ...(names?.untyped ?? []).map(iri => ({ iri, kind: 'other name' })),
        ...(names?.rules ?? []).filter(iri => !session.file?.byIri.has(iri)).map(iri => ({ iri, kind: 'SHACL rule' }))
    ].map(({ iri, kind }) => ({ label: session.name(iri), description: kind, detail: iri, alwaysShow: true }))
        .sort((a, b) => compareNames(a.label, b.label));
    const picker: vscode.QuickPick<NameItem> = vscode.window.createQuickPick();
    const show = (value: string): void => {
        const found = matching(items, value.trim().toLowerCase());
        picker.title = count(found.length) + ' of ' + count(items.length);
        picker.items = found.slice(0, MOST_SHOWN);
    };
    picker.placeholder = 'Find a class, property or individual by name or web address';
    picker.matchOnDetail = true;
    picker.value = typed;
    show(typed);
    picker.onDidChangeValue(show);
    picker.onDidAccept(() => {
        const [picked] = picker.selectedItems;
        picker.hide();
        if (picked) { void places.select(picked.detail); }
    });
    picker.onDidHide(() => picker.dispose());
    picker.show();
}

function matching(items: NameItem[], words: string): NameItem[] {
    if (!words) { return items; }
    const starts = (item: NameItem): number => Number(item.label.toLowerCase().startsWith(words));
    return items.filter(i => i.label.toLowerCase().includes(words) || i.detail.toLowerCase().includes(words))
        .sort((a, b) => starts(b) - starts(a) || a.label.length - b.label.length);
}
