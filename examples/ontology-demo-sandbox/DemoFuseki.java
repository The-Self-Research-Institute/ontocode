import org.apache.jena.assembler.Assembler;
import org.apache.jena.assembler.Mode;
import org.apache.jena.assembler.assemblers.AssemblerBase;
import org.apache.jena.fuseki.main.cmds.FusekiServerCmd;
import org.apache.jena.query.Dataset;
import org.apache.jena.query.DatasetFactory;
import org.apache.jena.query.ReadWrite;
import org.apache.jena.rdf.model.Resource;
import org.apache.jena.rdf.model.ResourceFactory;
import org.apache.jena.sparql.core.DatasetGraph;
import org.apache.jena.sparql.core.DatasetGraphWrapper;
import org.apache.jena.sparql.core.assembler.AssemblerUtils;

/** Adds a commit-time quota to the shared dataset used only by the demo. */
public final class DemoFuseki extends AssemblerBase {
    private static final String NS = "urn:ontocode:demo:";
    private static final int LIMIT = 10_000;

    public static void main(String[] args) {
        AssemblerUtils.registerDataset(ResourceFactory.createResource(NS + "BoundedDataset"), new DemoFuseki());
        FusekiServerCmd.main(args);
    }

    @Override
    public Object open(Assembler assembler, Resource root, Mode mode) {
        Resource source = root.getRequiredProperty(ResourceFactory.createProperty(NS + "source")).getResource();
        Dataset dataset = (Dataset) assembler.open(assembler, source, mode);
        return DatasetFactory.wrap(new LimitedDataset(dataset.asDatasetGraph()));
    }

    private static final class LimitedDataset extends DatasetGraphWrapper {
        LimitedDataset(DatasetGraph dataset) {
            super(dataset);
        }

        @Override
        public void commit() {
            if (transactionMode() == ReadWrite.WRITE) {
                checkSize(getDefaultGraph().size());
                var names = listGraphNodes();
                while (names.hasNext()) {
                    checkSize(getGraph(names.next()).size());
                }
            }
            super.commit();
        }

        private void checkSize(long size) {
            if (size > LIMIT) {
                throw new IllegalStateException("Demo limit: an ontology can contain at most 10,000 asserted triples.");
            }
        }
    }
}
