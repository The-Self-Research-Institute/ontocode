import { createHash } from 'crypto';

interface Fix {
    description: string;
    before: string;
    after: string;
}

export class FixHistory {
    private done: Fix[] = [];
    private undone: Fix[] = [];

    get any(): boolean {
        return this.done.length + this.undone.length > 0;
    }

    get unsaved(): string[] {
        return this.done.map(fix => fix.description);
    }

    record(description: string, before: string, after: string): void {
        this.done.push({ description, before: digest(before), after: digest(after) });
        this.undone = [];
    }

    undo(text: string): boolean {
        return moveLast(this.done, this.undone, fix => fix.before === digest(text));
    }

    redo(text: string): boolean {
        return moveLast(this.undone, this.done, fix => fix.after === digest(text));
    }

    clear(): void {
        this.done = [];
        this.undone = [];
    }
}

function moveLast(from: Fix[], to: Fix[], matches: (fix: Fix) => boolean): boolean {
    const last = from[from.length - 1];
    if (!last || !matches(last)) { return false; }
    from.pop();
    to.push(last);
    return true;
}

function digest(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}
