import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import { EntityIndex, EntityUse, indexOf } from '../entityIndex';
import type { RuleFinding } from '../report';
import { OWL, SHACL } from '../text/format';
import type { RuleSource } from './ruleSources';
import { withoutBrackets } from './ruleWords';

const FARTHEST_CONSTRAINT = 2000;
const FARTHEST_TERM = 600;

export function placeOfRule(source: RuleSource, finding: RuleFinding): vscode.Range | undefined {
    const index = indexOfRules(source);
    const paths = index.uses(withoutBrackets(finding.path));
    if (!finding.path || !paths.length) { return undefined; }
    const component = (finding.constraint ?? '').replace(/ConstraintComponent$/, '');
    const constraint = SHACL + component.charAt(0).toLowerCase() + component.slice(1);
    const nextRule = (start: number): number =>
        index.uses(SHACL + 'path').find(u => u.start > start)?.start ?? start + FARTHEST_CONSTRAINT;
    const holdsConstraint = (use: EntityUse): boolean =>
        index.uses(constraint).some(u => u.start > use.start && u.start < nextRule(use.start));
    return index.rangeOf(paths.find(holdsConstraint) ?? paths[0]);
}

export function placeOfMistake(source: RuleSource, text: string): vscode.Range | undefined {
    const index = indexOfRules(source);
    const use = unsupportedTerm(index, text) ?? contradictingRule(index, text) ?? namedShape(index, text);
    return use ? index.rangeOf(use) : undefined;
}

export function placesOfWord(source: RuleSource, iri: string): vscode.Range[] {
    return usesOfWord(source, iri).map(use => indexOfRules(source).rangeOf(use));
}

export function usesOfWord(source: RuleSource, iri: string): EntityUse[] {
    return indexOfRules(source).uses(iri);
}

function indexOfRules(source: RuleSource): EntityIndex {
    return indexOf('rules:' + source.file, source.text, source.text);
}

function termIri(term: string): string {
    return term === 'owl:imports' ? OWL + 'imports' : SHACL + term.slice('sh:'.length);
}

function unsupportedTerm(index: EntityIndex, text: string): EntityUse | undefined {
    const match = /support (owl:imports|sh:\w+|[^(]*\((sh:\w+)\))/.exec(text);
    return match ? index.uses(termIri(match[2] ?? match[1]))[0] : undefined;
}

function contradictingRule(index: EntityIndex, text: string): EntityUse | undefined {
    const match = /^the rule on ([^:]+):.*?(sh:\w+)/.exec(text);
    if (!match) { return undefined; }
    const named = index.all.filter(u => localName(u.iri) === match[1].trim());
    const terms = index.uses(termIri(match[2]));
    return named.find(u => terms.some(t => t.start > u.start && t.start < u.start + FARTHEST_TERM)) ?? named[0];
}

function namedShape(index: EntityIndex, text: string): EntityUse | undefined {
    const match = /^(.+?)(?:: | has no constraints)/.exec(text);
    const iri = match && index.definedNames().find(name => localName(name) === match[1]);
    return iri ? index.definition(iri)?.use : undefined;
}
