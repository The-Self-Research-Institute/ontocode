import { ChangePlan, NOT_IN_A_KNOWN_FORM, NO_BLOCK, StatementObject, cutLinesOr, replaceText } from './change';
import { RDF, RDFS, lineBreakOf } from './format';
import { XmlStatement, XmlSubject, scanXml } from './xmlScan';

const LONGEST_INDENT = 8;

export function addToXml(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    const all = scanXml(text).subjects.filter(s => s.iri === iri);
    const subject = all.find(s => s.depth === 1) ?? all.find(s => !s.fromId);
    if (!subject) { return NO_BLOCK; }
    const lineBreak = lineBreakOf(text);
    const lead = text.slice(text.lastIndexOf('\n', subject.start - 1) + 1, subject.start);
    const ownLine = /^[ \t]*$/.test(lead);
    const element = elementFor(subject, predicate, object);
    const indent = childIndent(text, subject, lead);
    if (subject.selfClosed) {
        const closing = /\s*\/>$/.exec(text.slice(subject.start, subject.end))?.[0].length ?? 2;
        const inside = ownLine ? lineBreak + indent + element + lineBreak + lead : element;
        return replaceText(subject.end - closing, subject.end, '>' + inside + '</' + subject.tag + '>');
    }
    if (!ownLine) { return replaceText(subject.end, subject.end, element); }
    const closesOnSameLine = /^[ \t]*<\//.test(text.slice(subject.end, subject.end + 200));
    return replaceText(subject.end, subject.end, lineBreak + indent + element + (closesOnSameLine ? lineBreak + lead : ''));
}

export function removeFromXml(text: string, iri: string, predicate: string, object: StatementObject): ChangePlan {
    const statement = findStatement(text, iri, predicate, object);
    return statement ? cutLinesOr(text, statement.start, statement.end) : NOT_IN_A_KNOWN_FORM;
}

export function changeInXml(text: string, iri: string, predicate: string, object: StatementObject, replacement: string): ChangePlan {
    const statement = findStatement(text, iri, predicate, object);
    return statement ? replaceText(statement.textStart, statement.textEnd, escapeXml(replacement)) : NOT_IN_A_KNOWN_FORM;
}

function findStatement(text: string, iri: string, predicate: string, object: StatementObject): XmlStatement | null {
    const { subjects, decode } = scanXml(text);
    const matches = (statement: XmlStatement): boolean => {
        if (statement.predicate !== predicate || statement.nested || statement.literalXml) { return false; }
        if (object.iri !== undefined) { return statement.resource === object.iri; }
        const written = text.slice(statement.textStart, statement.textEnd);
        const language = statement.datatype ? '' : statement.language;
        return statement.resource === null && !statement.selfClosed && !written.includes('<!')
            && decode(written) === object.text && language.toLowerCase() === object.language.toLowerCase();
    };
    return subjects.filter(s => s.iri === iri).flatMap(s => s.statements).find(matches) ?? null;
}

function childIndent(text: string, subject: XmlSubject, lead: string): string {
    const next = /^[ \t]*\r?\n([ \t]*)<(?![\/!])/.exec(text.slice(subject.end, subject.end + 400));
    if (next && !subject.selfClosed) { return next[1]; }
    const unit = /\n([ \t]+)<(?![\/!?])/.exec(text.slice(0, 200_000))?.[1] ?? '    ';
    return lead + (unit.length > LONGEST_INDENT ? '    ' : unit);
}

function elementFor(subject: XmlSubject, predicate: string, object: StatementObject): string {
    const tag = shortName(subject, predicate);
    if (object.iri !== undefined) {
        const resource = shortName(subject, RDF + 'resource');
        const value = escapeXml(object.iri).replace(/"/g, '&quot;');
        return `<${tag.name}${tag.declaration}${resource.declaration} ${resource.name}="${value}"/>`;
    }
    const language = object.language ? ` xml:lang="${object.language}"` : '';
    return `<${tag.name}${tag.declaration}${language}>${escapeXml(object.text)}</${tag.name}>`;
}

function shortName(subject: XmlSubject, iri: string): { name: string; declaration: string } {
    for (const [prefix, namespace] of Object.entries(subject.prefixes)) {
        const known = prefix && namespace && iri.startsWith(namespace);
        if (known && /^[A-Za-z_][\w.-]*$/.test(iri.slice(namespace.length))) {
            return { name: prefix + ':' + iri.slice(namespace.length), declaration: '' };
        }
    }
    const cut = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1;
    const prefix = iri.startsWith(RDFS) && !('rdfs' in subject.prefixes) ? 'rdfs' : 'ns0';
    return { name: prefix + ':' + iri.slice(cut), declaration: ` xmlns:${prefix}="${iri.slice(0, cut)}"` };
}

function escapeXml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
