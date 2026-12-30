import * as path from 'path';
import { OntologyText, TextSnapshot } from '../documents';
import type { Helper, HelperRun } from '../helper';
import type { Issue } from '../issues/issue';
import type { RuleReport } from '../report';
import { ruleResults } from '../rules/ruleIssues';
import { RuleSource, findRuleSources } from '../rules/ruleSources';
import { TemporaryFolder } from '../temporary';
import type { CheckedFile } from './checkedFile';

export class RuleCheck {
    private readonly filesByRuleFile = new Map<string, Set<string>>();
    private running: HelperRun | null = null;

    constructor(private readonly helper: Helper) { }

    stop(): void {
        this.running?.stop();
    }

    filesUsing(ruleFile: string): Set<string> {
        return this.filesByRuleFile.get(ruleFile.toLowerCase()) ?? new Set();
    }

    async run(file: CheckedFile, document: OntologyText, stillCurrent: () => boolean, onChange: () => void): Promise<void> {
        const sources = findRuleSources(document);
        if (!sources.length) { return; }
        file.rules = 'running';
        onChange();
        const reports = await this.reports(document, sources, document.isDirty ? document.getText() : null);
        if (!stillCurrent()) { return; }
        const older = file.older ? await this.reports(document, sources, file.older.content) : null;
        if (!stillCurrent()) { return; }
        this.remember(file.file, sources);
        const { issues, rows } = ruleResults(document, sources, reports);
        if (older) { markNewFindings(issues, new TextSnapshot(file.file, file.older?.text ?? ''), sources, older); }
        file.issues = [...file.issues.filter(issue => !issue.fromRules), ...issues];
        file.ruleRows = rows;
        file.rules = 'done';
        onChange();
    }

    private async reports(document: OntologyText, sources: RuleSource[], content: string | Buffer | null): Promise<RuleReport[]> {
        const folder = new TemporaryFolder();
        const reports: RuleReport[] = [];
        try {
            const copyOf = (original: string, name: string, text: string | Buffer): string[] => ['--original', original, folder.write(name, text)];
            const data = content === null ? [document.fileName] : copyOf(document.fileName, 'data' + path.extname(document.fileName), content);
            const args = sources.flatMap((source, i) => {
                if (source.place === 'inside') { return ['inside']; }
                return source.unsaved ? copyOf(source.file, 'rules' + i + '.ttl', source.text) : [source.file];
            });
            const run = this.helper.run<RuleReport>(['rules', ...data, ...args], report => reports.push(report));
            this.running = run;
            await run.done;
            if (this.running === run) { this.running = null; }
        } finally {
            folder.remove();
        }
        return reports;
    }

    private remember(file: string, sources: RuleSource[]): void {
        for (const source of sources.filter(s => s.place === 'nearby')) {
            const key = source.file.toLowerCase();
            this.filesByRuleFile.set(key, this.filesUsing(key).add(file));
        }
    }
}

function markNewFindings(issues: Issue[], older: OntologyText, sources: RuleSource[], reports: RuleReport[]): void {
    const compared = reports.filter(r => !r.refused && (!r.status || r.status === 'COMPLETE'));
    if (compared.length < sources.length) { return; }
    const before = new Set(ruleResults(older, sources, compared).issues.map(i => i.id));
    for (const issue of issues) { issue.isNew = !before.has(issue.id); }
}
