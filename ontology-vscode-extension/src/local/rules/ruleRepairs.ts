import { closest } from '../names';
import { SHACL } from '../text/format';

export interface WordRepair {
    suggestion?: string;
    splitInto?: string[];
}

const MEANT: Record<string, string> = {
    shape: 'node', shapes: 'node', extends: 'node', valueShape: 'node', required: 'minCount', mandatory: 'minCount',
    min: 'minCount', minOccurs: 'minCount', max: 'maxCount', maxOccurs: 'maxCount', type: 'datatype', range: 'class',
    enum: 'in', regex: 'pattern', comment: 'description', label: 'name'
};
const CHECKS = [
    'class', 'datatype', 'nodeKind', 'minCount', 'maxCount', 'minExclusive', 'minInclusive', 'maxExclusive', 'maxInclusive', 'minLength',
    'maxLength', 'pattern', 'languageIn', 'uniqueLang', 'equals', 'disjoint', 'lessThan', 'lessThanOrEquals', 'not', 'and', 'or', 'xone',
    'node', 'property', 'qualifiedValueShape', 'qualifiedMinCount', 'qualifiedMaxCount', 'closed', 'hasValue', 'in'
];
const OTHER_WORDS = [
    'path', 'targetClass', 'targetNode', 'targetSubjectsOf', 'targetObjectsOf', 'severity', 'message', 'name', 'description', 'order',
    'group', 'defaultValue', 'deactivated', 'flags', 'ignoredProperties', 'NodeShape', 'PropertyShape'
];
const WORDS = [...CHECKS, ...OTHER_WORDS].map(word => SHACL + word);

export function repairOf(word: string): WordRepair {
    if (word === 'length') { return { splitInto: [SHACL + 'minLength', SHACL + 'maxLength'] }; }
    const suggestion = MEANT[word] ? SHACL + MEANT[word]
        : WORDS.find(known => known.toLowerCase() === (SHACL + word).toLowerCase()) ?? closest(SHACL + word, WORDS);
    return { suggestion };
}

export function isCheck({ suggestion, splitInto }: WordRepair): boolean {
    return Boolean(splitInto) || CHECKS.some(check => suggestion === SHACL + check);
}
