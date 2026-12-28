package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class EntityTextLookupTest {

    @Test
    void theFirstNameIsShownAndEveryOtherNameIsKeptOnce() {
        Map<String, String> shown = new HashMap<>();
        Map<String, String> others = new HashMap<>();
        for (String name : List.of("Zelle", "Cell", "Zelle", "Cell", "Cellule", "Zelle")) {
            EntityTextLookup.keepFirst(shown, others, "c", name);
        }

        assertEquals(Map.of("c", "Cell"), shown);
        assertEquals(Map.of("c", "Zelle\nCellule"), others);
    }

    @Test
    void aClassWithThousandsOfNamesKeepsALimitedNumberOfThem() {
        Map<String, String> shown = new HashMap<>();
        Map<String, String> others = new HashMap<>();
        for (int i = 0; i < 20_000; i++) {
            EntityTextLookup.keepFirst(shown, others, "c", "name " + i);
        }

        assertEquals("name 0", shown.get("c"));
        assertTrue(others.get("c").length() <= EntityTextLookup.MAX_OTHER_NAMES + 1);
        assertTrue(others.get("c").startsWith("name 1\nname 2\n"));
    }
}
