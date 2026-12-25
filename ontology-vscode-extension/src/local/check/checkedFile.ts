import type { OntologyText } from '../documents';
import type { OlderVersion } from '../git';
import type { HelperEnd, Memory } from '../helper';
import type { Issue } from '../issues/issue';
import type { CheckReport, Edge, Entity, EntityDetails } from '../report';
import type { RuleRow } from '../rules/ruleIssues';
import { uncheckedStyle } from '../text/format';

export type ThoroughState = '' | 'running' | 'done' | 'stopped' | 'failed';

const WATCHED_TEXT_LENGTH = 5e6;

export interface CheckedFile {
    file: string;
    large: boolean;
    report: CheckReport;
    failure: HelperEnd | null;
    entities: Entity[];
    edges: Edge[];
    byIri: Map<string, Entity>;
    details: Record<string, EntityDetails>;
    deprecated: Set<string>;
    issues: Issue[];
    leftOut: number;
    nearby: OntologyText[];
    older: OlderVersion | null;
    unchecked: boolean;
    style: string;
    slowChecks: string[];
    memory: Memory;
    thoroughSeconds: number;
    thorough: ThoroughState;
    thoroughProblem: string;
    comparing: boolean;
    since: string;
    rules: '' | 'running' | 'done';
    ruleRows: RuleRow[];
    seen: string | undefined;
    stale: boolean;
}

export type RunFacts = Pick<CheckedFile, 'nearby' | 'older' | 'memory' | 'thoroughSeconds' | 'failure' | 'large' | 'seen'>;

export function checkedFile(document: OntologyText, report: CheckReport, facts: RunFacts): CheckedFile {
    const entities = report.entities ?? [];
    const health = report.health ?? [];
    const failed = Boolean(report.error) || facts.failure !== null;
    const text = document.getText();
    const unchecked = !failed && health.some(([, status]) => status === 'UNAVAILABLE') && Boolean(text.trim());
    return {
        ...facts,
        file: document.fileName,
        report,
        entities,
        edges: report.edges ?? [],
        byIri: new Map(entities.map(e => [e.iri, e])),
        details: report.more ?? {},
        deprecated: new Set(report.deprecated ?? []),
        issues: [],
        leftOut: 0,
        unchecked,
        style: unchecked ? uncheckedStyle(text) : '',
        slowChecks: health.filter(([, , reason]) => reason === 'TIME_LIMIT').map(([code]) => code),
        thorough: report.deepComing ? 'running' : '',
        thoroughProblem: '',
        comparing: false,
        since: '',
        rules: '',
        ruleRows: [],
        stale: false
    };
}

export function openIssues(file: CheckedFile): Issue[] {
    return file.issues.filter(issue => !issue.fixed);
}

export function fingerprint(document: OntologyText, large: boolean): string | undefined {
    if (large) { return undefined; }
    const text = document.getText();
    return text.length <= WATCHED_TEXT_LENGTH ? text : 'version ' + document.version;
}
