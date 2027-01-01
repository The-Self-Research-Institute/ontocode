package self.research.ontology.owlEditor;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import self.research.ontology.owlEditor.util.JwtIdentityExtractor;

@SpringBootTest
class OwlEditorApplicationTests {

	@DynamicPropertySource
	static void properties(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", TestDatabase::jdbcUrl);
		registry.add("spring.datasource.username", () -> "postgres");
		registry.add("spring.datasource.password", () -> "postgres");
	}

	@AfterAll
	static void leaveNoSignatureCheckForTheNextTests() {
		JwtIdentityExtractor.requireSignature(null);
	}

	@Test
	void contextLoads() {
	}

}
