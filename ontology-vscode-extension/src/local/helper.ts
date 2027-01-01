import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export type Memory = '512m' | '1g' | '2g';

const MAIN_CLASS = 'self.research.ontology.owlEditor.service.LocalCheckMain';
const LIMITS = ['-Djdk.xml.entityExpansionLimit=10000000', '-Djdk.xml.totalEntitySizeLimit=2000000000'];
const REQUEST_ON_INPUT = '-';
const LINE_BREAK = 10;
const KEPT_ERROR_TEXT = 6000;

export interface HelperEnd {
    kind: 'finished' | 'missing' | 'blocked' | 'memory' | 'stopped';
    detail: string;
}

export type Verdict = 'as asked' | 'different' | 'not finished';

export interface HelperRun {
    stop: () => void;
    done: Promise<HelperEnd>;
}

export class Helper {
    private readonly java: string;
    private readonly libraries: string;

    constructor(folder: string, private readonly log: (text: string) => void) {
        this.java = path.join(folder, 'java', 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
        this.libraries = path.join(folder, 'lib');
        if (process.platform !== 'win32') { allowToRun(this.java); }
    }

    get installed(): boolean {
        return fs.existsSync(this.java) && fs.existsSync(this.libraries);
    }

    run<T>(args: string[], onReport: (report: T) => void, memory: Memory = '512m'): HelperRun {
        return this.start(args, memory, line => {
            if (line.startsWith('{')) { onReport(JSON.parse(line) as T); }
        });
    }

    async verify(args: string[], before: string, after: string): Promise<Verdict> {
        const lines: string[] = [];
        const input = Buffer.concat([Buffer.from(before), Buffer.from([0]), Buffer.from(after)]);
        const end = await this.start(['edit', ...args], memoryFor(input.length), line => lines.push(line), input).done;
        if (end.kind !== 'finished') { return 'not finished'; }
        return lines[lines.length - 1] === 'OK' ? 'as asked' : 'different';
    }

    private start(args: string[], memory: Memory, onLine: (line: string) => void, input = Buffer.alloc(0)): HelperRun {
        let child: ChildProcess;
        try {
            const classpath = path.join(this.libraries, '*');
            child = spawn(this.java, ['-Xmx' + memory, ...LIMITS, '-cp', classpath, MAIN_CLASS, REQUEST_ON_INPUT], { windowsHide: true });
        } catch (error) {
            return { stop: () => undefined, done: Promise.resolve(this.didNotStart(error as NodeJS.ErrnoException)) };
        }
        child.stdin?.on('error', () => undefined);
        child.stdin?.end(Buffer.concat([Buffer.from(JSON.stringify(args) + '\n'), input]));
        return { stop: () => { child.kill(); }, done: this.follow(child, onLine) };
    }

    private follow(child: ChildProcess, onLine: (line: string) => void): Promise<HelperEnd> {
        let errors = '';
        const lines = new LineReader(onLine);
        child.stderr?.on('data', (data: Buffer) => { errors = (errors + data.toString()).slice(-KEPT_ERROR_TEXT); });
        child.stdout?.on('data', (data: Buffer) => lines.add(data));
        return new Promise(resolve => {
            child.on('error', error => resolve(this.didNotStart(error)));
            child.on('close', (code, signal) => {
                lines.finish();
                if (code === 0) {
                    resolve({ kind: 'finished', detail: '' });
                    return;
                }
                this.log('Java ended: ' + (signal ?? 'code ' + code) + (errors.trim() ? '\n' + errors.trim() : ''));
                const memory = /OutOfMemory|reserve enough space|insufficient memory/i.test(errors);
                resolve({ kind: memory ? 'memory' : 'stopped', detail: errors.trim() || 'It ended with code ' + code });
            });
        });
    }

    private didNotStart(error: NodeJS.ErrnoException): HelperEnd {
        this.log('Java did not start: ' + error.message);
        return { kind: error.code === 'ENOENT' ? 'missing' : 'blocked', detail: error.code ?? error.message };
    }
}

function allowToRun(program: string): void {
    try {
        fs.chmodSync(program, 0o755);
    } catch {
        return;
    }
}

export function explainEnd(end: HelperEnd, memory: Memory): string {
    if (end.kind === 'missing') { return 'Its Java program is missing. A virus scanner may have removed it.'; }
    if (end.kind === 'blocked') {
        return 'This computer did not let its Java program start (' + end.detail + '). Company rules or a virus scanner may block it.';
    }
    if (end.kind === 'memory') {
        const free = memory.replace('g', ' GB').replace('m', ' MB');
        return /reserve enough|insufficient memory/i.test(end.detail)
            ? 'This computer has no ' + free + ' of memory free. Close other programs and try again.' : '';
    }
    const lines = end.detail.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('at '));
    return (lines.find(l => /Error|Exception/.test(l)) ?? lines[lines.length - 1] ?? 'It stopped unexpectedly').slice(0, 200);
}

export function memoryFor(size: number): Memory {
    if (size > 60e6) { return '2g'; }
    return size > 20e6 ? '1g' : '512m';
}

class LineReader {
    private parts: Buffer[] = [];

    constructor(private readonly onLine: (line: string) => void) { }

    add(data: Buffer): void {
        this.parts.push(data);
        if (!data.includes(LINE_BREAK)) { return; }
        const all = Buffer.concat(this.parts);
        let start = 0;
        for (let end = all.indexOf(LINE_BREAK); end >= 0; end = all.indexOf(LINE_BREAK, start)) {
            this.onLine(all.toString('utf8', start, end).trim());
            start = end + 1;
        }
        this.parts = start < all.length ? [all.subarray(start)] : [];
    }

    finish(): void {
        const rest = Buffer.concat(this.parts).toString('utf8').trim();
        this.parts = [];
        if (rest) { this.onLine(rest); }
    }
}
