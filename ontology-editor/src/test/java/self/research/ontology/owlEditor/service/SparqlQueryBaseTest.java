package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SparqlQueryBaseTest {

    private static final String A = SparqlGraphUris.mainProjectGraph("projA");
    private static final String B = SparqlGraphUris.mainProjectGraph("projB");
    private static final String ONTOLOGY = "http://ex.org/onto/people";
    private static final String P = "http://ex.org/onto/people#name";

    private final SimpleValueFactory vf = SimpleValueFactory.getInstance();
    private final OntologyMetadataService metadata = mock(OntologyMetadataService.class);
    private Repository store;
    private SparqlDatasetService datasets;
    private SparqlQueryBase base;

    @BeforeEach
    void setUp() {
        store = new SailRepository(new MemoryStore());
        store.init();
        run("INSERT DATA { GRAPH <" + A + "> { <" + ONTOLOGY + "> a <http://www.w3.org/2002/07/owl#Ontology> . "
                + "<" + ONTOLOGY + "#Person> <" + P + "> \"A-person\" } GRAPH <" + B + "> { <" + B + "> a "
                + "<http://www.w3.org/2002/07/owl#Ontology> . <http://ex.org/x> <" + P + "> \"B-secret\" } }");
        datasets = new SparqlDatasetService();
        @SuppressWarnings("unchecked")
        var repositories = (Map<String, Repository>) ReflectionTestUtils.getField(datasets, "perFileRepositories");
        repositories.put("projA", store);
        ReflectionTestUtils.setField(datasets, "fusekiQueryEndpoint", "http://localhost:3030/ontocode/query");
        base = new SparqlQueryBase(metadata, datasets, HeavyWorkAdmission.disabled());
        ontologyIri(ONTOLOGY);
    }

    @AfterEach
    void tearDown() {
        store.shutDown();
        SparqlQueryContext.clear();
    }

    private void ontologyIri(String iri) {
        when(metadata.currentOntologyIri(anyString(), anyBoolean(), any())).thenReturn(iri);
    }

    private void declare(String iri) {
        run("INSERT DATA { GRAPH <" + A + "> { <" + iri + "> a <http://www.w3.org/2002/07/owl#Ontology> } }");
        ontologyIri(iri);
    }

    private void run(String update) {
        try (RepositoryConnection c = store.getConnection()) {
            c.prepareUpdate(update).execute();
        }
    }

    private Set<String> ask(String query) {
        var result = (SparqlUserQueryResult.Select) datasets.execUserQuery("projA", base.query("projA", query), 100);
        Set<String> out = new TreeSet<>();
        for (BindingSet row : result.rows()) {
            out.add(row.getValue("o").stringValue());
        }
        return out;
    }

    private String sent(String update) {
        String text = base.update("projA", update, false, "u1");
        UserSparqlUpdateGuard.Verdict verdict = UserSparqlUpdateGuard.check(text);
        if (!verdict.allowed()) {
            throw new SparqlQueryRejectedException(verdict.message());
        }
        return scoped(text);
    }

    private static String scoped(String text) {
        return SparqlUpdateScoper.scope(text, A, List.of(), List::of, SparqlUpdateLimits.defaults());
    }

    @Test
    void shortAddressesAreReadAgainstTheOntologyIri() {
        assertThat(ask("SELECT ?o WHERE { <#Person> <#name> ?o }")).containsExactly("A-person");
        assertThat(ask("PREFIX : <#> SELECT ?o { :Person :name ?o }")).containsExactly("A-person");
        assertThat(ask("# <#a>\nSELECT ?o { <\\u0023Person> <people#name> ?o }")).containsExactly("A-person");
        assertThat(ask("SELECT ?o { \\u003C#Person> <" + P + "> ?o }")).containsExactly("A-person");
        declare(ONTOLOGY + "#");
        assertThat(ask("SELECT ?o WHERE { <#Person> <#name> ?o }")).containsExactly("A-person");
    }

    @Test
    void describeAndConstructUseTheSameAddress() {
        for (String query : List.of("DESCRIBE <#Person>", "DESCRIBE ?x WHERE { ?x <#name> ?n }",
                "CONSTRUCT { <#Person> <#name> ?n } WHERE { <#Person> <#name> ?n }")) {
            var graph = (SparqlUserQueryResult.Graph) datasets.execUserQuery("projA", base.query("projA", query), 100);
            assertThat(graph.statements()).as(query).hasSize(1).first()
                    .extracting(s -> s.getSubject().stringValue()).isEqualTo(ONTOLOGY + "#Person");
        }
    }

    @Test
    void theTextThatWasCheckedIsTheTextThatRuns() {
        String text = base.query("projA", "SELECT ?o WHERE { <#Person> <#name> ?o }");
        assertThat(text).isEqualTo("BASE <" + ONTOLOGY + "> SELECT ?o WHERE { <#Person> <#name> ?o }");
        assertThat(SparqlQueryGuard.check(text, Set.of(A)).text()).isEqualTo(text);
    }

    @Test
    void anUpdateIsSentWithFullAddressesOnly() {
        String update = sent("INSERT DATA { <#Ann> <#name> \"Ann\" } ; INSERT { <#Bob> <#name> ?n } WHERE { <#Ann> <#name> ?n }");
        assertThat(update).doesNotContain("BASE").doesNotContain("<#").contains("<" + ONTOLOGY + "#Ann>", "<" + ONTOLOGY + "#Bob>");
        run(update);
        assertThat(ask("SELECT ?o WHERE { <#Bob> <#name> ?o }")).containsExactly("Ann");
        run(sent("DELETE WHERE { <#Bob> ?p ?o }"));
        assertThat(ask("SELECT ?o WHERE { <#Bob> <#name> ?o }")).isEmpty();
    }

    @Test
    void theUndoRecordOfAnUpdateNamesTheSameItems() {
        String text = base.update("projA", "INSERT DATA { <#Ann> <#name> \"Ann\" }", false, "u1");
        assertThat(RawUpdateScope.boundedSubjects(text)).contains(List.of(ONTOLOGY + "#Ann"));
    }

    @Test
    void aBaseLineInTheTextWins() {
        String own = "BASE <http://other.org/x> SELECT ?o WHERE { <#Person> <#name> ?o }";
        assertThat(base.query("projA", own)).isEqualTo(own);
        assertThat(ask(own)).isEmpty();
        String late = "PREFIX a: <http://a/> bAsE <http://other.org/x> SELECT ?o WHERE { <#Person> a:b ?o }";
        assertThat(base.query("projA", late)).isEqualTo(late);
        assertThat(base.query("projA", "\\u0042ASE <http://other.org/x> SELECT ?o { <#Person> <#name> ?o }"))
                .doesNotContain(ONTOLOGY);
        assertThat(sent("BASE <http://other.org/x> INSERT DATA { <#Ann> <#name> 1 }"))
                .contains("http://other.org/x#Ann").doesNotContain(ONTOLOGY);
        assertThat(sent("INSERT DATA { <#Ann> <#name> 1 } ; BASE <http://other.org/x> INSERT DATA { <#Bob> <#name> 1 }"))
                .contains(ONTOLOGY + "#Ann", "http://other.org/x#Bob");
        assertThat(base.query("projA", "# BASE <http://other.org/x>\nSELECT ?o { <#Person> <#name> ?o }"))
                .startsWith("BASE <" + ONTOLOGY + "> ");
    }

    @Test
    void textWithoutShortAddressesIsNotTouchedAndCostsNothing() {
        for (String text : List.of("SELECT * { ?s ?p ?o FILTER(?o < 3 && ?o > 1) }", "ASK { <urn:a> <http://b> \"<c>\" }", "", "nonsense")) {
            base.update("projA", text, false, "u1");
            String asked = base.query("projA", text);
            if (!text.contains("<c>")) {
                assertThat(asked).isSameAs(text);
            }
        }
        assertThat(base.query("projA", null)).isNull();
        OntologyMetadataService unused = mock(OntologyMetadataService.class);
        new SparqlQueryBase(unused, datasets, HeavyWorkAdmission.disabled()).query("projA", "SELECT * { <http://a> a <http://b> }");
        verify(unused, never()).currentOntologyIri(anyString(), anyBoolean(), any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"SELECT ?o { <#a> <#b> ?o FILTER(?o=\"C:\\users\") }", "SELECT { <#a>", "<#a>", "BASE <http://b/> SELECT * { <#a> ?p ?o }"})
    void aBrokenQueryOrOneWithItsOwnBaseCostsNoLookup(String text) {
        OntologyMetadataService unused = mock(OntologyMetadataService.class);
        SparqlQueryBase idle = new SparqlQueryBase(unused, datasets, HeavyWorkAdmission.disabled());
        assertThat(idle.query("projA", text)).isSameAs(text);
        assertThat(idle.update("projA", text, false, "u1")).isSameAs(text);
        verify(unused, never()).currentOntologyIri(anyString(), anyBoolean(), any());
    }

    @Test
    void aBusyServerRefusesBeforeTheLookup() {
        OntologyMetadataService unused = mock(OntologyMetadataService.class);
        HeavyWorkAdmission full = mock(HeavyWorkAdmission.class);
        when(full.admitSparql(any())).thenThrow(new BusyException(self.research.ontology.common.admission.RefusalReason.values()[0], "busy", 1_000));
        org.junit.jupiter.api.Assertions.assertThrows(BusyException.class,
                () -> new SparqlQueryBase(unused, datasets, full).query("projA", "SELECT * { <#a> ?p ?o }"));
        verify(unused, never()).currentOntologyIri(anyString(), anyBoolean(), any());
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "_:b0", "people", "urn:my:onto", "file:///C:/temp/a.owl", "http://", "http://ex.org/a b",
            "http://ex.org/a> SELECT", "http://ex.org/a#> { } #", "http://ex.org/a\\u003E", "http://ex.org/a/../b",
            "http://ex.org/a\nb"})
    void withoutAUsableOntologyIriTheRefusalStaysAsItWas(String iri) {
        ontologyIri(iri);
        String query = "SELECT ?o WHERE { <#Person> <#name> ?o }";
        assertThat(SparqlQueryBase.usableBase(iri)).isNull();
        assertThat(base.query("projA", query)).isEqualTo(query);
        assertThatThrownBy(() -> ask(query)).isInstanceOf(SparqlQueryRejectedException.class)
                .hasMessage("The query could not be parsed: Not a valid (absolute) IRI: #Person");
        assertThatThrownBy(() -> sent("INSERT DATA { <#Ann> <#name> 1 }")).hasMessage("The update could not be parsed");
    }

    @Test
    void aGuessedIriThatIsNotADeclaredOntologyIsNotUsed() {
        ontologyIri("http://ex.org/some-labelled-thing");
        String query = "SELECT ?o WHERE { <#Person> <#name> ?o }";
        assertThat(base.query("projA", query)).isEqualTo(query);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "SELECT ?o { GRAPH <projB> { ?s ?p ?o } }", "SELECT ?o { GRAPH <../project/projB> { ?s ?p ?o } }",
            "SELECT ?o { GRAPH </project/projB> { ?s ?p ?o } }", "SELECT ?o { GRAPH <//ontocode.org/project/projB> { ?s ?p ?o } }",
            "SELECT ?o { GRAPH <./x/../projB> { ?s ?p ?o } }", "SELECT ?o { GRAPH <\\u0070rojB> { ?s ?p ?o } }",
            "PREFIX g: <../project/> SELECT ?o { GRAPH g:projB { ?s ?p ?o } }", "SELECT ?o { GRAPH </draft/projA/u2> { ?s ?p ?o } }",
            "SELECT ?o FROM <projB> { ?s ?p ?o }", "SELECT ?o FROM NAMED <projB> { GRAPH ?g { ?s ?p ?o } }",
            "SELECT ?o FROM <projA> { ?s ?p ?o }", "SELECT ?o { SERVICE <projB> { ?s ?p ?o } }",
            "SELECT ?o { ?s ?p ?o FILTER EXISTS { GRAPH <projB> { ?s ?p ?o } } }",
            "SELECT ?o { ?s ?p ?o FILTER(<f>(?o)) }", "BASE <http://ontocode.org/project/> SELECT ?o { GRAPH <projB> { ?s ?p ?o } }",
            "BASE <http://ontocode.org/project/projB> SELECT ?o { GRAPH <> { ?s ?p ?o } }"})
    void aShortAddressNeverReachesAnotherGraphInAQuery(String query) {
        declare(A);
        assertThatThrownBy(() -> ask(query)).isInstanceOf(SparqlQueryRejectedException.class);
    }

    @Test
    void anOntologyNamedAfterAnotherProjectsGraphGivesNoAccessToIt() {
        declare(B);
        for (String query : List.of("SELECT ?o { GRAPH <> { ?s ?p ?o } }", "SELECT ?o FROM <> { ?s ?p ?o }")) {
            assertThatThrownBy(() -> ask(query)).isInstanceOf(SparqlQueryRejectedException.class).hasMessageNotContaining("parsed");
        }
        assertThat(ask("SELECT ?o { ?s <" + P + "> ?o }")).containsExactly("A-person");
        String update = base.update("projA", "INSERT DATA { GRAPH <> { <#a> <#b> 1 } }", false, "u1");
        assertThatThrownBy(() -> scoped(update)).hasMessageStartingWith("GRAPH <" + B + "> is not available");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "INSERT DATA { GRAPH <projB> { <#a> <#b> 1 } }", "DELETE DATA { GRAPH <../project/projB> { <#a> <#b> 1 } }",
            "DELETE WHERE { GRAPH <projB> { ?s ?p ?o } }", "INSERT { GRAPH </project/projB> { ?s ?p ?o } } WHERE { ?s ?p ?o }",
            "INSERT { ?s ?p ?o } WHERE { GRAPH <projB> { ?s ?p ?o } }", "WITH <projB> DELETE { ?s ?p ?o } WHERE { ?s ?p ?o }",
            "INSERT { ?s ?p ?o } USING <projB> WHERE { ?s ?p ?o }", "INSERT { ?s ?p ?o } USING NAMED <projB> WHERE { GRAPH ?g { ?s ?p ?o } }",
            "INSERT { ?s ?p ?o } WHERE { SERVICE <projB> { ?s ?p ?o } }", "LOAD <projB>", "LOAD <data.ttl> INTO GRAPH <projA>",
            "CLEAR GRAPH <projB>", "DROP GRAPH <../project/projB>", "CREATE GRAPH <projB>", "COPY <projB> TO <projA>",
            "MOVE <projA> TO <projB>", "ADD <projB> TO <projA>",
            "INSERT DATA { <#a> <#b> 1 } ; BASE <http://ontocode.org/project/> CLEAR GRAPH <projB>",
            "BASE <http://ontocode.org/project/projB> INSERT DATA { GRAPH <> { <#a> <#b> 1 } }"})
    void aShortAddressNeverReachesAnotherGraphInAnUpdate(String update) {
        declare(A);
        assertThatThrownBy(() -> sent(update)).isInstanceOf(SparqlQueryRejectedException.class);
        String text = base.update("projA", update, false, "u1");
        assertThatThrownBy(() -> scoped(text)).isInstanceOf(SparqlQueryRejectedException.class)
                .hasMessageNotContaining("could not be parsed").hasMessageNotContaining("no-base");
    }

    @Test
    void theDraftsOwnOntologyIriIsAskedFor() {
        base.update("projA", "INSERT DATA { <#a> <#b> 1 }", true, "u7");
        verify(metadata).currentOntologyIri("projA", true, "u7");
        SparqlQueryContext.setUserId("u8");
        SparqlQueryContext.setWantsDraft(true);
        base.query("projA", "ASK { <#a> <#b> 1 }");
        verify(metadata).currentOntologyIri("projA", true, "u8");
        assertThat(SparqlQueryContext.getUserId()).isEqualTo("u8");
        assertThat(SparqlQueryContext.wantsDraft()).isTrue();
    }

    @Test
    void deepNestingAndLongTextAreLeftToTheChecks() {
        String deep = "ASK { <#a> <#b> 1 " + "{".repeat(20_000) + "}".repeat(20_000) + " }";
        base.query("projA", deep);
        String text = "SELECT ?o { <#a> <#b> ?o } #" + "<".repeat(1_100_000);
        assertThat(base.query("projA", text)).isSameAs(text);
        String brackets = "SELECT ?o { <#Person> <#name> ?o } #" + "<a".repeat(400_000);
        assertThat(base.query("projA", brackets)).startsWith("BASE <");
    }
}
