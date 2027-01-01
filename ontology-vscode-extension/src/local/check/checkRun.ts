import * as path from 'path';
import type { OntologyText } from '../documents';
import type { OlderVersion } from '../git';
import { Helper, HelperEnd, Memory, memoryFor } from '../helper';
import type { CheckReport, ThoroughReport } from '../report';
import { TemporaryFolder } from '../temporary';

type AnyReport = CheckReport | ThoroughReport;

export interface CheckRun {
    quick: Promise<CheckReport | null>;
    older: Promise<CheckReport | null>;
    thorough: Promise<ThoroughReport | null>;
    end: Promise<HelperEnd>;
    stop: () => void;
}

export interface RunSettings {
    document: OntologyText;
    older: OlderVersion | null;
    thoroughSeconds: number;
    memory: Memory;
}

export function startCheck(helper: Helper, { document, older, thoroughSeconds, memory }: RunSettings): CheckRun {
    const folder = new TemporaryFolder();
    const extension = path.extname(document.fileName);
    const source = document.isDirty ? folder.write('unsaved' + extension, document.getText()) : document.fileName;
    const args = ['check', '--original', document.fileName, '--thorough-seconds', String(thoroughSeconds)];
    if (older) { args.push('--older', folder.write('older' + extension, older.content)); }
    const quick = new Once<CheckReport | null>();
    const brief = new Once<CheckReport | null>();
    const thorough = new Once<ThoroughReport | null>();
    const run = helper.run<AnyReport>([...args, source], report => {
        if ('deep' in report) { thorough.set(report); } else if (report.brief) { brief.set(report); } else { quick.set(report); }
    }, memory);
    void run.done.then(() => {
        quick.set(null);
        brief.set(null);
        thorough.set(null);
        folder.remove();
    });
    return { quick: quick.value, older: brief.value, thorough: thorough.value, end: run.done, stop: run.stop };
}

export async function checkOnce(helper: Helper, text: string, original: string, thoroughSeconds: number, before?: string): Promise<{ quick: CheckReport; thorough: ThoroughReport | null } | null> {
    const folder = new TemporaryFolder();
    try {
        const file = folder.write('trial' + path.extname(original), text);
        const reports: AnyReport[] = [];
        const args = ['check', '--original', original, '--thorough-seconds', String(thoroughSeconds)];
        if (before !== undefined) { args.push('--before', folder.write('before' + path.extname(original), before)); }
        args.push(file);
        await helper.run<AnyReport>(args, report => reports.push(report), memoryFor(text.length)).done;
        const quick = reports.find((r): r is CheckReport => !('deep' in r));
        const thorough = reports.find((r): r is ThoroughReport => 'deep' in r);
        return quick ? { quick, thorough: thorough ?? null } : null;
    } finally {
        folder.remove();
    }
}

class Once<T> {
    readonly value: Promise<T>;
    private resolve: (value: T) => void = () => undefined;

    constructor() {
        this.value = new Promise(resolve => { this.resolve = resolve; });
    }

    set(value: T): void {
        this.resolve(value);
    }
}
