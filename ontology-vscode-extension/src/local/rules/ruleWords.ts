import type { HealthCheckResult, HealthIssue } from '../../../webview-src/services/healthReportTypes';
import { checkStatusText, shaclCheckWord } from '../../../webview-src/utils/healthReportLabels';
import type { RuleFinding, RuleReport } from '../report';

const PLAIN_MESSAGES: Array<[RegExp, string]> = [
    [/^Data value (.+?) is not greater than or equal to (.+?)$/, '$1 is below the minimum, $2'],
    [/^Data value (.+?) is not less than or equal to (.+?)$/, '$1 is above the maximum, $2'],
    [/^Data value (.+?) is not greater than (.+?)$/, '$1 must be above $2'],
    [/^Data value (.+?) is not less than (.+?)$/, '$1 must be below $2'],
    [/^minCount\[\d+\]: Invalid cardinality: expected min (\d+): Got count = (\d+)$/, 'At least $1 needed, $2 found'],
    [/^maxCount\[\d+\]: Invalid cardinality: expected max (\d+): Got count = (\d+)$/, 'At most $1 allowed, $2 found'],
    [/^Pattern\[([\s\S]*)\]: Does not match: '([\s\S]*)'$/, '“$2” does not match $1']
];

export function withoutBrackets(iri: string | null): string {
    return (iri ?? '').replace(/^<|>$/g, '');
}

export function plainMessage(message: string): string {
    return PLAIN_MESSAGES.reduce((text, [pattern, plain]) => text.replace(pattern, plain), message);
}

export function shortMessage(message: string): string | undefined {
    const wrongForm = /^(“[\s\S]*”) does not match /.exec(message);
    return wrongForm ? wrongForm[1] + ' has the wrong form' : undefined;
}

export function shortMistake(text: string): string {
    return text
        .replace(/^(sh:\S+) is not a SHACL term.*$/, '$1: unknown SHACL term')
        .replace(/^(.+?) has no constraints, so it checks nothing\.?$/, '$1 checks nothing')
        .replace(/^the rule on ([^:]+): (sh:\w+ \S+) is bigger than (sh:\w+ \S+?),.*$/, '$1: $2 is above $3')
        .replace(/(: | above )sh:/g, '$1');
}

export function checkWord(finding: RuleFinding): string {
    const shacl = {
        shapeIri: finding.shape, shapeLabel: finding.shapeLabel, path: finding.path,
        value: finding.value, constraint: finding.constraint
    };
    const word = shaclCheckWord({ shacl } as unknown as HealthIssue) ?? 'Breaks a rule';
    const plain = word.replace(/^text doesn.t match the pattern$/i, 'wrong format');
    return plain.charAt(0).toLowerCase() + plain.slice(1);
}

export function statusNote(report: RuleReport): string {
    const check = { code: 'SHACL_SHAPES', status: report.status, reason: report.why };
    return checkStatusText(check as unknown as HealthCheckResult).toLowerCase();
}
