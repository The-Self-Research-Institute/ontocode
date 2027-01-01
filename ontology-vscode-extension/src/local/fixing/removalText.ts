import * as vscode from 'vscode';
import type { Proposal } from './fileEditor';

export const MOST_LISTED = 5;

export function deletedPlace({ document, changes: [{ start, end }] }: Proposal): { first: number; lines: number; whole: boolean } {
    const all = document.getText();
    const deleted = all.slice(start, end);
    const from = start + Math.max(0, deleted.search(/\S/));
    const ahead = all.slice(all.lastIndexOf('\n', from - 1) + 1, from);
    return {
        first: document.positionAt(from).line + 1,
        lines: all.slice(from, end).trimEnd().split('\n').length,
        whole: !ahead.trim() && (/\n[ \t\r]*$/.test(deleted) || /^[ \t\r]*(\n|$)/.test(all.slice(end)))
    };
}

export function deletedLines(proposal: Proposal): string {
    const { first, lines, whole } = deletedPlace(proposal);
    if (lines > 1) {
        return whole ? lines + ' lines are deleted, from line ' + first + '.'
            : 'Parts of ' + lines + ' lines are deleted, from line ' + first + '.';
    }
    return (whole ? 'Line ' : 'A part of line ') + first + ' is deleted.';
}

export function removedText({ document, changes: [{ start, end }] }: Proposal): string[] {
    const deleted = document.getText(new vscode.Range(document.positionAt(start), document.positionAt(end)));
    return deleted.split('\n').map(line => line.trim()).filter(Boolean).slice(0, MOST_LISTED);
}
