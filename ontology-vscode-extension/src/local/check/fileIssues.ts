import * as vscode from 'vscode';
import type { OntologyText } from '../documents';
import { HelperEnd, Memory, explainEnd } from '../helper';
import { Issue, IssueDraft, IssueReason, Severity, finishIssue } from '../issues/issue';
import { wholeLine } from '../places';
import type { CheckReport } from '../report';

const FIRST_CHARACTER = new vscode.Range(0, 0, 0, 1);
const MEMORY_TEXT = 'This file needs more memory than the check may use';

export function fileIssues(document: OntologyText, report: CheckReport, failure: HelperEnd | null, memory: Memory): Issue[] {
    const draft = failure ? failureIssue(failure, memory)
        : report.error ? unreadableIssue(document, report, memory)
            : report.errorLine ? strictIssue(document, report)
                : emptyIssue(document);
    return draft ? [finishIssue(draft)] : [];
}

function failureIssue(failure: HelperEnd, memory: Memory): IssueDraft {
    const explained = explainEnd(failure, memory);
    const reasons = [explained ? { text: explained } : moreMemory(memory)];
    const base = { severity: Severity.Serious, reasons, range: FIRST_CHARACTER };
    if (failure.kind === 'memory') { return { ...base, code: 'MEMORY', text: MEMORY_TEXT }; }
    if (failure.kind === 'stopped') { return { ...base, code: 'STOPPED', text: 'The check stopped unexpectedly' }; }
    return { ...base, code: 'START', text: 'The check could not start on this computer' };
}

function unreadableIssue(document: OntologyText, report: CheckReport, memory: Memory): IssueDraft {
    const endedEarly = !report.errorLine && /end of (file|input)/i.test(report.errorText ?? '');
    const range = wholeLine(document, endedEarly ? lastWrittenLine(document) : Math.max(0, (report.errorLine ?? 0) - 1));
    if (/OutOfMemory/.test(report.error ?? '')) {
        return { severity: Severity.Serious, code: 'MEMORY', text: MEMORY_TEXT, reasons: [moreMemory(memory)], range };
    }
    return {
        severity: Severity.Serious, code: 'UNREADABLE', range,
        text: report.errorLine
            ? 'Not checked: a typing mistake in or just above line ' + report.errorLine
            : endedEarly ? 'Not checked: the last statement is not finished' : 'Not checked: this file cannot be read as an ontology',
        reasons: report.errorText ? [{ text: endedEarly ? 'The file ends before the closing dot or bracket' : report.errorText, range }] : []
    };
}

function lastWrittenLine(document: OntologyText): number {
    let line = document.lineCount - 1;
    while (line > 0 && !document.lineAt(line).text.trim()) { line--; }
    return line;
}

function strictIssue(document: OntologyText, report: CheckReport): IssueDraft {
    const range = wholeLine(document, (report.errorLine ?? 1) - 1);
    const text = report.errorText ?? '';
    return {
        severity: Severity.Problem, code: 'STRICT', key: text, text: 'Other tools may refuse this file',
        reasons: [{ text, range }], range
    };
}

function emptyIssue(document: OntologyText): IssueDraft | null {
    if (document.getText().trim()) { return null; }
    return { severity: Severity.Hint, code: 'EMPTY', text: 'This file is empty', range: FIRST_CHARACTER };
}

function moreMemory(memory: Memory): IssueReason {
    if (memory === '2g') { return { text: 'It already had 2 GB' }; }
    return {
        text: 'It had ' + (memory === '1g' ? '1 GB' : '512 MB') + '. Click to try with 2 GB',
        command: { command: 'ontocode.check.longer', title: 'Try with 2 GB' }
    };
}
