package self.research.ontology.common.net;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.function.UnaryOperator;

public final class DesktopBrowserGuard {

    public static final String KEY_HEADER = "X-Ontocode-Desktop-Key";

    private static final List<String> BROWSER_ONLY_HEADERS =
            List.of("Origin", "Sec-Fetch-Site", "Sec-Fetch-Mode", "Sec-Fetch-Dest", "Sec-Fetch-User");

    private final byte[] key;

    public DesktopBrowserGuard(String key) {
        this.key = key == null || key.isBlank() ? null : key.getBytes(StandardCharsets.UTF_8);
    }

    public boolean enabled() {
        return key != null;
    }

    public boolean allows(String method, String path, UnaryOperator<String> header) {
        if ("OPTIONS".equalsIgnoreCase(method) || isHealthCheck(path)) {
            return true;
        }
        if (!enabled()) {
            return false;
        }
        if (!cameFromABrowser(header)) {
            return true;
        }
        String presented = header.apply(KEY_HEADER);
        return presented != null && MessageDigest.isEqual(key, presented.getBytes(StandardCharsets.UTF_8));
    }

    static boolean cameFromABrowser(UnaryOperator<String> header) {
        for (String name : BROWSER_ONLY_HEADERS) {
            if (header.apply(name) != null) {
                return true;
            }
        }
        String agent = header.apply("User-Agent");
        return agent != null && agent.startsWith("Mozilla/");
    }

    private static boolean isHealthCheck(String path) {
        return path != null && (path.equals("/actuator/health") || path.startsWith("/actuator/health/"));
    }
}
