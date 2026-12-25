package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OntologyCatalogTest {

    @TempDir
    Path dir;

    @Test
    void listsEveryUsableEntryInOrder() throws IOException {
        Path catalog = write("""
                <catalog prefer="public" xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
                    <group id="Folder Repository">
                        <uri id="1" name="http://ex.org/a" uri="a.owl"/>
                    </group>
                    <uri uri='b &amp; c.owl' name='http://ex.org/b'/>
                    <uri name="http://ex.org/empty" uri=" "/>
                </catalog>
                """);

        assertThat(OntologyCatalog.entries(catalog)).containsExactly(
                new OntologyCatalog.Entry("http://ex.org/a", "a.owl"),
                new OntologyCatalog.Entry("http://ex.org/b", "b & c.owl"));
    }

    @Test
    void refusesACatalogThatIsNotXmlOrDeclaresEntities() throws IOException {
        assertThatThrownBy(() -> OntologyCatalog.entries(write("not xml"))).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> OntologyCatalog.entries(write(
                "<!DOCTYPE c [<!ENTITY x SYSTEM \"file:///etc/passwd\">]><c><uri name=\"&x;\" uri=\"a\"/></c>")))
                .isInstanceOf(IOException.class);
    }

    private Path write(String text) throws IOException {
        return Files.writeString(dir.resolve(OntologyCatalog.FILE_NAME), text);
    }
}
