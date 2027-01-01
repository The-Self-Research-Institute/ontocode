package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.RDFS;
import self.research.ontology.owlEditor.service.OntologyValidationService.Finding;

import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

final class HealthVocabulary {
    static final int ROW_LIMIT = 2000;
    private static final int TERM_LIMIT = 5000;
    private static final int PAIR_LIMIT = 20_000;
    private static final int PROPERTY_LIMIT = 50_000;
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";
    private static final Pattern MEMBER = Pattern.compile("_[0-9]+");

    private static Set<String> words(String list) {
        return Arrays.stream(list.split(" ")).collect(Collectors.toUnmodifiableSet());
    }

    private static final Set<String> OWL_WORDS = words("Class Thing Nothing ObjectProperty DatatypeProperty AnnotationProperty "
            + "OntologyProperty Ontology Restriction NamedIndividual AllDifferent AllDisjointClasses AllDisjointProperties "
            + "Axiom Annotation NegativePropertyAssertion FunctionalProperty InverseFunctionalProperty TransitiveProperty "
            + "SymmetricProperty AsymmetricProperty ReflexiveProperty IrreflexiveProperty DeprecatedClass DeprecatedProperty "
            + "DataRange onProperty onProperties someValuesFrom allValuesFrom hasValue hasSelf cardinality minCardinality "
            + "maxCardinality qualifiedCardinality minQualifiedCardinality maxQualifiedCardinality onClass onDataRange "
            + "onDatatype withRestrictions intersectionOf unionOf complementOf oneOf datatypeComplementOf disjointWith "
            + "disjointUnionOf equivalentClass equivalentProperty sameAs differentFrom distinctMembers members inverseOf "
            + "propertyChainAxiom propertyDisjointWith hasKey imports priorVersion versionInfo versionIRI "
            + "backwardCompatibleWith incompatibleWith deprecated annotatedSource annotatedProperty annotatedTarget "
            + "assertionProperty sourceIndividual targetIndividual targetValue topObjectProperty bottomObjectProperty "
            + "topDataProperty bottomDataProperty real rational");
    private static final Set<String> RDFS_WORDS = words("Resource Class Literal Datatype Container ContainerMembershipProperty "
            + "subClassOf subPropertyOf domain range label comment member seeAlso isDefinedBy");
    private static final Set<String> RDF_WORDS = words("type Property List nil first rest Statement subject predicate object "
            + "value Bag Seq Alt XMLLiteral HTML langString PlainLiteral JSON li RDF Description");
    private static final String SWRL = "http://www.w3.org/2003/11/swrl#";
    private static final Set<String> SWRL_WORDS = words("Imp Variable Atom AtomList ClassAtom IndividualPropertyAtom "
            + "DatavaluedPropertyAtom BuiltinAtom SameIndividualAtom DifferentIndividualsAtom DataRangeAtom body head "
            + "classPredicate propertyPredicate argument1 argument2 arguments builtin dataRange");
    private static final Set<String> OWL2_DATATYPES = words("decimal integer nonNegativeInteger nonPositiveInteger "
            + "positiveInteger negativeInteger long int short byte unsignedLong unsignedInt unsignedShort unsignedByte double "
            + "float string normalizedString token language Name NCName NMTOKEN boolean hexBinary base64Binary anyURI "
            + "dateTime dateTimeStamp");
    private static final Set<String> RANGE_LINKS = Set.of(RDFS.RANGE.stringValue(), OWL.NAMESPACE + "onDataRange",
            OWL.NAMESPACE + "onDatatype", OWL.SOMEVALUESFROM.stringValue(), OWL.ALLVALUESFROM.stringValue());
    private static final Map<String, String> SUGGESTIONS = Map.of(
            OWL.NAMESPACE + "exactCardinality", "owl:cardinality",
            RDFS.NAMESPACE + "resource", "rdf:resource (a link to something) or rdfs:Resource (the class)",
            RDFS.NAMESPACE + "about", "rdf:about",
            RDFS.NAMESPACE + "ID", "rdf:ID",
            RDFS.NAMESPACE + "datatype", "rdf:datatype (the type of a value) or rdfs:Datatype (the class)");

    static final String TERMS = """
            SELECT ?term (COUNT(*) AS ?total) WHERE {
              { ?s ?term ?o } UNION { ?s rdf:type ?term }
              FILTER(isIRI(?term) && (STRSTARTS(STR(?term), "%1$s") || STRSTARTS(STR(?term), "%2$s")
                     || STRSTARTS(STR(?term), "%3$s") || STRSTARTS(STR(?term), "%4$s")))
            } GROUP BY ?term LIMIT\s""".formatted(OWL.NAMESPACE, RDFS.NAMESPACE, RDF.NAMESPACE, SWRL);

    static final String DATATYPES = """
            SELECT ?dt (COUNT(*) AS ?total) WHERE {
              { ?p a owl:DatatypeProperty . ?s ?p ?o
                FILTER(isLiteral(?o) && STRSTARTS(STR(DATATYPE(?o)), "%1$s")) BIND(DATATYPE(?o) AS ?dt) }
              UNION { VALUES ?link { rdfs:range owl:onDataRange owl:onDatatype owl:someValuesFrom owl:allValuesFrom }
                      ?s ?link ?dt FILTER(isIRI(?dt) && STRSTARTS(STR(?dt), "%1$s")) }
            } GROUP BY ?dt LIMIT\s""".formatted(XSD);

    private final Map<String, Long> termUses = new TreeMap<>();
    private final Map<String, Long> datatypeTotals = new TreeMap<>();
    private final Map<String, Long> rangeUses = new HashMap<>();
    private final Map<String, Long> literalUses = new HashMap<>();
    private final Set<String> dataProperties = new HashSet<>();
    private final HealthDedupe seen;

    HealthVocabulary(HealthDedupe seen) {
        this.seen = seen;
    }

    private static boolean outsideMap(String datatype) {
        return datatype.startsWith(XSD) && !OWL2_DATATYPES.contains(datatype.substring(XSD.length()));
    }

    private static boolean known(String term) {
        if (term.startsWith(OWL.NAMESPACE)) return OWL_WORDS.contains(term.substring(OWL.NAMESPACE.length()));
        if (term.startsWith(RDFS.NAMESPACE)) return RDFS_WORDS.contains(term.substring(RDFS.NAMESPACE.length()));
        if (term.startsWith(SWRL)) return SWRL_WORDS.contains(term.substring(SWRL.length()));
        String local = term.substring(RDF.NAMESPACE.length());
        return RDF_WORDS.contains(local) || MEMBER.matcher(local).matches();
    }

    private static boolean inWatchedNamespace(String iri) {
        return iri.startsWith(OWL.NAMESPACE) || iri.startsWith(RDFS.NAMESPACE) || iri.startsWith(RDF.NAMESPACE)
                || iri.startsWith(SWRL);
    }

    private static String shortName(String iri) {
        if (iri.startsWith(SWRL)) return "swrl:" + iri.substring(SWRL.length());
        if (iri.startsWith(OWL.NAMESPACE)) return "owl:" + iri.substring(OWL.NAMESPACE.length());
        if (iri.startsWith(RDFS.NAMESPACE)) return "rdfs:" + iri.substring(RDFS.NAMESPACE.length());
        if (iri.startsWith(RDF.NAMESPACE)) return "rdf:" + iri.substring(RDF.NAMESPACE.length());
        return iri.startsWith(XSD) ? "xsd:" + iri.substring(XSD.length()) : iri;
    }

    private boolean partial;

    boolean partial() {
        return partial;
    }

    private void term(String iri) {
        if (termUses.size() < TERM_LIMIT || termUses.containsKey(iri)) termUses.merge(iri, 1L, Long::sum);
        else partial = true;
    }

    void accept(Resource subject, String predicate, Value value) {
        if (inWatchedNamespace(predicate) && seen.first()) term(predicate);
        if (RDF.TYPE.stringValue().equals(predicate) && value instanceof IRI type) {
            if (inWatchedNamespace(type.stringValue()) && seen.first()) term(type.stringValue());
            if (OWL.DATATYPEPROPERTY.equals(type) && subject instanceof IRI) {
                if (dataProperties.size() < PROPERTY_LIMIT) dataProperties.add(subject.stringValue());
                else if (!dataProperties.contains(subject.stringValue())) partial = true;
            }
        }
        if (value instanceof Literal literal && literal.getLanguage().isEmpty()) {
            String datatype = literal.getDatatype().stringValue();
            if (outsideMap(datatype) && seen.first()) {
                String key = predicate + "\n" + datatype;
                if (literalUses.size() < PAIR_LIMIT || literalUses.containsKey(key)) literalUses.merge(key, 1L, Long::sum);
                else partial = true;
            }
        } else if (value instanceof IRI iri && RANGE_LINKS.contains(predicate) && outsideMap(iri.stringValue()) && seen.first()) {
            if (rangeUses.size() < TERM_LIMIT || rangeUses.containsKey(iri.stringValue()))
                rangeUses.merge(iri.stringValue(), 1L, Long::sum);
            else partial = true;
        }
    }

    void addTerm(String iri, long total) {
        termUses.merge(iri, total, Long::sum);
    }

    void addDatatype(String iri, long total) {
        if (outsideMap(iri)) datatypeTotals.merge(iri, total, Long::sum);
    }

    void finishStreaming() {
        rangeUses.forEach((iri, n) -> datatypeTotals.merge(iri, n, Long::sum));
        literalUses.forEach((key, n) -> {
            String[] parts = key.split("\n");
            if (dataProperties.contains(parts[0])) datatypeTotals.merge(parts[1], n, Long::sum);
        });
    }

    private static String datatypeAdvice(String iri) {
        String local = iri.substring(XSD.length());
        boolean when = local.equals("date") || local.equals("time") || local.startsWith("g");
        return when ? "xsd:dateTime (for example 2026-03-14T00:00:00) or xsd:string"
                : "a datatype from the OWL 2 list, such as xsd:string";
    }

    void emit(List<Finding> out) {
        for (var entry : termUses.entrySet()) {
            String iri = entry.getKey();
            if (known(iri)) continue;
            String name = shortName(iri);
            String near = SUGGESTIONS.get(iri);
            if (near == null) {
                String local = iri.substring(iri.lastIndexOf('#') + 1).toLowerCase(java.util.Locale.ROOT);
                String space = iri.substring(0, iri.lastIndexOf('#') + 1);
                var words = space.equals(OWL.NAMESPACE) ? OWL_WORDS : space.equals(RDFS.NAMESPACE) ? RDFS_WORDS
                        : space.equals(SWRL) ? SWRL_WORDS : RDF_WORDS;
                near = words.stream().filter(w -> w.toLowerCase(java.util.Locale.ROOT).equals(local)).findFirst()
                        .map(w -> shortName(space + w)).orElse(null);
            }
            String hint = near != null ? "Did you mean " + near + "? To fix: replace it in Code view."
                    : "To fix: replace it with the correct OWL 2 word, or delete the statement, in Code view.";
            out.add(new Finding(HealthStructure.CODE, iri, "UNKNOWN_TERM", name, null,
                    "Unknown OWL word. " + name + " is not a word of that standard vocabulary, and it is used " + entry.getValue()
                            + " times. Tools skip statements they do not understand, so the rule it was meant to state is"
                            + " lost without a warning. " + hint + seen.caveat(), entry.getValue()));
        }
        for (var entry : datatypeTotals.entrySet()) {
            String name = shortName(entry.getKey());
            out.add(new Finding(HealthStructure.CODE, entry.getKey(), "DATATYPE", name, null,
                    "Datatype outside OWL 2. " + name + " is used " + entry.getValue() + " times as the value or range of a"
                            + " data property. OWL 2 allows only its own list of datatypes, so the OWL 2 profile check reports"
                            + " Does not fit and reasoners may ignore these values. To fix: use " + datatypeAdvice(entry.getKey())
                            + " in Code view." + seen.caveat(), entry.getValue()));
        }
    }
}
