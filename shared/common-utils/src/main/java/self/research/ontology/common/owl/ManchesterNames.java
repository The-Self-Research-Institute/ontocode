package self.research.ontology.common.owl;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.expression.OWLEntityChecker;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.EntityType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;
import org.semanticweb.owlapi.model.OWLAnnotationProperty;
import org.semanticweb.owlapi.model.OWLAnnotationValue;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLDataProperty;
import org.semanticweb.owlapi.model.OWLDatatype;
import org.semanticweb.owlapi.model.OWLEntity;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLObjectProperty;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.util.SimpleShortFormProvider;
import org.semanticweb.owlapi.util.mansyntax.ManchesterOWLSyntaxParser;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

public final class ManchesterNames implements OWLEntityChecker {

    private static final IRI RDFS_LABEL = OWLRDFVocabulary.RDFS_LABEL.getIRI();
    private static final Pattern PLAIN = Pattern.compile("[\\p{L}_][\\p{L}\\p{N}_.\\-]*");
    private static final Set<String> KEYWORDS = Set.of("and", "or", "not", "some", "only", "value", "min", "max",
            "exactly", "self", "that", "inverse", "true", "false");
    private static final List<EntityType<?>> KINDS = List.of(EntityType.CLASS, EntityType.OBJECT_PROPERTY,
            EntityType.DATA_PROPERTY, EntityType.NAMED_INDIVIDUAL, EntityType.DATATYPE,
            EntityType.ANNOTATION_PROPERTY);

    private final OWLOntology ontology;
    private final OWLDataFactory df;
    private final Map<String, String> prefixes;
    private final Map<String, List<OWLEntity>> ambiguities = new LinkedHashMap<>();
    private Map<String, Set<OWLEntity>> shortNames;
    private Map<String, Set<IRI>> labels;

    private ManchesterNames(OWLOntology ontology) {
        this.ontology = ontology;
        this.df = ontology.getOWLOntologyManager().getOWLDataFactory();
        this.prefixes = ManchesterBuiltIns.prefixes(ontology);
    }

    public static ManchesterNames of(OWLOntology ontology) {
        return new ManchesterNames(ontology);
    }

    public ManchesterOWLSyntaxParser parser(String text) {
        ManchesterOWLSyntaxParser parser = OWLManager.createManchesterParser();
        parser.setOWLEntityChecker(this);
        parser.setDefaultOntology(ontology);
        parser.setStringToParse(text);
        return parser;
    }

    @Override
    public OWLClass getOWLClass(String name) {
        return find(EntityType.CLASS, name);
    }

    @Override
    public OWLObjectProperty getOWLObjectProperty(String name) {
        return find(EntityType.OBJECT_PROPERTY, name);
    }

    @Override
    public OWLDataProperty getOWLDataProperty(String name) {
        return find(EntityType.DATA_PROPERTY, name);
    }

    @Override
    public OWLNamedIndividual getOWLIndividual(String name) {
        return find(EntityType.NAMED_INDIVIDUAL, name);
    }

    @Override
    public OWLDatatype getOWLDatatype(String name) {
        return find(EntityType.DATATYPE, name);
    }

    @Override
    public OWLAnnotationProperty getOWLAnnotationProperty(String name) {
        return find(EntityType.ANNOTATION_PROPERTY, name);
    }

    public boolean knows(String typed) {
        return KINDS.stream().anyMatch(kind -> candidates(kind, typed).size() == 1);
    }

    public Optional<String> ambiguity(String typed) {
        String name = unquote(typed);
        List<OWLEntity> matches = ambiguities.get(name);
        if (matches == null) {
            return Optional.empty();
        }
        String kind = ManchesterBuiltIns.plural(matches.get(0).getEntityType());
        String list = matches.stream().map(e -> e.getIRI().toQuotedString()).sorted()
                .collect(Collectors.joining(", "));
        return Optional.of("'" + escape(name) + "' matches " + matches.size() + " " + kind + ": " + list
                + ". Use the IRI name or the full IRI.");
    }

    OWLOntology ontology() {
        return ontology;
    }

    Map<String, String> prefixes() {
        return prefixes;
    }

    Map<String, Set<OWLEntity>> shortNames() {
        index();
        return shortNames;
    }

    Map<String, Set<IRI>> labels() {
        index();
        return labels;
    }

    public static String quote(String name) {
        if (name == null || name.isEmpty()) {
            return "";
        }
        if (PLAIN.matcher(name).matches() && !KEYWORDS.contains(name.toLowerCase(Locale.ROOT))) {
            return name;
        }
        return "'" + escape(name) + "'";
    }

    public static String quoteAlways(String name) {
        return "'" + escape(name) + "'";
    }

    public static String display(OWLOntology ontology, IRI iri, Imports imports) {
        return quote(preferredLabel(ontology, iri, imports).orElseGet(iri::getShortForm));
    }

    public static Optional<String> preferredLabel(OWLOntology ontology, IRI iri, Imports imports) {
        return ontology.annotationAssertionAxioms(iri, imports)
                .filter(axiom -> axiom.getProperty().getIRI().equals(RDFS_LABEL))
                .map(OWLAnnotationAssertionAxiom::getValue)
                .filter(value -> value.asLiteral().isPresent())
                .min(Comparator.comparingInt(ManchesterNames::languageRank))
                .flatMap(OWLAnnotationValue::asLiteral)
                .map(OWLLiteral::getLiteral);
    }

    public static int languageRank(String lang) {
        if (lang == null || lang.isEmpty()) {
            return 0;
        }
        return lang.toLowerCase(Locale.ROOT).startsWith("en") ? 1 : 2;
    }

    private static int languageRank(OWLAnnotationValue value) {
        return value.asLiteral().map(literal -> languageRank(literal.getLang())).orElse(3);
    }

    public static String unquote(String typed) {
        if (typed == null) {
            return "";
        }
        String name = typed.trim();
        if (name.length() >= 2 && name.startsWith("'") && name.endsWith("'")) {
            name = name.substring(1, name.length() - 1).replace("\\'", "'");
        }
        return name;
    }

    private static String escape(String name) {
        return name.replace("\\", "\\\\").replace("'", "\\'");
    }

    @SuppressWarnings("unchecked")
    private <T extends OWLEntity> T find(EntityType<T> kind, String typed) {
        List<OWLEntity> found = candidates(kind, typed);
        if (found.size() == 1) {
            return (T) found.get(0);
        }
        if (found.size() > 1) {
            ambiguities.put(unquote(typed), found);
        }
        return null;
    }

    private List<OWLEntity> candidates(EntityType<?> kind, String typed) {
        if (typed == null || typed.isBlank()) {
            return List.of();
        }
        String trimmed = typed.trim();
        boolean quoted = trimmed.length() >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'");
        if (!quoted && trimmed.startsWith("<") && trimmed.endsWith(">")) {
            return byIri(kind, IRI.create(trimmed.substring(1, trimmed.length() - 1)));
        }
        String name = unquote(trimmed);
        IRI builtIn = ManchesterBuiltIns.byName(kind, name);
        if (builtIn != null) {
            return List.of(df.getOWLEntity(kind, builtIn));
        }
        if (!quoted) {
            int colon = name.indexOf(':');
            String namespace = colon >= 0 ? prefixes.get(name.substring(0, colon)) : null;
            if (namespace != null) {
                List<OWLEntity> prefixed = byIri(kind, IRI.create(namespace + name.substring(colon + 1)));
                if (!prefixed.isEmpty()) {
                    return prefixed;
                }
            }
        }
        index();
        List<OWLEntity> byShortName = shortNames.getOrDefault(name, Set.of()).stream()
                .filter(entity -> entity.getEntityType() == kind)
                .toList();
        if (!byShortName.isEmpty()) {
            return byShortName;
        }
        List<OWLEntity> byLabel = new ArrayList<>();
        for (IRI iri : labels.getOrDefault(name, Set.of())) {
            byLabel.addAll(byIri(kind, iri));
        }
        return byLabel;
    }

    private List<OWLEntity> byIri(EntityType<?> kind, IRI iri) {
        OWLEntity entity = df.getOWLEntity(kind, iri);
        if (ManchesterBuiltIns.isBuiltIn(kind, iri) || ontology.containsEntityInSignature(entity, Imports.INCLUDED)) {
            return List.of(entity);
        }
        return List.of();
    }

    private void index() {
        if (shortNames != null) {
            return;
        }
        SimpleShortFormProvider shortForms = new SimpleShortFormProvider();
        Map<String, Set<OWLEntity>> names = new HashMap<>();
        Map<String, Set<IRI>> labelled = new HashMap<>();
        for (OWLOntology part : ontology.getImportsClosure()) {
            part.signature().forEach(entity -> names
                    .computeIfAbsent(shortForms.getShortForm(entity), key -> new LinkedHashSet<>(2)).add(entity));
            part.axioms(AxiomType.ANNOTATION_ASSERTION)
                    .filter(axiom -> axiom.getProperty().getIRI().equals(RDFS_LABEL))
                    .forEach(axiom -> axiom.getValue().asLiteral().ifPresent(literal -> axiom.getSubject().asIRI()
                            .ifPresent(iri -> labelled.computeIfAbsent(literal.getLiteral(),
                                    key -> new LinkedHashSet<>(2)).add(iri))));
        }
        shortNames = names;
        labels = labelled;
    }
}
