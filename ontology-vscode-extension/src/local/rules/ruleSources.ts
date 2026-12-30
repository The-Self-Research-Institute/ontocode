import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { OntologyText, TURTLE_FILE } from '../documents';
import { holdsOnlyShaclRules, holdsShaclRules } from '../fileKind';

const RULES_INSIDE = 'urn:ontocode:health:shacl-shapes';
const MOST_FILES_READ = 500;
const MOST_SOURCES = 20;
const LARGEST_RULE_FILE = 5e6;

export interface RuleSource {
    file: string;
    place: 'inside' | 'own' | 'nearby';
    text: string;
    unsaved: boolean;
}

export function findRuleSources(document: OntologyText): RuleSource[] {
    const text = document.getText();
    const own = holdsShaclRules(text) && TURTLE_FILE.test(document.fileName);
    const sources: RuleSource[] = [];
    if (own) { sources.push({ file: document.fileName, place: 'own', text, unsaved: document.isDirty }); }
    if (text.includes(RULES_INSIDE)) { sources.push({ file: document.fileName, place: 'inside', text: '', unsaved: false }); }
    if (own && holdsOnlyShaclRules(text)) { return sources; }
    for (const file of turtleFilesNextTo(document.fileName)) {
        if (sources.length >= MOST_SOURCES) { break; }
        const nearby = readRules(file);
        if (nearby) { sources.push(nearby); }
    }
    return sources;
}

function turtleFilesNextTo(file: string): string[] {
    const folder = path.dirname(file);
    try {
        return fs.readdirSync(folder).filter(name => TURTLE_FILE.test(name)).slice(0, MOST_FILES_READ)
            .map(name => path.join(folder, name))
            .filter(other => other.toLowerCase() !== file.toLowerCase());
    } catch {
        return [];
    }
}

function readRules(file: string): RuleSource | null {
    const open = vscode.workspace.textDocuments.find(d => d.fileName.toLowerCase() === file.toLowerCase());
    try {
        if (!open && fs.statSync(file).size > LARGEST_RULE_FILE) { return null; }
        const text = open ? open.getText() : fs.readFileSync(file, 'utf8');
        return holdsShaclRules(text) ? { file, place: 'nearby', text, unsaved: Boolean(open?.isDirty) } : null;
    } catch {
        return null;
    }
}
