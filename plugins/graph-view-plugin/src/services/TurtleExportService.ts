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

  const prefixes: Record<string, string> = { owl: OWL, rdf: RDF, rdfs: RDFS, xsd: XSD, dcterms: DCTERMS };
  if (header.iri) prefixes[''] = /[#/]$/.test(header.iri) ? header.iri : `${header.iri}#`;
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
    if (header.title) add(ontology, namedNode(DCTERMS + 'title'), literal(header.title, header.titleLanguage || undefined));
    if (header.version) add(ontology, owl('versionInfo'), literal(header.version));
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

  const writeRelation = (edge: OntologyEdge) => {
    const iri = edge.metadata?.propertyIri as string | undefined;
    if (!iri) {
      const property = String(edge.label || '');
      if (shownIndividuals.has(edge.from) && isIri(property) && (shownIndividuals.has(edge.to) || shownClasses.has(edge.to))) {
        add(namedNode(edge.from), namedNode(property), namedNode(edge.to));
      }
      return;
    }
    if (edge.metadata?.vowlOnly) {
      useProperty(iri, propertyKindOf(iri, 'object'));
      return;
    }
    const isData = edge.metadata?.propertyType === 'dataProperty' || isDataRange(edge.to);
    useProperty(iri, isData ? 'data' : 'object');
    if (shownClasses.has(edge.from)) addEnd(domainsOf, iri, edge.from);
    if (isData ? isDataRange(edge.to) : shownClasses.has(edge.to)) {
      addEnd(rangesOf, iri, edge.to);
      if (isData) useDataRange(edge.to);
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
    for (const range of rangesOf.get(iri) || []) add(subject, rdfs('range'), namedNode(range));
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
