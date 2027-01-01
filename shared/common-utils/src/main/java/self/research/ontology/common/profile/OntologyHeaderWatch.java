package self.research.ontology.common.profile;

import org.semanticweb.owlapi.model.OWLDocumentFormat;
import org.semanticweb.owlapi.model.OWLOntology;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class OntologyHeaderWatch extends FilterInputStream {

    private static final byte[] HEADER_TYPE = "<http://www.w3.org/2002/07/owl#Ontology>".getBytes(StandardCharsets.US_ASCII);
    private static final String MISSING = "ontocode.ontology-header-missing";

    private int matched;
    private boolean mentioned;
    private boolean hasTriples;
    private boolean ended;
    private boolean skipped;

    public OntologyHeaderWatch(InputStream nTriples) {
        super(nTriples);
    }

    public void recordOn(OWLOntology ontology) {
        OWLDocumentFormat format = ontology.getOWLOntologyManager().getOntologyFormat(ontology);
        if (format != null) {
            format.setParameter(MISSING, ended && !skipped && hasTriples && !mentioned);
        }
    }

    static boolean missingFrom(OWLOntology ontology) {
        OWLDocumentFormat format = ontology.getOWLOntologyManager().getOntologyFormat(ontology);
        return format != null && Boolean.TRUE.equals(format.getParameter(MISSING, Boolean.FALSE));
    }

    @Override
    public int read() throws IOException {
        int b = super.read();
        if (b < 0) {
            ended = true;
        } else {
            look((byte) b);
        }
        return b;
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws IOException {
        int n = super.read(buffer, offset, length);
        if (n < 0) {
            ended = true;
        }
        for (int i = offset; i < offset + n && !mentioned; i++) {
            look(buffer[i]);
        }
        return n;
    }

    @Override
    public long skip(long count) throws IOException {
        skipped = true;
        return super.skip(count);
    }

    @Override
    public boolean markSupported() {
        return false;
    }

    private void look(byte b) {
        if (b == HEADER_TYPE[0]) {
            hasTriples = true;
            matched = 1;
        } else {
            matched = matched > 0 && b == HEADER_TYPE[matched] ? matched + 1 : 0;
        }
        if (matched == HEADER_TYPE.length) {
            mentioned = true;
            matched = 0;
        }
    }
}
