package self.research.ontology.common;

public final class BrowserOrigin {
    private BrowserOrigin() {}

    public static boolean allowed(String origin, String host) {
        if (host == null || origin == null) return false;
        if ("ontocodedevapi.selfresearch.org".equalsIgnoreCase(host)) {
            return origin.equals("https://ontocodedev.selfresearch.org") || origin.equals("https://ontocodedevapi.selfresearch.org");
        }
        if ("ontocodeapi.selfresearch.org".equalsIgnoreCase(host)) {
            return origin.equals("https://ontocode.selfresearch.org") || origin.equals("https://ontocodeapi.selfresearch.org");
        }
        try {
            var uri = java.net.URI.create(origin);
            if (uri.getHost() == null || uri.getRawUserInfo() != null || !uri.getRawPath().isEmpty()
                    || uri.getRawQuery() != null || uri.getRawFragment() != null) return false;
            boolean local = host.equals("localhost") || host.equals("127.0.0.1") || host.equals("[::1]");
            return host.equalsIgnoreCase(uri.getHost()) && ("https".equals(uri.getScheme())
                    || (local && "http".equals(uri.getScheme())));
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
