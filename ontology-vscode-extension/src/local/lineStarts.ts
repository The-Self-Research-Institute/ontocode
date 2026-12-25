import * as vscode from 'vscode';

export class LineStarts {
    private readonly starts: Uint32Array;

    constructor(text: string) {
        const starts = [0];
        for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) { starts.push(at + 1); }
        this.starts = Uint32Array.from(starts);
    }

    get count(): number {
        return this.starts.length;
    }

    startOf(line: number): number {
        return this.starts[line];
    }

    positionAt(offset: number): vscode.Position {
        let low = 0;
        let high = this.starts.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (this.starts[middle] <= offset) { low = middle; } else { high = middle - 1; }
        }
        return new vscode.Position(low, offset - this.starts[low]);
    }

    rangeOf(span: { start: number; end: number }): vscode.Range {
        return new vscode.Range(this.positionAt(span.start), this.positionAt(span.end));
    }
}
