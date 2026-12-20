import { DataFactory, Writer } from 'n3';
import type { BlankNode, Literal, NamedNode } from 'n3';
import { OntologyEdge, OntologyNode } from '../types';
import { WebVowlHeader } from './WebVowlExportService';

const { namedNode, literal } = DataFactory;

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const DCTERMS = 'http://purl.org/dc/terms/';

const rdf = (name: string) => namedNode(RDF + name);
const rdfs = (name: string) => namedNode(RDFS + name);
const owl = (name: string) => namedNode(OWL + name);

export interface TurtleExportInput {
  shownNodes: OntologyNode[];
  shownEdges: OntologyEdge[];
  allNodes: OntologyNode[];
  allEdges: OntologyEdge[];
  header?: WebVowlHeader;
}

type Term = NamedNode | BlankNode | Literal;

const isThing = (iri: string) => iri === OWL + 'Thing' || iri === 'owl:Thing' || iri.endsWith('owl#Thing');
const isBlank = (id: string) => id.startsWith('_:');
const isIri = (value: string) => /^[a-z][a-z0-9+.-]*:[^\s]+$/i.test(value) && !isBlank(value);
const isDatatypeIri = (iri: string) => iri.startsWith(XSD) || iri === RDFS + 'Literal' || iri.startsWith(RDF);
const localName = (iri: string) => iri.split(/[#/]/).filter(Boolean).pop() || iri;

const CHARACTERISTICS: Array<[string, string, boolean]> = [
  ['functional', 'FunctionalProperty', true],
  ['inverseFunctional', 'InverseFunctionalProperty', false],
  ['transitive', 'TransitiveProperty', false],
  ['symmetric', 'SymmetricProperty', false],
  ['asymmetric', 'AsymmetricProperty', false],
  ['reflexive', 'ReflexiveProperty', false],
  ['irreflexive', 'IrreflexiveProperty', false]
];

const CARDINALITY: Record<string, string> = {
  min: 'minQualifiedCardinality',
  max: 'maxQualifiedCardinality',
  exactly: 'qualifiedCardinality'
};

export function buildTurtle(input: TurtleExportInput): Promise<string> {
  const { shownNodes, shownEdges, allNodes, allEdges, header = {} } = input;
  const nodeById = new Map(allNodes.map(n => [n.id, n]));
  for (const node of shownNodes) if (!nodeById.has(node.id)) nodeById.set(node.id, node);

  const isDataRange = (iri: string) => isDatatypeIri(iri) || nodeById.get(iri)?.type === 'datatype';
  const customDatatypes = new Set<string>();
  const useDataRange = (iri: string) => {
    if (!isDatatypeIri(iri) && isIri(iri)) customDatatypes.add(iri);
  };

  const shownClasses = new Set(shownNodes.filter(n => n.type === 'class' && isIri(n.id) && !isThing(n.id)).map(n => n.id));
  const shownIndividuals = new Set(shownNodes.filter(n => n.type === 'individual' && isIri(n.id)).map(n => n.id));

  const prefixes: Record<string, string> = {};
  for (const [prefix, namespace] of Object.entries(header.prefixes || {})) {
    if (/^[A-Za-z_][\w.-]*$|^$/.test(prefix) && isIri(namespace)) prefixes[prefix] = namespace;
  }
  Object.assign(prefixes, { owl: OWL, rdf: RDF, rdfs: RDFS, xsd: XSD });
  if (!prefixes.dcterms) prefixes.dcterms = DCTERMS;
  if (header.iri && prefixes[''] === undefined) prefixes[''] = /[#/]$/.test(header.iri) ? header.iri : `${header.iri}#`;
  const writer = new Writer({ prefixes });

  const seen = new Set<string>();
  const add = (subject: NamedNode | BlankNode, predicate: NamedNode, object: Term) => {
    if (subject.termType === 'NamedNode' && object.termType !== 'BlankNode') {
      const key = `${subject.value}|${predicate.value}|${object.termType}|${object.value}|${object.termType === 'Literal' ? object.language : ''}`;
      if (seen.has(key)) return;
      seen.add(key);
    }
    writer.addQuad(subject, predicate, object);
  };

  const describe = (node: OntologyNode) => {
    const subject = namedNode(node.id);
    if (node.label && node.label !== localName(node.id)) add(subject, rdfs('label'), literal(node.label));
    if (node.description) add(subject, rdfs('comment'), literal(node.description));
  };

  if (header.iri) {
    const ontology = namedNode(header.iri);
    add(ontology, rdf('type'), owl('Ontology'));
    const rows = (header.annotationRows || []).filter(row => isIri(row.property));
    for (const row of rows) {
      const language = row.language && row.language !== 'undefined' ? row.language : undefined;
      add(ontology, namedNode(row.property), row.iri && isIri(row.value) ? namedNode(row.value) : literal(row.value, language));
    }
    if (rows.length === 0) {
      if (header.title) add(ontology, namedNode(DCTERMS + 'title'), literal(header.title, header.titleLanguage || undefined));
      if (header.version) add(ontology, owl('versionInfo'), literal(header.version));
    }
  }

  for (const id of shownClasses) {
    add(namedNode(id), rdf('type'), owl('Class'));
    describe(nodeById.get(id) as OntologyNode);
  }
  for (const id of shownIndividuals) {
    add(namedNode(id), rdf('type'), owl('NamedIndividual'));
    describe(nodeById.get(id) as OntologyNode);
  }

  const usedProperties = new Map<string, 'object' | 'data'>();
  const useProperty = (iri: string, kind: 'object' | 'data') => {
    if (!usedProperties.has(iri) || kind === 'data') usedProperties.set(iri, kind);
  };
  const domainsOf = new Map<string, Set<string>>();
  const rangesOf = new Map<string, Set<string>>();
  const addEnd = (map: Map<string, Set<string>>, iri: string, end: string) => {
    const set = map.get(iri) || new Set<string>();
    set.add(end);
    map.set(iri, set);
  };

  const propertyKindOf = (iri: string, fallback: 'object' | 'data'): 'object' | 'data' => {
    const node = nodeById.get(iri);
    if (node?.type === 'dataProperty' || node?.metadata?.propertyType === 'dataProperty') return 'data';
    if (node?.type === 'objectProperty' || node?.metadata?.propertyType === 'objectProperty') return 'object';
    return fallback;
  };

  const unionMembersOf = new Map<string, string[]>();
  for (const edge of allEdges) {
    if (edge.type !== 'operand') continue;
    const group = nodeById.get(edge.from);
    if (group?.type !== 'setOperator' || !String(group.metadata?.setOperator || '').toLowerCase().includes('union')) continue;
    unionMembersOf.set(edge.from, [...(unionMembersOf.get(edge.from) || []), edge.to]);
  }
  const groupDomainsOf = new Map<string, Map<string, string[]>>();
  const groupRangesOf = new Map<string, Map<string, string[]>>();
  const addClassEnd = (named: Map<string, Set<string>>, groups: Map<string, Map<string, string[]>>, iri: string, id: string) => {
    if (shownClasses.has(id)) {
      addEnd(named, iri, id);
      return;
    }
    const members = (unionMembersOf.get(id) || []).filter(member => shownClasses.has(member));
    if (members.length === 0) return;
    const byGroup = groups.get(iri) || new Map<string, string[]>();
    byGroup.set(id, members);
    groups.set(iri, byGroup);
  };

  const unionTerm = (members: string[]): Term => {
    const list = Array.from(new Set(members));
    if (list.length === 1) return namedNode(list[0]);
    return writer.blank([
      { predicate: rdf('type'), object: owl('Class') },
      { predicate: owl('unionOf'), object: writer.list(list.map(iri => namedNode(iri))) }
    ]);
  };

  const writeRelation = (edge: OntologyEdge) => {
    const iri = edge.metadata?.propertyIri as string | undefined;
    if (!iri) {
      const property = String(edge.label || '');
      if (shownIndividuals.has(edge.from) && isIri(property) && (shownIndividuals.has(edge.to) || shownClasses.has(edge.to))) {
        add(namedNode(edge.from), namedNode(property), namedNode(edge.to));
      }
      return;
    }
    const fallback = !!edge.metadata?.vowlOnly;
    const isData = fallback
      ? propertyKindOf(iri, edge.metadata?.propertyType === 'dataProperty' ? 'data' : 'object') === 'data'
      : edge.metadata?.propertyType === 'dataProperty' || isDataRange(edge.to);
    useProperty(iri, isData ? 'data' : 'object');
    if (!(fallback && isThing(edge.from))) addClassEnd(domainsOf, groupDomainsOf, iri, edge.from);
    if (isData) {
      if (isDataRange(edge.to) && !(fallback && edge.to === RDFS + 'Literal')) {
        addEnd(rangesOf, iri, edge.to);
        useDataRange(edge.to);
      }
    } else if (!(fallback && isThing(edge.to))) {
      addClassEnd(rangesOf, groupRangesOf, iri, edge.to);
    }
  };

  const seenDisjoint = new Set<string>();
  const writeDisjoint = (edge: OntologyEdge) => {
    if (!shownClasses.has(edge.from) || !shownClasses.has(edge.to) || edge.from === edge.to) return;
    const key = [edge.from, edge.to].sort().join('|');
    if (seenDisjoint.has(key)) return;
    seenDisjoint.add(key);
    add(namedNode(edge.from), owl('disjointWith'), namedNode(edge.to));
  };

  const seenRestrictions = new Set<string>();
  const writeRestriction = (edge: OntologyEdge) => {
    const iri = edge.metadata?.propertyIri as string | undefined;
    if (!iri || !shownClasses.has(edge.from) || isThing(edge.to)) return;
    const kind = String(edge.metadata?.restrictionType || 'some').toLowerCase();
    const fillerIsData = isDataRange(edge.to);
    const fillerOk = fillerIsData || shownClasses.has(edge.to) || (kind === 'value' && shownIndividuals.has(edge.to));
    if (!fillerOk || !isIri(edge.to)) return;
    const key = `${edge.from}|${iri}|${kind}|${edge.to}|${edge.metadata?.cardinality ?? ''}`;
    if (seenRestrictions.has(key)) return;
    const parts: Array<{ predicate: NamedNode; object: Term }> = [
      { predicate: rdf('type'), object: owl('Restriction') },
      { predicate: owl('onProperty'), object: namedNode(iri) }
    ];
    if (kind === 'some') parts.push({ predicate: owl('someValuesFrom'), object: namedNode(edge.to) });
    else if (kind === 'only') parts.push({ predicate: owl('allValuesFrom'), object: namedNode(edge.to) });
    else if (kind === 'value') parts.push({ predicate: owl('hasValue'), object: namedNode(edge.to) });
    else if (CARDINALITY[kind] && edge.metadata?.cardinality !== undefined && edge.metadata?.cardinality !== null) {
      parts.push({ predicate: owl(CARDINALITY[kind]), object: literal(String(edge.metadata.cardinality), namedNode(XSD + 'nonNegativeInteger')) });
      parts.push({ predicate: owl(fillerIsData ? 'onDataRange' : 'onClass'), object: namedNode(edge.to) });
    } else return;
    seenRestrictions.add(key);
    if (fillerIsData) useDataRange(edge.to);
    useProperty(iri, fillerIsData ? 'data' : propertyKindOf(iri, 'object'));
    add(namedNode(edge.from), rdfs('subClassOf'), writer.blank(parts));
  };

  const operandsOf = new Map<string, string[]>();
  for (const edge of allEdges) {
    if (edge.type !== 'operand') continue;
    operandsOf.set(edge.from, [...(operandsOf.get(edge.from) || []), edge.to]);
  }

  const writeGroup = (group: OntologyNode) => {
    const owner = group.metadata?.ownerClass as string | undefined;
    if (!owner || !shownClasses.has(owner)) return;
    const kind = String(group.metadata?.setOperator || '').toLowerCase();
    const equivalent = group.metadata?.axiomType === 'equivalentClass';
    const members = operandsOf.get(group.id) || [];
    const subject = namedNode(owner);
    if (kind === 'oneof') {
      const individuals = members.filter(isIri);
      if (individuals.length === 0) return;
      for (const individual of individuals) add(namedNode(individual), rdf('type'), owl('NamedIndividual'));
      const enumeration = writer.blank([
        { predicate: rdf('type'), object: owl('Class') },
        { predicate: owl('oneOf'), object: writer.list(individuals.map(i => namedNode(i))) }
      ]);
      add(subject, equivalent ? owl('equivalentClass') : rdfs('subClassOf'), enumeration);
      return;
    }
    const classMembers = members.filter(m => shownClasses.has(m) && m !== owner);
    if (kind.includes('intersection')) {
      for (const member of classMembers) add(subject, rdfs('subClassOf'), namedNode(member));
    } else if (kind.includes('union') && equivalent) {
      for (const member of classMembers) add(namedNode(member), rdfs('subClassOf'), subject);
    }
  };

  for (const edge of shownEdges) {
    switch (edge.type) {
      case 'subClassOf':
        if (shownClasses.has(edge.from) && shownClasses.has(edge.to) && edge.from !== edge.to) {
          add(namedNode(edge.from), rdfs('subClassOf'), namedNode(edge.to));
        }
        break;
      case 'equivalentClass':
        if (shownClasses.has(edge.from) && shownClasses.has(edge.to) && edge.from !== edge.to) {
          add(namedNode(edge.from), owl('equivalentClass'), namedNode(edge.to));
        }
        break;
      case 'disjointWith':
        writeDisjoint(edge);
        break;
      case 'instanceOf':
        if (shownIndividuals.has(edge.from) && shownClasses.has(edge.to)) add(namedNode(edge.from), rdf('type'), namedNode(edge.to));
        break;
      case 'propertyRelation':
        writeRelation(edge);
        break;
      case 'restriction':
        writeRestriction(edge);
        break;
      default:
        break;
    }
  }

  const shownIds = new Set(shownNodes.map(n => n.id));
  for (const node of allNodes) {
    if (node.type !== 'setOperator') continue;
    if (shownIds.has(node.id)) writeGroup(node);
  }

  for (const [iri, kind] of usedProperties) {
    if (!isIri(iri)) continue;
    const subject = namedNode(iri);
    add(subject, rdf('type'), owl(kind === 'data' ? 'DatatypeProperty' : 'ObjectProperty'));
    const node = nodeById.get(iri);
    if (node) describe(node);
    const meta = node?.metadata || {};
    for (const [flag, type, forData] of CHARACTERISTICS) {
      if (meta[flag] && (kind === 'object' || forData)) add(subject, rdf('type'), owl(type));
    }
    for (const domain of domainsOf.get(iri) || []) add(subject, rdfs('domain'), namedNode(domain));
    for (const members of (groupDomainsOf.get(iri) || new Map<string, string[]>()).values()) add(subject, rdfs('domain'), unionTerm(members));
    for (const range of rangesOf.get(iri) || []) add(subject, rdfs('range'), namedNode(range));
    for (const members of (groupRangesOf.get(iri) || new Map<string, string[]>()).values()) add(subject, rdfs('range'), unionTerm(members));
    const inverse = meta.inverseOf as string | undefined;
    if (kind === 'object' && inverse && usedProperties.has(inverse)) add(subject, owl('inverseOf'), namedNode(inverse));
    for (const parent of (meta.subPropertyOf as string[] | undefined) || []) {
      if (usedProperties.has(parent)) add(subject, rdfs('subPropertyOf'), namedNode(parent));
    }
  }

  for (const iri of customDatatypes) {
    add(namedNode(iri), rdf('type'), rdfs('Datatype'));
    const node = nodeById.get(iri);
    if (node) describe(node);
  }

  return new Promise((resolve, reject) => {
    writer.end((error, result) => (error ? reject(error) : resolve(result || '')));
  });
}
