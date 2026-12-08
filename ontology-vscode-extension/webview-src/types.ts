export interface TreeNode {
  id: string;
  label: string;
  parent?: string;
  children?: TreeNode[] | null;
  hasChildren?: boolean;
  directInstanceCount?: number;
  inferredInstanceCount?: number;
  totalInstanceCount?: number;
  annotations?: Record<string, string>;
  equivalentClassesAxioms?: Axiom[];
  equivalentClasses?: { iri: string; label: string }[];
  isUnsatisfiable?: boolean;
  subClassOfAxioms?: Axiom[];
  inferredSubClassOfAxioms?: Axiom[];
  inferredEquivalentClassesAxioms?: Axiom[];
  disjointClassesAxioms?: Axiom[];
  disjointUnionAxioms?: Axiom[];
  hasKeyAxioms?: Axiom[];
  usage?: ClassUsage;
  type?: 'Class' | 'ObjectProperty' | 'DatatypeProperty' | 'AnnotationProperty';
}

export interface Property {
  id: string;
  label: string;
  type: 'ObjectProperty' | 'DatatypeProperty' | 'AnnotationProperty';
  domains?: string[];
  ranges?: string[];
  superProperties?: string[];
  inverseProperties?: string[];
  disjointProperties?: string[];
  equivalentProperties?: string[] | { iri: string; label: string }[];
  propertyChains?: string[];
  characteristics?: string[];
  annotations?: Record<string, string>;
  usage?: PropertyUsage;
}

export interface FuzzyMembership {
  classIri: string;
  degree: number;
}

export interface Individual {
  id: string;
  iri?: string;
  label: string;
  types?: string[];
  annotations?: Record<string, string>;
  propertyAssertions?: PropertyAssertion[];
  sameIndividualAs?: string[];
  differentIndividualFrom?: string[];
  isInferred?: boolean;
  fuzzyMemberships?: FuzzyMembership[];
}

export type AnnotationProperty = {
  id: string;
  label: string;
  annotations?: Record<string, string>;
};

export type Datatype = {
  id: string;
  label: string;
  annotations?: Record<string, string>;
};

export interface PropertyAssertion {
  id: string;
  propertyIri: string;
  propertyLabel: string;
  targetIri?: string;
  targetLabel?: string;
  targetLiteral?: string;
  isObjectProperty: boolean;
  isNegative?: boolean;
  isInferred?: boolean;
  datatype?: string;
  lang?: string;
}

export interface Axiom {
  id: string;
  type: 'EquivalentTo' | 'SubClassOf' | 'DisjointWith' | 'DisjointUnionOf' | 'HasKey' | 'Instance';
  definition: string;

  isRestriction?: boolean | string;
  propertyIri?: string;
  restrictionType?: 'some' | 'only' | 'min' | 'max' | 'exactly' | 'value';
  fillerIri?: string;
  cardinality?: string | number;

  isComplex?: boolean | string;
  expressionType?: 'intersection' | 'union' | 'complement' | 'oneOf';

  members?: string[];
  isAllDisjointClasses?: boolean;

  properties?: string[];

  isInferred?: boolean | string;
  ontologyIri?: string;
}

export interface OntologyMetadata {
  ontologyIRI?: string;
  versionIRI?: string;
  imports?: string[];
  annotations?: Record<string, string>;
  classCount?: number;
  objectPropertyCount?: number;
  dataPropertyCount?: number;
  annotationPropertyCount?: number;
  individualCount?: number;
  axiomCount?: number;
  logicalAxiomCount?: number;
  declarationAxiomCount?: number;
  gciCount?: number;
  hiddenGciCount?: number;
  subClassOfAxiomCount?: number;
  equivalentClassesAxiomCount?: number;
  disjointClassesAxiomCount?: number;
  subObjectPropertyOfAxiomCount?: number;
  inverseObjectPropertiesAxiomCount?: number;
  objectPropertyDomainAxiomCount?: number;
  objectPropertyRangeAxiomCount?: number;
  dataPropertyDomainAxiomCount?: number;
  dataPropertyRangeAxiomCount?: number;
  classAssertionAxiomCount?: number;
  objectPropertyAssertionCount?: number;
  dataPropertyAssertionCount?: number;
  annotationAssertionCount?: number;
  datatypeCount?: number;
  importsCount?: number;
  prefixCount?: number;
  tripleCount?: number;
}

export interface ClassUsage {
  instanceCount: number;
  subClassCount: number;
  propertyDomainCount: number;
  propertyRangeCount: number;
}

export interface PropertyUsage {
  assertionCount: number;
  domainUsageCount: number;
  rangeUsageCount: number;
}

export type SelectableItem = TreeNode | Property | Individual | { id: string; label: string, annotations?: Record<string, string> };
