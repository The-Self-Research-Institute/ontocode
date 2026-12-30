import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import { originOf } from '../check/fileNames';
import type { Session } from '../check/session';
import { count, plural } from '../numbers';
import type { EntityKind } from '../report';
import { Outline, sortedByName } from './outline';
import { Row, RowOptions, command, limited } from './row';

const KINDS: Array<[EntityKind, string, string]> = [
    ['class', 'Classes', 'symbol-class'],
    ['objectProperty', 'Object properties', 'arrow-right'],
    ['dataProperty', 'Data properties', 'symbol-field'],
    ['individual', 'Individuals', 'person'],
    ['annotationProperty', 'Annotation properties', 'note']
];
const OPEN_CLASSES_BELOW = 80;
const OPEN_OTHERS_BELOW = 20;

export const FIND_BY_NAME: RowOptions = { description: 'use Find by name', command: command('find', 'Find by name') };

export function entitiesView(session: Session, detailsVisible: boolean): Row[] {
    const file = session.file;
    if (!file?.entities.length) { return []; }
    const rows = new EntityRows(session, file);
    const showDetails = new Row('Show details', {
        icon: 'layout-sidebar-right', color: 'textLink.foreground', description: 'on the right',
        tooltip: 'Opens a second sidebar on the right.\nIt shows more about the name you pick in this list.',
        command: command('showDetails', 'Show details')
    });
    return [...(detailsVisible ? [] : [showDetails]), ...KINDS.flatMap(([kind, title, icon]) => rows.section(kind, title, icon)), ...rows.others(), ...rows.leftOut()];
}

class EntityRows {
    private readonly outline: Outline;
    private readonly rules: Set<string>;

    constructor(private readonly session: Session, private readonly file: CheckedFile) {
        this.outline = Outline.of(file);
        this.rules = new Set(file.names.rules);
    }

    section(kind: EntityKind, title: string, icon: string): Row[] {
        const { standard, undeclared } = this.file.names;
        const all = this.file.entities.filter(e => e.kind === kind && !standard.has(e.iri) && !undeclared.has(e.iri) && !this.rules.has(e.iri));
        if (!all.length) { return []; }
        const top = all.filter(e => this.outline.isTop(e)).map(e => e.iri);
        const deprecated = top.filter(iri => this.file.deprecated.has(iri));
        const current = top.filter(iri => !this.file.deprecated.has(iri));
        const row = (iri: string): Row => (kind === 'class' ? this.classRow(iri, new Set()) : this.row(iri, { icon, context: 'entity' }));
        const list = (iris: string[]): Row[] => limited(this.sorted(iris), row, FIND_BY_NAME);
        return [new Row(title, {
            icon: 'folder', description: count(all.length), open: kind === 'class',
            children: () => [...list(current), ...(deprecated.length ? [new Row('Deprecated', {
                icon: 'archive', description: count(deprecated.length), children: () => list(deprecated)
            })] : [])]
        })];
    }

    others(): Row[] {
        const { untyped, undeclared, standard } = this.file.names;
        const properties = [...undeclared].filter(iri => !standard.has(iri));
        return [
            ...this.group('Properties', properties, 'note', 'The file uses these properties, but does not say which kind they are.'),
            ...this.group('SHACL rules', [...this.rules], 'checklist', 'They say what the data must look like.'),
            ...this.group('Other names', untyped, 'symbol-misc', 'The file says something about these names, but not what kind of thing they are.')
        ];
    }

    private group(title: string, iris: string[], icon: string, tooltip: string): Row[] {
        return iris.length ? [new Row(title, {
            icon: 'folder', description: count(iris.length), open: iris.length < OPEN_OTHERS_BELOW, tooltip,
            children: () => limited(this.sorted(iris), iri => this.row(iri, { icon, context: 'other name' }), FIND_BY_NAME)
        })] : [];
    }

    leftOut(): Row[] {
        const amount = [...this.file.names.standard].filter(iri => !iri.startsWith('file:')).length;
        return amount ? [new Row(plural(amount, 'standard word') + ' not shown', {
            icon: 'eye-closed', tooltip: 'Words that belong to SHACL or to the W3C tests, not to this file.'
        })] : [];
    }

    private classRow(iri: string, above: Set<string>): Row {
        const children = this.outline.children(iri).filter(child => !above.has(child));
        const withThis = new Set([...above, iri]);
        return this.row(iri, {
            icon: 'symbol-class', context: 'entity class', open: this.file.entities.length < OPEN_CLASSES_BELOW,
            children: children.length
                ? () => limited(this.sorted(children), child => this.classRow(child, withThis), FIND_BY_NAME) : undefined
        });
    }

    private row(iri: string, options: RowOptions): Row {
        const issues = this.session.issuesOf(iri).length;
        const sameName = this.outline.sharesItsLabel(iri) ? localName(iri)
            : this.outline.sharesItsWebName(iri) ? originOf(iri, this.file.names) : '';
        return new Row(this.session.name(iri), {
            ...options, iri, color: issues ? 'list.warningForeground' : undefined,
            description: [sameName, issues ? plural(issues, 'issue') : ''].filter(Boolean).join(' · '),
            command: command('select', 'Select', iri)
        });
    }

    private sorted(iris: string[]): string[] {
        return sortedByName(iris, iri => this.session.name(iri));
    }
}
