package self.research.ontology.auth.security;

import jakarta.servlet.http.HttpServletRequest;

public final class ClientIpResolver {

    private ClientIpResolver() {
    }

    public static String resolve(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        String xfHeader = request.getHeader("X-Forwarded-For");
        if (xfHeader == null || xfHeader.isBlank()) {
            return remoteAddr;
        }
        if (isTrustedProxy(remoteAddr)) {
            String[] parts = xfHeader.split(",");
            return parts[parts.length - 1].trim();
        }
        return remoteAddr;
    }

    static boolean isTrustedProxy(String addr) {
        return addr != null && (
                addr.startsWith("10.")         ||
                addr.startsWith("172.16.")     || addr.startsWith("172.17.") ||
                addr.startsWith("172.18.")     || addr.startsWith("172.19.") ||
                addr.startsWith("172.20.")     || addr.startsWith("172.21.") ||
                addr.startsWith("172.22.")     || addr.startsWith("172.23.") ||
                addr.startsWith("172.24.")     || addr.startsWith("172.25.") ||
                addr.startsWith("172.26.")     || addr.startsWith("172.27.") ||
                addr.startsWith("172.28.")     || addr.startsWith("172.29.") ||
                addr.startsWith("172.30.")     || addr.startsWith("172.31.") ||
                addr.startsWith("192.168.")    ||
                addr.equals("127.0.0.1")       ||
                addr.equals("0:0:0:0:0:0:0:1") || addr.equals("::1")
        );
    }
}
