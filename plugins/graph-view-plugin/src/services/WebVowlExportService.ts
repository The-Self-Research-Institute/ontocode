import { OntologyEdge, OntologyNode } from '../types';
import { authHeaders } from '../utils/authHeaders';

type Label = Record<string, string>;

export interface WebVowlOtherAnnotation {
  identifier: string;
  language: string;
  value: string;
  type: 'iri' | 'label';
}

export interface WebVowlHeader {
  iri?: string;
  title?: string;
  titleLanguage?: string;
  version?: string;
  authors?: string[];
  description?: string;
  descriptionLanguage?: string;
  labels?: Label;
  comments?: Label;
  other?: Record<string, WebVowlOtherAnnotation[]>;
  prefixes?: Record<string, string>;
  annotationRows?: WebVowlAnnotationRow[];
}

export interface WebVowlAnnotationRow {
  property: string;
  value: string;
  language?: string;
  iri: boolean;
}

interface ClassAttribute {
  id: string;
  iri?: string;
  baseIri?: string;
  label?: Label;
  comment?: Label;
  attributes?: string[];
  union?: string[];
  intersection?: string[];
  complement?: string[];
  equivalent?: string[];
  individuals?: Array<{ iri: string; labels: Label }>;
  instances?: number;
}

interface PropertyAttribute {
  id: string;
  iri?: string;
  baseIri?: string;
  label?: Label;
  comment?: Label;
  attributes?: string[];
  domain: string;
  range: string;
  inverse?: string;
  superproperty?: string[];
  subproperty?: string[];
  cardinality?: string;
  minCardinality?: string;
  maxCardinality?: string;
}

export interface WebVowlDocument {
  _comment: string;
  header: Record<string, unknown>;
  namespace: unknown[];
  class: Array<{ id: string; type: string }>;
  classAttribute: ClassAttribute[];
  datatype: Array<{ id: string; type: string }>;
  datatypeAttribute: Array<{ id: string; iri: string; label: Label }>;
  property: Array<{ id: string; type: string }>;
  propertyAttribute: PropertyAttribute[];
}

const LANG = 'undefined';
const OWL_THING = 'http://www.w3.org/2002/07/owl#Thing';
const RDFS_LITERAL = 'http://www.w3.org/2000/01/rdf-schema#Literal';

const isThing = (iri: string) => iri === OWL_THING || iri === 'owl:Thing' || iri.endsWith('owl#Thing');
const isLiteral = (iri: string) => iri === RDFS_LITERAL || iri.endsWith('rdf-schema#Literal');
const localName = (iri: string) => iri.split(/[#/]/).filter(Boolean).pop() || iri;
const baseIriOf = (iri: string) => {
  const cut = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  return cut > 0 ? iri.slice(0, cut) : iri;
};

const labelOf = (iri: string, text?: string): Label => ({
  'IRI-based': localName(iri),
  [LANG]: text || localName(iri)
});

const groupTypeOf = (node: OntologyNode): 'owl:unionOf' | 'owl:intersectionOf' | 'owl:complementOf' => {
  const kind = String(node.metadata?.setOperator || '').toLowerCase();
  if (kind.includes('intersection')) return 'owl:intersectionOf';
  if (kind.includes('complement')) return 'owl:complementOf';
  return 'owl:unionOf';
};

const characteristicsOf = (edge: OntologyEdge): string[] => {
  const meta = edge.metadata || {};
  const listed = (meta.characteristics || []).map((c: unknown) => String(c).toLowerCase());
  const has = (flag: string) => !!meta[flag] || listed.some((c: string) => c.startsWith(flag.toLowerCase()));
  const result: string[] = [];
  if (has('functional')) result.push('functional');
  if (has('inverseFunctional')) result.push('inverse functional');
  if (has('transitive')) result.push('transitive');
  if (has('symmetric')) result.push('symmetric');
  if (has('asymmetric')) result.push('asymmetric');
  if (has('reflexive')) result.push('reflexive');
  if (has('irreflexive')) result.push('irreflexive');
  return result;
};

interface OntologyAnnotationRow {
  propertyIri?: string;
  property?: string;
  value?: string;
  language?: string;
}

const DC = 'http://purl.org/dc/elements/1.1/';
const DCTERMS = 'http://purl.org/dc/terms/';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';

const cleanValue = (value: string) => value.trim().replace(/^<(.*)>$/, '$1');

const pickRow = (rows: OntologyAnnotationRow[], propertyIris: string[]): OntologyAnnotationRow | undefined => {
  for (const iri of propertyIris) {
    const matches = rows.filter(r => (r.propertyIri || r.property) === iri && r.value);
    const preferred = matches.find(r => !r.language || r.language.toLowerCase().startsWith('en')) || matches[0];
    if (preferred?.value) return preferred;
  }
  return undefined;
};

const pickOne = (rows: OntologyAnnotationRow[], propertyIris: string[]): string | undefined => {
  const row = pickRow(rows, propertyIris);
  return row?.value ? cleanValue(row.value) : undefined;
};

const pickAll = (rows: OntologyAnnotationRow[], propertyIris: string[]): string[] =>
  Array.from(new Set(rows
    .filter(r => propertyIris.includes(r.propertyIri || r.property || '') && r.value)
    .map(r => cleanValue(r.value as string))));

const propertyOf = (row: OntologyAnnotationRow) => row.propertyIri || row.property || '';

const pickByLanguage = (rows: OntologyAnnotationRow[], propertyIri: string): Label | undefined => {
  const result: Label = {};
  for (const row of rows) {
    if (propertyOf(row) !== propertyIri || !row.value) continue;
    const language = row.language || LANG;
    if (!result[language]) result[language] = cleanValue(row.value);
  }
  return Object.keys(result).length ? result : undefined;
};

const HEADER_PROPERTIES = new Set([
  `${DC}description`, `${DCTERMS}description`,
  `${RDFS}label`, `${RDFS}comment`
]);

const pickOther = (rows: OntologyAnnotationRow[]): Record<string, WebVowlOtherAnnotation[]> | undefined => {
  const result: Record<string, WebVowlOtherAnnotation[]> = {};
  for (const row of rows) {
    const property = propertyOf(row);
    if (!property || !row.value || HEADER_PROPERTIES.has(property)) continue;
    const raw = row.value.trim();
    const value = cleanValue(raw);
    const identifier = localName(property);
    const list = result[identifier] || [];
    if (list.some(item => item.value === value && item.language === (row.language || LANG))) continue;
    list.push({
      identifier,
      language: row.language || LANG,
      value,
      type: /^<.*>$/.test(raw) || /^(https?|urn|mailto):/i.test(value) ? 'iri' : 'label'
    });
    result[identifier] = list;
  }
  return Object.keys(result).length ? result : undefined;
};

async function getData<T>(url: string, token: string | null): Promise<T | undefined> {
  try {
    const response = await fetch(url, { headers: authHeaders(token) });
    if (!response.ok) return undefined;
    const body = await response.json();
    return body?.success ? body.data as T : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchWebVowlHeader(
  apiBaseUrl: string,
  projectId: string,
  authToken: string | null,
  draftMode: boolean
): Promise<WebVowlHeader> {
  const base = `${apiBaseUrl}/api/ontology/metadata/${encodeURIComponent(projectId)}`;
  const scope = draftMode ? '?draft=true' : '';
  const [metadata, annotations, prefixRows] = await Promise.all([
    getData<{ ontologyIRI?: string; versionIRI?: string }>(`${base}${scope}`, authToken),
    getData<OntologyAnnotationRow[]>(`${base}/annotations${scope}`, authToken),
    getData<Array<{ prefix?: string; namespace?: string }>>(`${base}/prefixes${scope}`, authToken)
  ]);
  const prefixes: Record<string, string> = {};
  for (const row of Array.isArray(prefixRows) ? prefixRows : []) {
    if (typeof row?.prefix === 'string' && row.namespace) prefixes[row.prefix] = row.namespace;
  }
  const rows = Array.isArray(annotations) ? annotations : [];
  const authors = pickAll(rows, [`${DC}creator`, `${DCTERMS}creator`]);
  const titleRow = pickRow(rows, [`${DC}title`, `${DCTERMS}title`]);
  const descriptionRow = pickRow(rows, [`${DC}description`, `${DCTERMS}description`]);
  const labels = pickByLanguage(rows, `${RDFS}label`);
  const comments = pickByLanguage(rows, `${RDFS}comment`);
  const other = pickOther(rows);
  const annotationRows: WebVowlAnnotationRow[] = rows
    .filter(row => propertyOf(row) && row.value)
    .map(row => {
      const raw = (row.value as string).trim();
      const value = cleanValue(raw);
      return {
        property: propertyOf(row),
        value,
        ...(row.language ? { language: row.language } : {}),
        iri: /^<.*>$/.test(raw) || /^(https?|urn|mailto):/i.test(value)
      };
    });
  return {
    iri: metadata?.ontologyIRI || undefined,
    title: titleRow?.value ? cleanValue(titleRow.value) : undefined,
    titleLanguage: titleRow?.language || undefined,
    version: pickOne(rows, [`${OWL}versionInfo`]) || metadata?.versionIRI || undefined,
    authors: authors.length ? authors : undefined,
    description: descriptionRow?.value ? cleanValue(descriptionRow.value) : undefined,
    descriptionLanguage: descriptionRow?.language || undefined,
    labels,
    comments,
    other,
    prefixes: Object.keys(prefixes).length ? prefixes : undefined,
    annotationRows: annotationRows.length ? annotationRows : undefined
  };
}

export function buildWebVowlJson(
  nodes: OntologyNode[],
  edges: OntologyEdge[],
  header: WebVowlHeader = {}
): WebVowlDocument {
  const doc: WebVowlDocument = {
    _comment: 'Created by OntoCode Studio graph export',
    header: {
      languages: Array.from(new Set([
        'IRI-based',
        header.titleLanguage,
        header.descriptionLanguage,
        ...Object.keys(header.labels || {}),
        ...Object.keys(header.comments || {}),
        LANG
      ].filter((l): l is string => !!l))),
      iri: header.iri || '',
      ...(header.title ? { title: { [header.titleLanguage || LANG]: header.title } } : {}),
      ...(header.version ? { version: header.version } : {}),
      ...(header.authors?.length ? { author: header.authors } : {}),
      ...(header.description ? { description: { [header.descriptionLanguage || LANG]: header.description } } : {}),
      ...(header.labels ? { labels: header.labels } : {}),
      ...(header.comments ? { comments: header.comments } : {}),
      ...(header.other ? { other: header.other } : {}),
      ...(header.prefixes ? { prefixList: header.prefixes } : {})
    },
    namespace: [],
    class: [],
    classAttribute: [],
    datatype: [],
    datatypeAttribute: [],
    property: [],
    propertyAttribute: []
  };

  const ontologyBase = (header.iri || '').replace(/[#/]+$/, '');
  const isExternal = (iri: string) => !!ontologyBase && !iri.startsWith(ontologyBase);

  let nextClass = 0;
  let nextDatatype = 0;
  let nextProperty = 0;
  const classAttrById = new Map<string, ClassAttribute>();
  const classIdByIri = new Map<string, string>();
  const nodeById = new Map(nodes.map(n => [n.id, n]));

  const addClass = (type: string, attr: Omit<ClassAttribute, 'id'>): string => {
    const id = `class${nextClass++}`;
    doc.class.push({ id, type });
    const full: ClassAttribute = { id, ...attr, ...(attr.iri ? { baseIri: baseIriOf(attr.iri) } : {}) };
    doc.classAttribute.push(full);
    classAttrById.set(id, full);
    return id;
  };

  const addDatatype = (iri: string): string => {
    const id = `datatype${nextDatatype++}`;
    const literal = isLiteral(iri);
    doc.datatype.push({ id, type: literal ? 'rdfs:Literal' : 'rdfs:Datatype' });
    doc.datatypeAttribute.push({ id, iri: literal ? RDFS_LITERAL : iri, label: { 'IRI-based': literal ? 'Literal' : localName(iri) } });
    return id;
  };

  const addProperty = (type: string, attr: Omit<PropertyAttribute, 'id'>): string => {
    const id = `property${nextProperty++}`;
    doc.property.push({ id, type });
    doc.propertyAttribute.push({ id, ...attr, ...(attr.iri ? { baseIri: baseIriOf(attr.iri) } : {}) });
    return id;
  };

  const addThing = () => addClass('owl:Thing', { iri: OWL_THING, label: { 'IRI-based': 'Thing' } });

  const operandsByGroup = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.type !== 'operand') continue;
    const list = operandsByGroup.get(edge.from) || [];
    list.push(edge.to);
    operandsByGroup.set(edge.from, list);
  }

  const classNodeIds = new Set(nodes.filter(n => n.type === 'class' && !isThing(n.id)).map(n => n.id));
  const groupsByOwner = new Map<string, OntologyNode[]>();
  const mergedGroupIds = new Set<string>();
  for (const node of nodes) {
    if (node.type !== 'setOperator') continue;
    const owner = node.metadata?.ownerClass;
    if (!owner || !classNodeIds.has(owner)) continue;
    groupsByOwner.set(owner, [...(groupsByOwner.get(owner) || []), node]);
    mergedGroupIds.add(node.id);
  }
  const classMembersOf = (group: OntologyNode) => (operandsByGroup.get(group.id) || []).filter(m => classNodeIds.has(m));
  const isOneOf = (group: OntologyNode) => String(group.metadata?.setOperator || '').toLowerCase() === 'oneof';
  const isEquivalentGroup = (group: OntologyNode) => group.metadata?.axiomType === 'equivalentClass' && !isOneOf(group);
  const mergedTypeOf = (groups: OntologyNode[]): string | undefined => {
    for (const kind of ['owl:intersectionOf', 'owl:unionOf', 'owl:complementOf']) {
      if (groups.some(g => !isOneOf(g) && groupTypeOf(g) === kind && classMembersOf(g).length > 0)) return kind;
    }
    return groups.some(isEquivalentGroup) ? 'owl:equivalentClass' : undefined;
  };
  const mergedAttributeOf: Record<string, string> = {
    'owl:intersectionOf': 'intersection',
    'owl:unionOf': 'union',
    'owl:complementOf': 'complement',
    'owl:equivalentClass': 'equivalent'
  };

  for (const node of nodes) {
    if (node.type !== 'class' || isThing(node.id)) continue;
    const external = isExternal(node.id);
    const groups = groupsByOwner.get(node.id) || [];
    const mergedType = mergedTypeOf(groups);
    const attr: Omit<ClassAttribute, 'id'> = { iri: node.id, label: labelOf(node.id, node.label) };
    if (node.description) attr.comment = { [LANG]: node.description };
    const attributes = [...(external ? ['external'] : []), ...(mergedType ? [mergedAttributeOf[mergedType]] : [])];
    if (attributes.length) attr.attributes = attributes;
    const type = mergedType || (external ? 'externalclass' : 'owl:Class');
    classIdByIri.set(node.id, addClass(type, attr));
  }

  const groupIdByKey = new Map<string, string>();
  const groupKey = (type: string, memberIris: string[]) => `${type}|${Array.from(new Set(memberIris)).sort().join('|')}`;
  const setMembers = (attr: ClassAttribute, type: string, memberIds: string[]) => {
    if (type === 'owl:intersectionOf') attr.intersection = memberIds;
    else if (type === 'owl:complementOf') attr.complement = memberIds;
    else attr.union = memberIds;
  };

  for (const node of nodes) {
    if (node.type !== 'setOperator') continue;
    if (mergedGroupIds.has(node.id)) {
      classIdByIri.set(node.id, classIdByIri.get(node.metadata?.ownerClass) as string);
      continue;
    }
    const type = groupTypeOf(node);
    const key = groupKey(type, operandsByGroup.get(node.id) || []);
    const existing = groupIdByKey.get(key);
    if (existing) {
      classIdByIri.set(node.id, existing);
      continue;
    }
    const id = addClass(type, { label: { 'IRI-based': 'anonymous' }, instances: 0 });
    groupIdByKey.set(key, id);
    classIdByIri.set(node.id, id);
  }

  const filledGroups = new Set<string>();
  for (const [groupNodeId, members] of operandsByGroup) {
    const groupId = classIdByIri.get(groupNodeId);
    const attr = groupId ? classAttrById.get(groupId) : undefined;
    const group = nodeById.get(groupNodeId);
    if (!groupId || !attr || !group) continue;
    const memberIds = members.map(m => classIdByIri.get(m)).filter((id): id is string => !!id && id !== groupId);
    const type = groupTypeOf(group);
    if (mergedGroupIds.has(groupNodeId)) {
      if (memberIds.length === 0) continue;
      const key = type === 'owl:intersectionOf' ? 'intersection' : type === 'owl:complementOf' ? 'complement' : 'union';
      attr[key] = Array.from(new Set([...(attr[key] || []), ...memberIds]));
      continue;
    }
    if (filledGroups.has(groupId)) continue;
    filledGroups.add(groupId);
    setMembers(attr, type, Array.from(new Set(memberIds)));
  }

  const classEnd = (iris: string[]): string | null => {
    const unique = Array.from(new Set(iris));
    if (unique.length === 0 || unique.some(isThing)) return addThing();
    const ids = unique.map(iri => classIdByIri.get(iri));
    if (ids.some(id => !id)) return null;
    if (ids.length === 1) return ids[0]!;
    const key = groupKey('owl:unionOf', unique);
    const existing = groupIdByKey.get(key);
    if (existing) return existing;
    const id = addClass('owl:unionOf', { label: { 'IRI-based': 'anonymous' }, instances: 0, union: ids as string[] });
    groupIdByKey.set(key, id);
    return id;
  };

  const usedGroups = new Set<string>();
  const perUse = (id: string): string => {
    const attr = classAttrById.get(id);
    const type = doc.class.find(c => c.id === id)?.type;
    if (!attr || attr.iri || !type || !['owl:unionOf', 'owl:intersectionOf', 'owl:complementOf'].includes(type)) return id;
    if (!usedGroups.has(id)) {
      usedGroups.add(id);
      return id;
    }
    return addClass(type, {
      label: attr.label,
      instances: 0,
      ...(attr.union ? { union: [...attr.union] } : {}),
      ...(attr.intersection ? { intersection: [...attr.intersection] } : {}),
      ...(attr.complement ? { complement: [...attr.complement] } : {})
    });
  };

  const dataEnd = (iris: string[]): string => {
    const unique = Array.from(new Set(iris));
    if (unique.length <= 1) return addDatatype(unique[0] || RDFS_LITERAL);
    const id = addClass('owl:Class', { attributes: ['union', 'anonymous'] });
    for (const iri of unique) addProperty('setOperatorProperty', { domain: id, range: addDatatype(iri) });
    return id;
  };

  const relationsByProperty = new Map<string, OntologyEdge[]>();
  const restrictionEdges: OntologyEdge[] = [];
  const seenDisjoint = new Set<string>();
  const propertyIdByIri = new Map<string, string>();

  for (const edge of edges) {
    switch (edge.type) {
      case 'subClassOf': {
        const sub = classIdByIri.get(edge.from);
        const sup = isThing(edge.to) ? undefined : classIdByIri.get(edge.to);
        if (sub && sup && sub !== sup) {
          addProperty('rdfs:SubClassOf', { label: { 'IRI-based': 'Subclass Of' }, domain: sub, range: sup });
        }
        break;
      }
      case 'custom': {
        const sub = classIdByIri.get(edge.from);
        const sup = classIdByIri.get(edge.to);
        if (sub && sup && sub !== sup && nodeById.get(edge.to)?.type === 'setOperator') {
          addProperty('rdfs:SubClassOf', { label: { 'IRI-based': 'Subclass Of' }, domain: sub, range: sup });
        }
        break;
      }
      case 'disjointWith': {
        const a = classIdByIri.get(edge.from);
        const b = classIdByIri.get(edge.to);
        const key = [edge.from, edge.to].sort().join('|');
        if (a && b && !seenDisjoint.has(key)) {
          seenDisjoint.add(key);
          addProperty('owl:disjointWith', { label: { 'IRI-based': 'Disjoint With' }, domain: a, range: b });
        }
        break;
      }
      case 'equivalentClass': {
        const a = classIdByIri.get(edge.from);
        const b = classIdByIri.get(edge.to);
        const attr = a ? classAttrById.get(a) : undefined;
        if (attr && b && a !== b && !attr.equivalent?.includes(b)) attr.equivalent = [...(attr.equivalent || []), b];
        break;
      }
      case 'instanceOf': {
        const classId = classIdByIri.get(edge.to);
        const attr = classId ? classAttrById.get(classId) : undefined;
        if (!attr) break;
        const individuals = attr.individuals || [];
        individuals.push({ iri: edge.from, labels: labelOf(edge.from, nodeById.get(edge.from)?.label) });
        attr.individuals = individuals;
        attr.instances = individuals.length;
        break;
      }
      case 'propertyRelation': {
        const iri = edge.metadata?.propertyIri;
        if (!iri) break;
        const list = relationsByProperty.get(iri) || [];
        list.push(edge);
        relationsByProperty.set(iri, list);
        break;
      }
      case 'restriction': {
        if (edge.metadata?.propertyIri) restrictionEdges.push(edge);
        break;
      }
      default:
        break;
    }
  }

  for (const [owner, groups] of groupsByOwner) {
    const attr = classAttrById.get(classIdByIri.get(owner) || '');
    if (!attr) continue;
    for (const group of groups) {
      if (!isOneOf(group)) continue;
      for (const member of operandsByGroup.get(group.id) || []) {
        const individuals = attr.individuals || [];
        if (individuals.some(i => i.iri === member)) continue;
        individuals.push({ iri: member, labels: labelOf(member, nodeById.get(member)?.label) });
        attr.individuals = individuals;
        attr.instances = individuals.length;
      }
    }
  }

  const inverseOf = new Map<string, string>();
  for (const edge of edges) {
    if (edge.type !== 'inverseOf') continue;
    if (!inverseOf.has(edge.from)) inverseOf.set(edge.from, edge.to);
    if (!inverseOf.has(edge.to)) inverseOf.set(edge.to, edge.from);
  }
  const endsByProperty = new Map<string, { domain: string; range: string }>();
  const realEnds = (relations: OntologyEdge[] | undefined, side: 'from' | 'to') =>
    (relations || []).map(r => r[side]).filter(x => !isThing(x));

  for (const [iri, relations] of relationsByProperty) {
    const first = relations[0];
    const isData = first.metadata?.propertyType === 'dataProperty';
    let domainIris = realEnds(relations, 'from');
    let rangeIris = isData ? relations.map(r => r.to) : realEnds(relations, 'to');
    let borrowedDomain = false;
    let borrowedRange = false;
    if (!isData) {
      const partner = inverseOf.get(iri);
      const partnerRelations = partner ? relationsByProperty.get(partner) : undefined;
      if (domainIris.length === 0) {
        domainIris = realEnds(partnerRelations, 'to');
        borrowedDomain = domainIris.length > 0;
      }
      if (rangeIris.length === 0) {
        rangeIris = realEnds(partnerRelations, 'from');
        borrowedRange = rangeIris.length > 0;
      }
    }
    let domain: string | null;
    let range: string | null;
    const partnerEnds = endsByProperty.get(inverseOf.get(iri) || '');
    if (!isData && domainIris.length === 0 && rangeIris.length === 0) {
      domain = partnerEnds ? partnerEnds.range : addThing();
      range = partnerEnds ? partnerEnds.domain : domain;
      borrowedDomain = borrowedRange = !!partnerEnds;
    } else {
      domain = classEnd(domainIris);
      range = isData ? dataEnd(rangeIris) : classEnd(rangeIris);
    }
    if (!domain || !range) continue;
    if (borrowedDomain && partnerEnds) domain = partnerEnds.range;
    else if (!borrowedDomain) domain = perUse(domain);
    if (borrowedRange && partnerEnds) range = partnerEnds.domain;
    else if (!borrowedRange && !isData) range = perUse(range);
    endsByProperty.set(iri, { domain, range });
    const propertyNode = nodeById.get(iri);
    const attributes = characteristicsOf(first);
    if (isExternal(iri)) attributes.push('external');
    const attr: Omit<PropertyAttribute, 'id'> = { iri, label: labelOf(iri, first.label || propertyNode?.label), domain, range };
    if (propertyNode?.description) attr.comment = { [LANG]: propertyNode.description };
    if (attributes.length) attr.attributes = attributes;
    propertyIdByIri.set(iri, addProperty(isData ? 'owl:datatypeProperty' : 'owl:objectProperty', attr));
  }

  const cardinalityKeys: Record<string, 'cardinality' | 'minCardinality' | 'maxCardinality'> = {
    exactly: 'cardinality',
    min: 'minCardinality',
    max: 'maxCardinality'
  };
  const seenRestrictions = new Set<string>();
  for (const edge of restrictionEdges) {
    const iri = edge.metadata?.propertyIri as string;
    const kind = String(edge.metadata?.restrictionType || 'some').toLowerCase();
    const cardinalityKey = cardinalityKeys[kind];
    if (cardinalityKey) {
      const count = edge.metadata?.cardinality;
      const isDataProperty = relationsByProperty.get(iri)?.[0]?.metadata?.propertyType === 'dataProperty';
      const propertyId = isDataProperty ? propertyIdByIri.get(iri) : undefined;
      const attr = propertyId ? doc.propertyAttribute.find(p => p.id === propertyId) : undefined;
      if (attr && count !== undefined && count !== null && !attr[cardinalityKey]) attr[cardinalityKey] = String(count);
      continue;
    }
    if (kind !== 'some' && kind !== 'only') continue;
    const restrictionDomain = classIdByIri.get(edge.from);
    if (!restrictionDomain || isThing(edge.to)) continue;
    const key = `${kind}|${iri}|${edge.from}|${edge.to}`;
    if (seenRestrictions.has(key)) continue;
    const relations = relationsByProperty.get(iri);
    const targetIsClass = classNodeIds.has(edge.to);
    const isData = !targetIsClass && (nodeById.get(edge.to)?.type === 'datatype' || relations?.[0]?.metadata?.propertyType === 'dataProperty' || edge.to.includes('XMLSchema#') || isLiteral(edge.to));
    if (!targetIsClass && !isData) continue;
    seenRestrictions.add(key);
    const domain = perUse(restrictionDomain);
    const range = isData ? addDatatype(edge.to) : perUse(classIdByIri.get(edge.to) as string);
    const attributes = [
      ...(isExternal(iri) ? ['external'] : []),
      ...(relations?.[0] ? characteristicsOf(relations[0]).filter(c => c === 'functional') : []),
      kind === 'some' ? 'someValues' : 'allValues',
      isData ? 'datatype' : 'object'
    ];
    const propertyNode = nodeById.get(iri);
    const attr: Omit<PropertyAttribute, 'id'> = {
      iri,
      label: labelOf(iri, (edge.metadata?.propertyLabel as string) || propertyNode?.label),
      domain,
      range,
      attributes
    };
    const partner = inverseOf.get(iri);
    const partnerId = partner ? propertyIdByIri.get(partner) : undefined;
    if (partnerId) attr.inverse = partnerId;
    addProperty(kind === 'some' ? 'owl:someValuesFrom' : 'owl:allValuesFrom', attr);
  }

  for (const edge of edges) {
    if (edge.type !== 'inverseOf') continue;
    const a = propertyIdByIri.get(edge.from);
    const b = propertyIdByIri.get(edge.to);
    if (!a || !b) continue;
    const attrA = doc.propertyAttribute.find(p => p.id === a);
    const attrB = doc.propertyAttribute.find(p => p.id === b);
    if (attrA && !attrA.inverse) attrA.inverse = b;
    if (attrB && !attrB.inverse) attrB.inverse = a;
  }

  const propertyAttrById = new Map(doc.propertyAttribute.map(p => [p.id, p]));
  for (const edge of edges) {
    if (edge.type !== 'subPropertyOf') continue;
    const child = propertyIdByIri.get(edge.from);
    const parent = propertyIdByIri.get(edge.to);
    if (!child || !parent || child === parent) continue;
    const parentAttr = propertyAttrById.get(parent);
    for (const childAttr of doc.propertyAttribute) {
      if (childAttr.iri !== edge.from || childAttr.superproperty?.includes(parent)) continue;
      childAttr.superproperty = [...(childAttr.superproperty || []), parent];
    }
    if (parentAttr && !parentAttr.subproperty?.includes(child)) parentAttr.subproperty = [...(parentAttr.subproperty || []), child];
  }

  for (const attr of [...doc.classAttribute]) {
    for (const kind of ['union', 'intersection', 'complement'] as const) {
      const members = attr[kind];
      if (!members) continue;
      delete attr[kind];
      for (const member of members) addProperty('setOperatorProperty', { domain: attr.id, range: member });
      if (!attr.iri) {
        attr.attributes = Array.from(new Set([...(attr.attributes || []), kind, 'anonymous']));
      }
    }
  }

  const baseIris = new Set<string>();
  for (const attr of [...doc.classAttribute, ...doc.propertyAttribute]) {
    if (attr.baseIri) baseIris.add(attr.baseIri);
  }
  for (const attr of doc.datatypeAttribute) baseIris.add(baseIriOf(attr.iri));
  if (baseIris.size) doc.header.baseIris = Array.from(baseIris);

  return doc;
}
