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
    const items: NameItem[] = (session.file?.entities ?? [])
        .map(e => ({ label: session.name(e.iri), description: KINDS[e.kind], detail: e.iri, alwaysShow: true }))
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
