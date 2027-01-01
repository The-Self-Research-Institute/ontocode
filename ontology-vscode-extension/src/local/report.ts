export type EntityKind = 'class' | 'objectProperty' | 'dataProperty' | 'individual' | 'annotationProperty';
export type Statement = [subject: string, predicate: string, object: string];

export interface Entity {
    iri: string;
    kind: EntityKind;
    label: string | null;
}

export interface Edge {
    from: string;
    to: string;
    type: string;
    name?: string;
}

export interface Reason {
    text: string;
    formal?: string;
    iris: string[];
    rm?: Statement;
    self?: boolean;
}

export interface Explanation {
    iri: string;
    because: Reason[];
}

export interface Finding {
    code: string;
    iri: string | null;
    label: string | null;
    message: string;
}

export interface EntityDetails {
    note?: string;
    must?: string[];
}

export interface Follow {
    iri: string;
    under: string;
    because: Reason;
}

export interface Reasoning {
    consistent?: boolean;
    impossible?: string[];
    why?: Explanation[];
    follows?: Follow[];
}

export interface KindList {
    classes: Array<{ iri: string; kinds: string[]; more: number }>;
    more: number;
}

export interface KindChanges {
    gained: KindList;
    lost: KindList;
    compared?: boolean;
}

export interface CheckReport extends Reasoning {
    kinds?: KindChanges;
    file: string;
    brief: boolean;
    findings?: Finding[];
    health?: Array<[code: string, status: string, reason: string | null]>;
    more?: Record<string, EntityDetails>;
    entities?: Entity[];
    edges?: Edge[];
    deprecated?: string[];
    error?: string;
    errorLine?: number;
    errorText?: string;
    solved?: boolean;
    imports?: string[];
    missing?: string[];
    deepComing?: boolean;
    rules?: number;
}

export interface ThoroughReport extends Reasoning {
    deep: 'done' | 'stopped' | 'failed';
    message?: string;
}

export interface ComparedItem {
    text: string;
    iris: string[];
    language?: string;
}

export interface ComparedSide {
    entities: ComparedItem[];
    entitiesTotal: number;
    statements: ComparedItem[];
    statementsTotal: number;
    names: ComparedItem[];
    namesTotal: number;
    otherLanguage?: number;
}

export interface ComparisonReport {
    onlyThere?: ComparedSide;
    onlyHere?: ComparedSide;
    unnamed?: number;
    moved?: { amount: number; from?: string; to?: string };
    error?: string;
}

export interface RuleReport {
    n: number;
    rules?: number;
    warnings?: string[];
    refused?: string;
    status?: string;
    why?: string | null;
    unmatched?: string[];
    missing?: string[];
    undecided?: number;
    found?: RuleFinding[];
}

export interface RuleFinding {
    severity: 'ERROR' | 'WARNING' | 'INFO';
    message: string;
    iri: string | null;
    label: string | null;
    shape: string | null;
    shapeLabel: string | null;
    path: string | null;
    value: string | null;
    constraint: string | null;
    valueHasNoType?: boolean;
}
