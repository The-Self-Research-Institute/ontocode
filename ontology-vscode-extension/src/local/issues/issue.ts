import * as vscode from 'vscode';
import { issueName } from '../../../webview-src/utils/healthReportLabels';
import type { Statement } from '../report';

export enum Severity { Serious, Problem, Hint }

export interface IssueReason {
    text: string;
    short?: string;
    formal?: string;
    range?: vscode.Range;
    uri?: vscode.Uri;
    statement?: Statement;
    command?: vscode.Command;
}

export interface Issue {
    id: string;
    code: string;
    severity: Severity;
    text: string;
    short?: string;
    iri?: string;
    suggestion?: string;
    splitInto?: string[];
    range?: vscode.Range;
    reasons: IssueReason[];
    reasonsAreExamples?: boolean;
    isNew?: boolean;
    fixed?: string;
    fromRules?: boolean;
    cause?: { key: string; text: string };
}

export type IssueDraft = Omit<Issue, 'id' | 'reasons'> & { key?: string; reasons?: IssueReason[] };

const OWN_KIND_NAMES: Record<string, string> = {
    SAME: 'Same name used twice',
    IMPORT: 'Imported file not here',
    DATATYPE: 'Data type outside the OWL 2 list',
    CONTRADICTION: 'Contradiction',
    IMPOSSIBLE: 'Class that can\'t have members',
    UNREADABLE: 'File not readable',
    MEMORY: 'Not enough memory',
    START: 'Check did not start',
    STOPPED: 'Check stopped',
    STRICT: 'Not accepted by every tool',
    EMPTY: 'Empty file',
    DATA_FILE: 'Data file',
    NAME: 'Name described nowhere',
    SHACL: 'Breaks a SHACL rule',
    RULE_MISTAKE: 'Mistake in a SHACL rule',
    RULES_REFUSED: 'SHACL rules not usable here'
};

export function kindName(code: string): string {
    return OWN_KIND_NAMES[code] ?? issueName(code);
}

export function finishIssue({ key, ...draft }: IssueDraft): Issue {
    const about = draft.code === 'CONTRADICTION' ? '' : draft.iri ?? '';
    return { ...draft, id: [draft.code, about, key ?? ''].join('|'), reasons: draft.reasons ?? [] };
}
