import * as vscode from 'vscode';
import type { Issue } from '../issues/issue';
import { LineStarts } from '../lineStarts';
import type { TextChange } from '../text/change';

export function movedOffset(offset: number, changes: TextChange[], isEnd: boolean): number {
    let shift = 0;
    for (const { start, end, text } of changes) {
        const isBefore = offset >= end && (end > start || offset > start || isEnd);
        if (isBefore) {
            shift += text.length - (end - start);
        } else {
            return offset > start ? start + shift : offset + shift;
        }
    }
    return offset + shift;
}

export function moveMarks(issues: Issue[], before: string, after: string, changes: TextChange[]): void {
    const oldLines = new LineStarts(before);
    const newLines = new LineStarts(after);
    const move = (position: vscode.Position, isEnd: boolean): vscode.Position => {
        const start = position.line < oldLines.count ? oldLines.startOf(position.line) : before.length;
        return newLines.positionAt(movedOffset(start + position.character, changes, isEnd));
    };
    const moved = (range?: vscode.Range): vscode.Range | undefined => range && new vscode.Range(move(range.start, false), move(range.end, true));
    for (const issue of issues) {
        issue.range = moved(issue.range);
        for (const reason of issue.reasons) {
            if (!reason.uri) { reason.range = moved(reason.range); }
        }
    }
}
