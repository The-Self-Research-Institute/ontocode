import * as path from 'path';
import type { OntologyText } from '../documents';
import type { Helper, HelperRun } from '../helper';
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
        const reports = await this.reports(document, sources);
        if (!stillCurrent()) { return; }
        this.remember(file.file, sources);
        const { issues, rows } = ruleResults(document, sources, reports);
        file.issues = [...file.issues, ...issues];
        file.ruleRows = rows;
        file.rules = 'done';
        onChange();
    }

    private async reports(document: OntologyText, sources: RuleSource[]): Promise<RuleReport[]> {
        const folder = new TemporaryFolder();
        const reports: RuleReport[] = [];
        try {
            const data = document.isDirty
                ? folder.write('unsaved' + path.extname(document.fileName), document.getText()) : document.fileName;
            const args = sources.map((source, i) => {
                if (source.place === 'inside') { return 'inside'; }
                return source.unsaved ? folder.write('rules' + i + '.ttl', source.text) : source.file;
            });
            const run = this.helper.run<RuleReport>(['rules', data, ...args], report => reports.push(report));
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
