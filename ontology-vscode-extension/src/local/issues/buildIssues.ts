import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import { disjointRule, saysNoOverlap } from '../disjointGroups';
import type { OntologyText } from '../documents';
import { holdsOnlyData, holdsOnlyShaclRules } from '../fileKind';
import { unknownNames } from '../names';
import { blocksOf, findEntity, findImport, findStatement, findUse, findWord, headerOf } from '../places';
import type { Entity, Finding, Reason, Reasoning } from '../report';
import { findTriple } from '../statementPlaces';
import { fitsEverywhere } from '../text/edits';
import { dataFileIssue, healthIssue, undeclaredNames, unknownWord } from './healthIssues';
import { Clash, clashOf, saysKind } from './clash';
import { inheritedReasons } from './inherited';
import { explainTogether } from './rootCause';
import { Issue, IssueDraft, IssueReason, Severity, clashingLines, finishIssue } from './issue';

const MOST_USES_SHOWN = 10;
const STANDARD_WORD_LIST = /^http:\/\/www\.w3\.org\/(ns\/shacl|1999\/02\/22-rdf-syntax-ns|2000\/01\/rdf-schema|2002\/07\/owl)#?$/;

export interface IssueSource extends Reasoning {
    text: OntologyText | null;
    nearby: OntologyText[];
    withPlaces: boolean;
    entities: Entity[];
    findings: Finding[];
    deprecated: string[];
    missing: string[];
    allImportsFound: boolean;
    checkNames: boolean;
}

export function buildIssues(source: IssueSource): { issues: Issue[]; leftOut: number } {
    return new IssueBuilder(source).build();
}

function firstStep(reasons: IssueReason[]): vscode.Range | undefined {
    const rank = (reason: IssueReason): number => (saysNoOverlap(reason.text) ? 2 : saysKind(reason.statement) ? 0 : 1);
    return reasons.filter(reason => reason.range && !reason.uri).sort((a, b) => rank(a) - rank(b))[0]?.range;
}

class IssueBuilder {
    private readonly drafts: IssueDraft[] = [];
    private readonly byIri: Map<string, Entity>;
    private readonly deprecated: Set<string>;
    private readonly missing: string[];
    private leftOut = 0;

    constructor(private readonly source: IssueSource) {
        this.byIri = new Map(source.entities.map(e => [e.iri, e]));
        this.deprecated = new Set(source.deprecated);
        this.missing = source.missing.filter(iri => !STANDARD_WORD_LIST.test(iri));
    }

    build(): { issues: Issue[]; leftOut: number } {
        this.addReasoning();
        this.addMissingImports();
        this.addFindings(this.addUnknownNames());
        this.addSharedLabels();
        const { text, withPlaces } = this.source;
        const header = text && withPlaces ? headerOf(text) : undefined;
        return { issues: this.drafts.map(d => finishIssue({ ...d, range: d.range ?? header })), leftOut: this.leftOut };
    }

    private addReasoning(): void {
        const why = new Map((this.source.why ?? []).map(w => [w.iri, w.because]));
        if (this.source.consistent === false) {
            const because = why.get('') ?? [];
            const clash = clashOf(because);
            this.addSerious(because, {
                code: 'CONTRADICTION', iri: clash?.about ?? because[0]?.iris[0], clash,
                text: clash ? this.name(clash.about) + ' can\'t be both ' + this.both(clash)
                    : 'The ontology contradicts itself',
                short: clash && this.name(clash.about) + ' is ' + this.both(clash),
                explained: clash && { text: 'The file says that nothing can be both, so it contradicts itself', short: 'Nothing can belong to both' },
                note: { text: 'Only one contradiction is explained at a time, so another may show up after this fix', short: 'Another may show up after this fix' }
            });
        }
        const before = this.drafts.length;
        const impossible = this.source.impossible ?? [];
        const { why: known, under } = inheritedReasons(why, this.source.follows ?? [], iri => this.name(iri));
        for (const iri of impossible) {
            const because = known.get(iri) ?? [];
            const clash = clashOf(because, iri);
            this.addSerious(because, {
                code: 'IMPOSSIBLE', iri, clash, text: this.name(iri) + ' can\'t have members',
                explained: clash && { text: 'Its members would be both ' + this.both(clash) + ', and the file says that nothing can be both' }
            });
        }
        for (const draft of explainTogether(this.drafts.splice(before), iri => this.name(iri), under)) { this.drafts.push(draft); }
    }

    private both(clash: Clash): string {
        return clash.both.map(iri => this.name(iri)).join(' and ');
    }

    private addSerious(because: Reason[], draft: Omit<IssueDraft, 'severity'>): void {
        const subject = draft.iri ? this.name(draft.iri) : '';
        const reasons = this.reasons(because).map(reason => (subject ? { ...reason, text: reason.text.replace(/^it (?=is |must )/, () => subject + ' ') } : reason));
        const [first] = clashingLines({ clash: draft.clash, reasons });
        this.drafts.push({ ...draft, severity: Severity.Serious, reasons, range: first ?? firstStep(reasons) ?? this.place(draft.iri) });
    }

    private addMissingImports(): void {
        const document = this.located();
        for (const iri of this.missing) {
            const file = iri.startsWith('file:');
            const name = localName(iri.replace(/[/#]$/, ''));
            this.drafts.push({
                severity: file ? Severity.Problem : Severity.Hint, code: 'IMPORT', key: iri,
                text: file ? 'This file imports ' + name + ', but there is no such file' : 'This file imports ' + iri + ', which is not in this folder',
                short: (file ? 'File not found: ' : 'Not in this folder: ') + name,
                range: (document && findImport(document, iri)) ?? undefined,
                reasons: [{
                    text: file ? 'Correct the path, or put the file there.'
                        : 'Nothing is fetched from the internet, so what it says was not checked. To include it, save a copy in this folder and check again.',
                    short: file ? 'correct the path, or put the file there' : 'save a copy here to include it'
                }]
            });
        }
    }

    private addUnknownNames(): Set<string> {
        const { text, nearby, checkNames, withPlaces } = this.source;
        if (!text || !checkNames || this.missing.length) { return new Set(); }
        const described = new Set([text, ...nearby].flatMap(d => [...blocksOf(d).keys()]));
        const unknown = unknownNames(this.source.entities.map(e => e.iri), described)
            .map(u => ({ ...u, range: withPlaces ? findUse(text, u.iri) : null }))
            .filter(u => u.range || !withPlaces);
        for (const { iri, suggestion, range } of unknown) {
            this.drafts.push({
                severity: suggestion ? Severity.Problem : Severity.Hint, code: 'NAME', iri, suggestion,
                text: localName(iri) + ' is described nowhere' + (suggestion ? '. Did you mean ' + localName(suggestion) + '?' : ''),
                range: range ?? undefined
            });
        }
        return new Set(unknown.map(u => localName(u.iri)));
    }

    private addFindings(unknown: Set<string>): void {
        const nearbyNames = new Set(this.source.nearby.flatMap(d => [...blocksOf(d).keys()].map(localName)));
        const content = this.source.text?.getText() ?? '';
        const undeclaredIsFine = this.source.allImportsFound || holdsOnlyShaclRules(content);
        const undeclaredElsewhere: Finding[] = [];
        for (const finding of this.source.findings) {
            const undeclared = undeclaredNames(finding);
            if (finding.code === 'IMPORT_NOT_CHECKED') { continue; }
            if (undeclared) {
                const all = (names: Set<string>): boolean => names.size > 0 && undeclared.names.every(n => names.has(n));
                if (undeclaredIsFine || all(nearbyNames) || all(unknown)) { continue; }
                if (holdsOnlyData(content)) {
                    undeclaredElsewhere.push(finding);
                    continue;
                }
            }
            this.addFinding(finding, unknown);
        }
        if (undeclaredElsewhere.length) { this.drafts.push(dataFileIssue(undeclaredElsewhere)); }
    }

    private addFinding(finding: Finding, unknown: Set<string>): void {
        const iri = finding.iri ?? '';
        const aboutLabel = finding.code === 'MISSING_LABEL';
        if (aboutLabel && unknown.has(localName(iri))) { return; }
        if ((aboutLabel || finding.code === 'ISOLATED_CLASS') && this.deprecated.has(iri)) {
            this.leftOut++;
            return;
        }
        const word = unknownWord(finding);
        const document = this.located();
        const uses = word && document ? findWord(document, word) : [];
        const issue = healthIssue(finding, i => this.name(i));
        const fits = !document || !issue.suggestion || fitsEverywhere(document.getText(), uses.map(range => document.offsetAt(range.start)), issue.suggestion);
        this.drafts.push({
            ...issue, suggestion: fits ? issue.suggestion : undefined, range: uses[0] ?? this.place(iri),
            ...(uses.length ? { reasons: uses.slice(0, MOST_USES_SHOWN).map(range => ({ text: 'used here', range })), reasonsAreExamples: true } : {})
        });
    }

    private addSharedLabels(): void {
        const groups = new Map<string, Entity[]>();
        for (const entity of this.source.entities) {
            if (!entity.label || this.deprecated.has(entity.iri)) { continue; }
            const key = entity.kind + '|' + entity.label;
            groups.set(key, [...(groups.get(key) ?? []), entity]);
        }
        for (const group of groups.values()) {
            if (group.length < 2) { continue; }
            this.drafts.push({
                severity: Severity.Problem, code: 'SAME', iri: group[1].iri,
                text: group.length + ' entities are called "' + group[0].label + '"',
                reasons: group.map(e => ({ text: localName(e.iri), range: this.place(e.iri) })),
                reasonsAreExamples: true, range: this.place(group[1].iri)
            });
        }
    }

    private reasons(because: Reason[]): IssueReason[] {
        const telling = (reason: Reason): number => Number(/cannot overlap$|must be of type|only one value/.test(reason.text));
        return [...because].sort((a, b) => telling(b) - telling(a)).map(reason => this.reason(reason));
    }

    private reason({ text, formal, iris, rm }: Reason): IssueReason {
        const short = text.replace(/^(.+) and (.+) cannot overlap$/, 'no overlap: $1, $2').replace(/^it is a kind of /, 'a kind of ');
        const base = { text, formal, short, statement: rm, drawn: rm, axiom: formal + ' ' + iris.join(' '), about: iris[0] };
        const document = this.located();
        if (!document) { return base; }
        const texts = [document, ...this.source.nearby];
        for (const written of rm ? texts : []) {
            const range = findTriple(written, rm!);
            if (range) { return { ...base, range, uri: written === document ? undefined : written.uri }; }
        }
        for (const written of texts) {
            const uri = written === document ? undefined : written.uri;
            const rule = saysNoOverlap(text) ? disjointRule(written, iris) : undefined;
            if (rule) { return { ...base, statement: rule.direct ? rm : undefined, range: rule.range, uri }; }
            const range = saysNoOverlap(text) ? null : findStatement(written, iris);
            if (range) { return { ...base, range, uri }; }
        }
        const nearest = saysNoOverlap(text) ? undefined : iris.map(iri => this.place(iri)).find(Boolean);
        return { ...base, statement: undefined, range: nearest };
    }

    private name(iri: string): string {
        return this.byIri.get(iri)?.label || localName(iri);
    }

    private located(): OntologyText | null {
        return this.source.withPlaces ? this.source.text : null;
    }

    private place(iri: string | undefined | null): vscode.Range | undefined {
        const document = this.located();
        return (document && iri ? findEntity(document, iri) : null) ?? undefined;
    }
}
