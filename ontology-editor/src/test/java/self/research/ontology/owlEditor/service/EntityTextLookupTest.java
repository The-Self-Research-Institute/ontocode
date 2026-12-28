package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class EntityTextLookupTest {

    private static final ValueFactory VALUES = SimpleValueFactory.getInstance();

    @Test
    void aNameWithoutALanguageComesFirstThenEnglishThenTheOthersInAnyReadingOrder() {
        List<Literal> all = new ArrayList<>(List.of(VALUES.createLiteral("Coeur", "fr"), VALUES.createLiteral("Heart", "en"),
                VALUES.createLiteral("Bihotz", "eu"), VALUES.createLiteral("The heart")));
        for (int left = all.size(); left > 0; left--) {
            for (int turn = 0; turn < left; turn++) {
                Collections.rotate(all, 1);
                Map<String, String> shown = new HashMap<>();
                EntityTextLookup.Names names = new EntityTextLookup.Names(shown, new HashMap<>(), null);
                all.forEach(name -> names.add("c", name));
                assertEquals(List.of("Coeur", "Bihotz", "Heart", "The heart").get(left - 1), shown.get("c"));
            }
            String best = List.of("", "Bihotz", "Heart", "The heart").get(left - 1);
            all.removeIf(name -> name.getLabel().equals(best));
        }
    }

    @Test
    void theFirstNameIsShownAndEveryOtherNameIsKeptOnce() {
        Map<String, String> shown = new HashMap<>();
        Map<String, String> others = new HashMap<>();
        EntityTextLookup.Names names = new EntityTextLookup.Names(shown, new HashMap<>(), others);
        for (String name : List.of("Zelle", "Cell", "Zelle", "Cell", "Cellule", "Zelle")) {
            names.add("c", VALUES.createLiteral(name));
        }

        assertEquals(Map.of("c", "Cell"), shown);
        assertEquals(Map.of("c", "Zelle\nCellule"), others);
    }

    @Test
    void aClassWithThousandsOfNamesKeepsALimitedNumberOfThem() {
        Map<String, String> shown = new HashMap<>();
        Map<String, String> others = new HashMap<>();
        EntityTextLookup.Names names = new EntityTextLookup.Names(shown, new HashMap<>(), others);
        for (int i = 0; i < 20_000; i++) {
            names.add("c", VALUES.createLiteral("name " + i));
        }

        assertEquals("name 0", shown.get("c"));
        assertTrue(others.get("c").length() <= EntityTextLookup.MAX_OTHER_NAMES + 1);
        assertTrue(others.get("c").startsWith("name 1\nname 2\n"));
    }
}
