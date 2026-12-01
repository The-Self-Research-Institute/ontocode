package self.research.ontology.owlEditor.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import self.research.ontology.common.owl.ImportCheck;
import self.research.ontology.common.owl.OntologyImports;

import java.text.NumberFormat;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.function.Supplier;

@Service
public class ImportAddressCheck {

    private final AssistantProviderRateLimiter limiter;
    private final Function<String, ImportCheck> checker;
    private final Supplier<Set<String>> restrictedHosts;
    private final boolean localFilesAllowed;

    @Autowired
    public ImportAddressCheck(@Value("${ontocode.imports.checks-per-minute:20}") int perMinute,
                              @Value("${ontocode.imports.allow-local-files:false}") boolean localFilesAllowed) {
        this(new AssistantProviderRateLimiter(Math.max(1, perMinute), Duration.ofMinutes(1), 1_000, Clock.systemUTC()),
                OntologyImports::check, OntologyImports::restrictedToHosts, localFilesAllowed);
    }

    ImportAddressCheck(AssistantProviderRateLimiter limiter, Function<String, ImportCheck> checker,
                       Supplier<Set<String>> restrictedHosts, boolean localFilesAllowed) {
        this.limiter = limiter;
        this.checker = checker;
        this.restrictedHosts = restrictedHosts;
        this.localFilesAllowed = localFilesAllowed;
    }

    public AssistantProviderRateLimiter.Decision admit(String callerKey) {
        return limiter.tryAcquire(callerKey);
    }

    public Map<String, Object> check(String address) {
        ImportCheck result = checker.apply(address);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("status", result.status().name().toLowerCase(Locale.ROOT));
        answer.put("tone", toneOf(result));
        answer.put("message", messageOf(result));
        if (result.tripleCount() >= 0) {
            answer.put("tripleCount", result.tripleCount());
        }
        if (result.ontologyIri() != null) {
            answer.put("ontologyIri", result.ontologyIri());
        }
        if (result.importCount() > 0) {
            answer.put("importCount", result.importCount());
        }
        return answer;
    }

    private String toneOf(ImportCheck result) {
        return switch (result.status()) {
            case FOUND -> "ok";
            case INVALID, BLOCKED, NOT_ALLOWED -> "error";
            case LOCAL_FILE -> localFilesAllowed ? "neutral" : "warn";
            default -> "warn";
        };
    }

    private String messageOf(ImportCheck result) {
        return switch (result.status()) {
            case FOUND -> foundMessage(result);
            case NAME_ONLY -> "This is a name, not a download address. It will be saved as a declaration only.";
            case LOCAL_FILE -> localFilesAllowed ? "Local file. It isn't checked before adding."
                    : "This is a local file reference. Upload the file to this project so the server can use it.";
            case INVALID -> "Not a valid address. Web addresses start with http:// or https://.";
            case BLOCKED -> "Addresses inside private networks aren't allowed.";
            case NOT_ALLOWED -> "Your admin only allows imports from: "
                    + String.join(", ", new TreeSet<>(restrictedHosts.get())) + ".";
            case UNREACHABLE -> "Couldn't reach this address"
                    + (result.detail() == null ? "." : ": " + result.detail() + ".");
            case NOT_ONTOLOGY -> "This address didn't return an ontology"
                    + (result.detail() == null ? "." : ": " + result.detail() + ".");
            case TOO_LARGE -> "The file is too large to download. It will be saved as a declaration only.";
            case BUSY -> "The server is busy checking other imports. Try again in a moment.";
        };
    }

    private static String foundMessage(ImportCheck result) {
        NumberFormat numbers = NumberFormat.getIntegerInstance(Locale.US);
        StringBuilder message = new StringBuilder();
        if (result.tripleCount() < 0) {
            message.append("Found an OWL ontology");
        } else {
            message.append("Found: ").append(result.countCapped() ? "more than " : "")
                    .append(numbers.format(result.tripleCount()))
                    .append(result.tripleCount() == 1 ? " triple" : " triples");
        }
        if (result.importCount() > 0) {
            message.append(", and it imports ").append(result.importCount())
                    .append(result.importCount() == 1 ? " more ontology" : " more ontologies");
        }
        if (result.tripleCount() > Limit.MANUAL_IMPORT_MAX_TRIPLES.value()) {
            message.append(". It's too big to copy into the project, so it will be saved as an import"
                    + " and loaded when reasoning");
        }
        return message.append('.').toString();
    }
}
