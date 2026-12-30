import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Entity } from '../report';

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const outlines = new WeakMap<CheckedFile, Outline>();

export class Outline {
    private readonly childrenByParent = new Map<string, string[]>();
    private readonly withParent = new Set<string>();
    private readonly labelCounts = new Map<string, number>();
    private readonly webNameCounts = new Map<string, number>();

    static of(file: CheckedFile): Outline {
        const known = outlines.get(file) ?? new Outline(file);
        outlines.set(file, known);
        return known;
    }

    private constructor(private readonly file: CheckedFile) {
        for (const edge of file.edges.filter(e => e.type === 'subClassOf')) {
            const children = this.childrenByParent.get(edge.to);
            if (children) { children.push(edge.from); } else { this.childrenByParent.set(edge.to, [edge.from]); }
            this.withParent.add(edge.from);
        }
        for (const entity of file.entities) {
            if (file.names.standard.has(entity.iri)) { continue; }
            const webName = entity.kind + '|' + localName(entity.iri);
            if (!entity.label) { this.webNameCounts.set(webName, (this.webNameCounts.get(webName) ?? 0) + 1); }
            if (entity.label) { this.labelCounts.set(labelKey(entity), (this.labelCounts.get(labelKey(entity)) ?? 0) + 1); }
        }
    }

    children(iri: string): string[] {
        return this.childrenByParent.get(iri) ?? [];
    }

    isTop(entity: Entity): boolean {
        return entity.kind !== 'class' || !this.withParent.has(entity.iri);
    }

    sharesItsLabel(iri: string): boolean {
        const entity = this.file.byIri.get(iri);
        return Boolean(entity?.label) && (this.labelCounts.get(labelKey(entity as Entity)) ?? 0) > 1;
    }

    sharesItsWebName(iri: string): boolean {
        const entity = this.file.byIri.get(iri);
        return Boolean(entity && !entity.label) && (this.webNameCounts.get(entity?.kind + '|' + localName(iri)) ?? 0) > 1;
    }

    linked(iri: string, type: string, direction: 'from' | 'to'): string[] {
        const other = direction === 'from' ? 'to' : 'from';
        return this.file.edges.filter(e => e.type === type && e[direction] === iri).map(e => e[other]);
    }
}

export function sortedByName(iris: string[], name: (iri: string) => string): string[] {
    const names = new Map(iris.map(iri => [iri, name(iri)]));
    return [...iris].sort((a, b) => collator.compare(names.get(a) ?? '', names.get(b) ?? ''));
}

export function compareNames(a: string, b: string): number {
    return collator.compare(a, b);
}

function labelKey(entity: Entity): string {
    return entity.kind + '|' + entity.label;
}
