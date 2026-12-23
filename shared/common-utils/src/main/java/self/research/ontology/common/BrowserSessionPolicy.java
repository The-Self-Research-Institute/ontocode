package self.research.ontology.common;

import java.util.Set;
import java.util.function.Function;

public final class BrowserSessionPolicy {
    public static final String CSRF_COOKIE = "ontocode-csrf";
    public static final String CSRF_HEADER = "X-Ontocode-CSRF";
    private static final Set<String> PATHS = Set.of("/api/auth/login", "/api/auth/refresh", "/api/auth/logout",
            "/api/auth/session", "/api/auth/verify", "/api/auth/verify-email", "/api/auth/csrf", "/api/auth/signup");

    private BrowserSessionPolicy() {}

    public static boolean sessionRoute(String path) {
        return PATHS.contains(path.endsWith("/") ? path.substring(0, path.length() - 1) : path);
    }

    public static boolean browserWrite(String method, String path, Function<String, String> header) {
        if (!"POST".equals(method) || !sessionRoute(path)) {
            return false;
        }
        return header.apply("Origin") != null || header.apply("Sec-Fetch-Site") != null
                || header.apply("Cookie") != null || "web".equals(header.apply("X-Session-Client"));
    }
}
