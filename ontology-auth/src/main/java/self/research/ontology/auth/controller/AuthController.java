package self.research.ontology.auth.controller;

import io.github.bucket4j.Bucket;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.auth.dto.AuthRequests.*;
import self.research.ontology.auth.model.Project;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.ProjectRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.repository.WorkspaceRepository;
import self.research.ontology.auth.service.AuditService;
import self.research.ontology.auth.service.AuthenticatedUsers;
import self.research.ontology.auth.service.EmailService;
import self.research.ontology.auth.service.EnterpriseBypassService;
import self.research.ontology.auth.service.IssueReportClient;
import self.research.ontology.auth.service.ProjectService;
import self.research.ontology.auth.service.RateLimitService;
import self.research.ontology.auth.service.StripeService;
import self.research.ontology.auth.service.SystemSettingsService;
import self.research.ontology.auth.service.WorkspaceService;
import self.research.ontology.auth.util.JwtUtil;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final AuthenticationManager authenticationManager;
    private final UserDetailsService userDetailsService;
    private final JwtUtil jwtUtil;
    private final UserRepository userRepository;
    private final WorkspaceRepository workspaceRepository;
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final WorkspaceService workspaceService;
    private final StripeService stripeService;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private final RateLimitService rateLimitService;
    private final AuditService auditService;
    private final SystemSettingsService systemSettingsService;
    private final EnterpriseBypassService enterpriseBypassService;
    private final IssueReportClient issueReportClient;
    private final AuthenticatedUsers authenticatedUsers;

    @Value("${app.admin.password:}")
    private String adminPassword;

    @Value("${app.admin.email:admin@example.com}")
    private String adminEmail;

    @Value("${app.email.enabled:true}")
    private boolean emailEnabled;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    @Value("${ontocode.desktop.user.email:local@ontocode.desktop}")
    private String desktopUserEmail;

    /**
     * Comma-separated list of allowed email domains for login/signup during restricted testing.
     * Empty = allow all. Example: "coretopia.com,example.com"
     */
    @Value("${app.allowed.email.domains:}")
    private String allowedEmailDomains;

    public AuthController(AuthenticationManager authenticationManager,
                          UserDetailsService userDetailsService,
                          JwtUtil jwtUtil,
                          UserRepository userRepository,
                          WorkspaceRepository workspaceRepository,
                          ProjectRepository projectRepository,
                          ProjectService projectService,
                          WorkspaceService workspaceService,
                          StripeService stripeService,
                          PasswordEncoder passwordEncoder,
                          EmailService emailService,
                          RateLimitService rateLimitService,
                          AuditService auditService,
                          SystemSettingsService systemSettingsService,
                          EnterpriseBypassService enterpriseBypassService,
                          IssueReportClient issueReportClient,
                          AuthenticatedUsers authenticatedUsers) {
        this.authenticationManager = authenticationManager;
        this.userDetailsService = userDetailsService;
        this.jwtUtil = jwtUtil;
        this.userRepository = userRepository;
        this.workspaceRepository = workspaceRepository;
        this.projectRepository = projectRepository;
        this.projectService = projectService;
        this.workspaceService = workspaceService;
        this.stripeService = stripeService;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
        this.rateLimitService = rateLimitService;
        this.auditService = auditService;
        this.systemSettingsService = systemSettingsService;
        this.enterpriseBypassService = enterpriseBypassService;
        this.issueReportClient = issueReportClient;
        this.authenticatedUsers = authenticatedUsers;
    }

    private boolean isDomainAllowed(String email) {
        if (allowedEmailDomains == null || allowedEmailDomains.isBlank()) {
            return true; // no restriction
        }
        String lower = email.toLowerCase(Locale.ROOT);
        for (String domain : allowedEmailDomains.split(",")) {
            if (lower.endsWith("@" + domain.trim().toLowerCase(Locale.ROOT))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Create default admin user if it doesn't exist
     * Admin password MUST be set via environment variable in production
     */
    @PostConstruct
    public void createDefaultUsers() {
        try {
            seedDefaultUsers();
        } catch (org.springframework.dao.DataAccessException e) {
            log.warn("Default users could not be checked because the database is not reachable: {}", e.getMessage());
        }
    }

    private void seedDefaultUsers() {
        // Ensure the designated admin account has ROLE_ADMIN
        userRepository.findByEmailIgnoreCase(adminEmail).ifPresentOrElse(admin -> {
            boolean needsSave = false;
            if (admin.getRoles() == null || !admin.getRoles().contains("ROLE_ADMIN")) {
                admin.setRoles(Set.of("ROLE_ADMIN"));
                needsSave = true;
                log.warn("✓ Admin user roles corrected to ROLE_ADMIN (email={})", adminEmail);
            }
            if (admin.getSubscriptionPlanName() == null) {
                admin.setSubscriptionPlanName("FREE");
                needsSave = true;
            }
            if (desktopMode && adminPassword != null && !adminPassword.isBlank()
                    && (admin.getPassword() == null || !passwordEncoder.matches(adminPassword, admin.getPassword()))) {
                admin.setPassword(passwordEncoder.encode(adminPassword));
                needsSave = true;
                log.warn("✓ Desktop admin password replaced with the generated one (email={})", adminEmail);
            }
            if (needsSave) userRepository.save(admin);
        }, () -> {
            if (adminPassword == null || adminPassword.isBlank()) {
                log.error("⚠️  ADMIN_PASSWORD environment variable not set — admin user NOT created.");
                return;
            }
            User admin = new User();
            admin.setUsername("admin");
            admin.setPassword(passwordEncoder.encode(adminPassword));
            admin.setEmail(adminEmail);
            admin.setRoles(Set.of("ROLE_ADMIN"));
            admin.setSubscriptionPlanName("FREE");
            admin.setEnabled(true);
            userRepository.save(admin);
            log.warn("✓ Default admin user created (email={})", adminEmail);
        });

        // Desktop mode: strip ROLE_ADMIN from any user who is NOT the designated admin email.
        // This corrects accounts that were incorrectly promoted before this fix.
        if (emailEnabled) return; // cloud mode — don't touch roles
        userRepository.findAll().forEach(user -> {
            if (!user.getEmail().equalsIgnoreCase(adminEmail)
                    && user.getRoles() != null
                    && user.getRoles().contains("ROLE_ADMIN")) {
                user.setRoles(Set.of("ROLE_USER"));
                userRepository.save(user);
                log.warn("✓ Desktop: removed ROLE_ADMIN from non-admin user (email={})", user.getEmail());
            }
        });
    }

    /**
     * Login endpoint
     * Features: Rate limiting, account lockout, audit logging
     */
    @PostMapping("/login")
    public ResponseEntity<?> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest
    ) {
        String clientIp = getClientIP(httpRequest);
        String loginIdentifier = request.getUsername() == null ? "" : request.getUsername().trim();

        // Rate limiting (5 requests per minute)
        Bucket bucket = rateLimitService.resolveBucket(clientIp);
        if (!bucket.tryConsume(1)) {
            auditService.logRateLimitHit(loginIdentifier, clientIp);
            return ResponseEntity.status(429).body(Map.of(
                "error", "Too many login attempts. Please try again later."
            ));
        }

        // Check if user exists (support login with username or email)
        Optional<User> userOpt = userRepository.findByUsername(loginIdentifier);
        if (userOpt.isEmpty()) {
            // Try finding by email if username not found
            userOpt = userRepository.findByEmailIgnoreCase(loginIdentifier);
        }
        
        if (userOpt.isEmpty()) {
            auditService.logLoginFailure(loginIdentifier, clientIp, "User not found");
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Invalid username/email or password"
            ));
        }

        User user = userOpt.get();

        // Maintenance mode — checked first, before any account-state errors.
        // Bypass list is the DB-managed maintenanceAllowedDomains (admin UI).
        if (systemSettingsService.isBlockedByMaintenance(user.getEmail())) {
            log.warn("Login blocked — maintenance mode active for: {}", user.getEmail());
            return ResponseEntity.status(503).body(Map.of(
                "error", "The system is currently under maintenance. Please try again later.",
                "maintenance", true,
                "message", systemSettingsService.get().getMaintenanceMessage()
            ));
        }

        // Check if account is locked
        if (user.isAccountLocked()) {
            auditService.logAccountLocked(loginIdentifier, clientIp);
            return ResponseEntity.status(423).body(Map.of(
                "error", "Account is locked due to too many failed attempts. Please try again later."
            ));
        }

        // Check if account is verified before password auth. Skip in desktop mode (email disabled).
        if (!user.isEnabled()) {
            if (!emailEnabled) {
                // Desktop mode: auto-verify the account silently
                user.setEnabled(true);
                user.setVerificationToken(null);
                user.setVerificationTokenExpiry(null);
                userRepository.save(user);
            } else {
                auditService.logLoginFailure(loginIdentifier, clientIp, "Account not verified");
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Account not verified. Please check your email to verify your account."
                ));
            }
        }

        // Authenticate directly against the selected user's stored BCrypt hash.
        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            user.setFailedLoginAttempts(userRepository.incrementFailedLoginAttempts(user.getId()));

            // Lock account after 5 failed attempts
            if (user.getFailedLoginAttempts() >= 5) {
                user.lockAccount(15); // 15 minutes lockout
                userRepository.save(user);
                auditService.logAccountLocked(loginIdentifier, clientIp);
                return ResponseEntity.status(423).body(Map.of(
                    "error", "Account locked due to too many failed attempts. Please try again in 15 minutes."
                ));
            }

            auditService.logLoginFailure(loginIdentifier, clientIp, "Bad credentials");
            
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Invalid username or password"
            ));
        }

        // Reset failed attempts on successful authentication
        user.resetFailedAttempts();
        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);

        // Enterprise bypass (domain or email allowlist): grant or revoke on each login
        enterpriseBypassService.applyBypassIfEligible(user);
        enterpriseBypassService.revokeBypassIfNeeded(user);

        // Generate JWT token
        UserDetails userDetails = userDetailsService.loadUserByUsername(user.getEmail());
        String jwt = jwtUtil.generateToken(userDetails, user.getEmail(), user.getId(), user.getSubscriptionPlanName());

        // Clear rate limit on successful login
        rateLimitService.clearLimit(clientIp);

        auditService.logLoginSuccess(loginIdentifier, clientIp);

        Set<String> loginRoles = user.getRoles() != null ? user.getRoles() : Set.of();
        boolean isAdmin = loginRoles.contains("ROLE_ADMIN");

        Map<String, Object> loginResp = new HashMap<>();
        loginResp.put("jwt", jwt);
        loginResp.put("username", user.getUsername());
        loginResp.put("email", user.getEmail());
        loginResp.put("roles", loginRoles);
        loginResp.put("isAdmin", isAdmin);
        loginResp.put("enterpriseDomainBypass", systemSettingsService.isEnterpriseBypass(user.getEmail()));
        return ResponseEntity.ok(loginResp);
    }

    /**
     * Refresh JWT token endpoint
     * Generates a fresh token with current roles and subscription status
     */
    @GetMapping("/refresh")
    public ResponseEntity<?> refreshToken(HttpServletRequest request) {
        try {
            String authHeader = request.getHeader("Authorization");
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
            }

            String token = authHeader.substring(7);
            // Allow slightly-expired tokens: race condition between the 15s subscription poll
            // and the 60s client-side expiry check means the token may have just expired.
            String email = jwtUtil.extractEmailAllowExpired(token);
            
            Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);
            if (userOpt.isEmpty()) {
                log.warn("Token refresh: no user for email from token (subject={})", email);
                return ResponseEntity.status(401).body(Map.of("error", "User not found for this session"));
            }

            User user = userOpt.get();
            if (!user.isEnabled() || user.isAccountLocked()) {
                return ResponseEntity.status(401).body(Map.of("error", "This account cannot refresh its session"));
            }

            // Maintenance mode: block token refresh.
            // Bypass list is the DB-managed maintenanceAllowedDomains (admin UI).
            if (systemSettingsService.isBlockedByMaintenance(user.getEmail())) {
                log.warn("Token refresh blocked — maintenance mode active for: {}", user.getEmail());
                return ResponseEntity.status(503).body(Map.of(
                    "error", "The system is currently under maintenance. Please try again later.",
                    "maintenance", true,
                    "message", systemSettingsService.get().getMaintenanceMessage()
                ));
            }

            enterpriseBypassService.applyBypassIfEligible(user);
            enterpriseBypassService.revokeBypassIfNeeded(user);
            user = userRepository.findByEmailIgnoreCase(email).orElse(user);

            UserDetails userDetails = userDetailsService.loadUserByUsername(email);

            Set<String> roles = user.getRoles() != null ? user.getRoles() : Set.of();
            String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "FREE";
            boolean isAdmin = roles.contains("ROLE_ADMIN");

            // Generate fresh token with current subscription plan
            String newJwt = jwtUtil.generateToken(userDetails, user.getEmail(), user.getId(), planName);

            Map<String, Object> resp = new HashMap<>();
            resp.put("jwt", newJwt);
            resp.put("username", user.getUsername());
            resp.put("email", user.getEmail());
            resp.put("roles", roles);
            resp.put("isAdmin", isAdmin);
            resp.put("subscriptionPlan", planName);
            resp.put("enterpriseDomainBypass", systemSettingsService.isEnterpriseBypass(user.getEmail()));
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            log.error("Token refresh failed", e);
            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            return ResponseEntity.status(401).body(Map.of("error", "Failed to refresh session: " + msg));
        }
    }

    /**
     * Signup endpoint
     * Features: Email verification, password validation, audit logging
     */
    @PostMapping("/signup")
    public ResponseEntity<?> signup(@Valid @RequestBody SignupRequest request) {
        String username = request.getUsername() == null ? "" : request.getUsername().trim();
        String email = request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase(Locale.ROOT);

        // Check if username already exists
        if (userRepository.findByUsername(username).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Username already exists"
            ));
        }

        // Check if email already exists
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Email already registered"
            ));
        }

        // Maintenance mode check — bypass list is the DB-managed maintenanceAllowedDomains (admin UI).
        if (systemSettingsService.isBlockedByMaintenance(email)) {
            log.warn("Signup blocked — maintenance mode active for: {}", email);
            return ResponseEntity.status(503).body(Map.of(
                "error", "Registration is currently restricted to authorised users only. Please contact support.",
                "maintenance", true,
                "message", systemSettingsService.get().getMaintenanceMessage()
            ));
        }

        // Create new user
        User user = new User();
        user.setUsername(username);
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setEmail(email);
        
        // Don't set role on signup - will be set after deployment selection
        user.setRoles(new HashSet<>());
        
        if (emailEnabled) {
            user.setEnabled(false); // Require email verification
            String verificationToken = UUID.randomUUID().toString();
            user.setVerificationToken(verificationToken);
            user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(24));
            userRepository.save(user);
            try {
                emailService.sendVerificationEmail(user.getEmail(), verificationToken);
            } catch (Exception e) {
                log.error("Failed to send verification email", e);
            }
        } else {
            // Desktop mode: auto-verify, no email needed
            user.setEnabled(true);
            userRepository.save(user);
        }

        auditService.logSignup(username, email);

        return ResponseEntity.ok(Map.of(
            "message", "Registration successful! Please check your email to verify your account.",
            "requiresVerification", true,
            "email", user.getEmail()
        ));
    }

    /**
     * Email verification endpoint.
     * Mapped to both /verify and /verify-email so the gateway public allowlist
     * and older deployments stay compatible.
     */
    @GetMapping({"/verify", "/verify-email"})
    public ResponseEntity<?> verify(@RequestParam("token") String token) {
        Optional<User> userOpt = userRepository.findByVerificationToken(token);

        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Invalid verification token"
            ));
        }

        User user = userOpt.get();

        // Check if token is expired
        if (user.isVerificationTokenExpired()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Verification token has expired. Please request a new verification link.",
                "email", user.getEmail()
            ));
        }

        // Enable account
        user.setEnabled(true);
        user.clearVerificationToken();
        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);

        enterpriseBypassService.applyBypassIfEligible(user);
        user = userRepository.findByEmailIgnoreCase(user.getEmail()).orElse(user);

        auditService.logEmailVerified(user.getEmail());

        // Generate JWT for auto-login
        UserDetails userDetails = userDetailsService.loadUserByUsername(user.getEmail());
        String jwt = jwtUtil.generateToken(userDetails, user.getEmail(), user.getId(), user.getSubscriptionPlanName());

        Set<String> verifyRoles = user.getRoles() != null ? user.getRoles() : Set.of();
        boolean isAdmin = verifyRoles.contains("ROLE_ADMIN");

        Map<String, Object> verifyResp = new HashMap<>();
        verifyResp.put("message", "Email verified successfully!");
        verifyResp.put("jwt", jwt);
        verifyResp.put("username", user.getUsername());
        verifyResp.put("email", user.getEmail());
        verifyResp.put("roles", verifyRoles);
        verifyResp.put("isAdmin", isAdmin);
        return ResponseEntity.ok(verifyResp);
    }

    /**
     * Resend verification email
     */
    @PostMapping("/resend-verification")
    public ResponseEntity<?> resendVerification(@RequestBody Map<String, String> request) {
        String identifier = request.get("email") == null ? "" : request.get("email").trim();
        if (identifier == null || identifier.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Email or username is required"));
        }

        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(identifier.toLowerCase(Locale.ROOT))
                .or(() -> userRepository.findByUsername(identifier));

        if (userOpt.isEmpty()) {
            // Generic message to prevent email enumeration
            return ResponseEntity.ok(Map.of("message", "If the email exists and is not yet verified, a new verification link has been sent."));
        }

        User user = userOpt.get();

        if (user.isEnabled()) {
            return ResponseEntity.ok(Map.of(
                "message", "This account is already verified. Please sign in."
            ));
        }

        String verificationToken = user.getVerificationToken() != null && !user.isVerificationTokenExpired()
                ? user.getVerificationToken() : UUID.randomUUID().toString();
        user.setVerificationToken(verificationToken);
        user.setVerificationTokenExpiry(LocalDateTime.now().plusHours(24));
        userRepository.save(user);

        try {
            emailService.sendVerificationEmail(user.getEmail(), verificationToken);
        } catch (Exception e) {
            log.error("Failed to resend verification email", e);
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to send email. Please try again."));
        }

        return ResponseEntity.ok(Map.of("message", "Verification email sent. Please check your inbox."));
    }

    /**
     * Forgot password endpoint
     * Sends password reset email
     */
    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest request,
            HttpServletRequest httpRequest
    ) {
        String clientIp = getClientIP(httpRequest);
        String email = request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase(Locale.ROOT);

        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "No account found with that email address."
            ));
        }

        User user = userOpt.get();

        // Generate reset token (expires in 1 hour)
        String resetToken = UUID.randomUUID().toString();
        user.setPasswordResetToken(resetToken);
        user.setPasswordResetTokenExpiry(LocalDateTime.now().plusHours(1));
        userRepository.save(user);

        // Send reset email
        try {
            emailService.sendPasswordResetEmail(user.getEmail(), resetToken);
        } catch (Exception e) {
            log.error("Failed to send password reset email", e);
            return ResponseEntity.internalServerError().body(Map.of(
                "error", "Failed to send reset email. Please try again."
            ));
        }

        auditService.logPasswordResetRequest(user.getUsername(), clientIp);

        return ResponseEntity.ok(Map.of(
            "message", "A password reset link has been sent to your email."
        ));
    }

    /**
     * Reset password endpoint
     */
    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        Optional<User> userOpt = userRepository.findByPasswordResetToken(request.getToken());

        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Invalid password reset token"
            ));
        }

        User user = userOpt.get();

        // Check if token is expired
        if (user.isPasswordResetTokenExpired()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Password reset token has expired. Please request a new one."
            ));
        }

        // Update password
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.clearPasswordResetToken();
        user.resetFailedAttempts(); // Clear any lockouts
        // Also enable account in case it was never verified — user proved email ownership by receiving the reset link
        user.setEnabled(true);
        userRepository.save(user);

        auditService.logPasswordResetSuccess(user.getUsername());

        return ResponseEntity.ok(Map.of(
            "message", "Password reset successfully! You can now log in with your new password."
        ));
    }

    /**
     * Change password (authenticated endpoint)
     * Requires current password verification
     * Sends email notification and returns success response
     */
    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(
            @Valid @RequestBody ChangePasswordRequest request,
            @RequestHeader("Authorization") String authHeader) {
        try {
            // Extract email from JWT token (subject is now email)
            String token = authHeader.replace("Bearer ", "");
            String email = jwtUtil.extractEmail(token);
            
            log.info("Change password request for user email: {}", email);

            Optional<User> userOpt = userRepository.findByEmail(email);
            if (userOpt.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "User not found"
                ));
            }

            User user = userOpt.get();

            // Verify current password
            if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
                log.warn("Invalid current password for user: {}", user.getUsername());
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Current password is incorrect"
                ));
            }

            // Ensure new password is different from current
            if (passwordEncoder.matches(request.getNewPassword(), user.getPassword())) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "New password must be different from current password"
                ));
            }

            // Update password
            user.setPassword(passwordEncoder.encode(request.getNewPassword()));
            user.resetFailedAttempts(); // Clear any lockouts
            userRepository.save(user);

            // Send email notification
            try {
                emailService.sendPasswordChangeEmail(user.getEmail(), user.getUsername());
                log.info("Password change notification email sent to: {}", user.getEmail());
            } catch (Exception e) {
                log.error("Failed to send password change email", e);
                // Don't fail the password change if email fails
            }

            auditService.logPasswordChange(user.getUsername());
            log.info("Password changed successfully for user: {}", user.getUsername());

            return ResponseEntity.ok(Map.of(
                "message", "Password changed successfully! You will be logged out for security."
            ));
        } catch (Exception e) {
            log.error("Error changing password", e);
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Failed to change password: " + e.getMessage()
            ));
        }
    }

    @GetMapping("/account/deletion-impact")
    public ResponseEntity<?> getAccountDeletionImpact(@RequestHeader("Authorization") String authHeader) {
        try {
            String token = authHeader.replace("Bearer ", "");
            String email = jwtUtil.extractEmail(token);
            Optional<User> userOpt = userRepository.findByEmail(email);
            if (userOpt.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "User not found"));
            }
            String userId = userOpt.get().getId();

            List<Map<String, Object>> workspaces = workspaceRepository.findByOwnerId(userId).stream()
                    .map(w -> {
                        List<Map<String, Object>> otherMembers = w.getMembers().stream()
                                .filter(m -> m.getUserId() != null && !m.getUserId().equals(userId))
                                .map(m -> Map.<String, Object>of("userId", m.getUserId(), "username", m.getUsername(), "email", m.getEmail()))
                                .collect(Collectors.toList());
                        Map<String, Object> dto = new HashMap<>();
                        dto.put("workspaceId", w.getWorkspaceId());
                        dto.put("name", w.getName());
                        dto.put("otherMembers", otherMembers);
                        dto.put("hasOtherMembers", !otherMembers.isEmpty());
                        return dto;
                    })
                    .collect(Collectors.toList());

            List<Map<String, Object>> projects = ownedAuthProjects(userId).stream()
                    .map(p -> {
                        List<Map<String, Object>> otherMembers = p.getMembers().stream()
                                .filter(m -> m.getUserId() != null && !m.getUserId().equals(userId))
                                .map(m -> Map.<String, Object>of("userId", m.getUserId(), "username", m.getUsername(), "email", m.getEmail()))
                                .collect(Collectors.toList());
                        String visibility = p.getVisibility();
                        boolean isPrivate = "PRIVATE".equals(visibility)
                                || (visibility == null && otherMembers.isEmpty());
                        Map<String, Object> dto = new HashMap<>();
                        dto.put("projectId", p.getProjectId());
                        dto.put("name", p.getName());
                        dto.put("workspaceId", p.getWorkspaceId());
                        dto.put("isPrivate", isPrivate);
                        dto.put("otherMembers", otherMembers);
                        dto.put("hasOtherMembers", !otherMembers.isEmpty());
                        return dto;
                    })
                    .collect(Collectors.toList());

            return ResponseEntity.ok(Map.of("workspaces", workspaces, "projects", projects));
        } catch (Exception e) {
            log.error("Error computing account deletion impact", e);
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to compute deletion impact: " + e.getMessage()));
        }
    }

    private List<Project> ownedAuthProjects(String userId) {
        return projectRepository.findByOwnerId(userId).stream()
                .filter(p -> p.getProjectId() != null && !p.getProjectId().contains("--"))
                .collect(Collectors.toList());
    }

    public static class OwnershipResolution {
        public String type;
        public String id;
        public String action;
        public String transferToUserId;
    }

    public static class AccountDeleteRequest {
        public List<OwnershipResolution> resolutions;
    }

    @PostMapping("/account/delete")
    public ResponseEntity<?> deleteAccount(
            @RequestHeader("Authorization") String authHeader,
            @RequestBody(required = false) AccountDeleteRequest request) {
        try {
            String token = authHeader.replace("Bearer ", "");
            String email = jwtUtil.extractEmail(token);

            Optional<User> userOpt = userRepository.findByEmail(email);
            if (userOpt.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "User not found"));
            }
            User user = userOpt.get();
            String userId = user.getId();

            List<OwnershipResolution> resolutions = request != null && request.resolutions != null
                    ? request.resolutions : List.of();
            List<OwnershipResolution> validResolutions = resolutions.stream()
                    .filter(r -> "TRANSFER".equalsIgnoreCase(r.action)
                            && r.transferToUserId != null && !r.transferToUserId.isBlank())
                    .collect(Collectors.toList());

            for (OwnershipResolution resolution : validResolutions) {
                if ("project".equalsIgnoreCase(resolution.type)) {
                    projectService.updateMemberRole(resolution.id, userId, resolution.transferToUserId, "OWNER");
                }
            }
            for (OwnershipResolution resolution : validResolutions) {
                if ("workspace".equalsIgnoreCase(resolution.type)) {
                    workspaceService.transferOwnership(resolution.id, userId, resolution.transferToUserId);
                }
            }

            List<Workspace> ownedWorkspaces = workspaceRepository.findByOwnerId(userId);
            List<Project> ownedProjects = ownedAuthProjects(userId);

            if (user.getStripeSubscriptionId() != null && !user.getStripeSubscriptionId().isBlank()) {
                try {
                    stripeService.cancelSubscriptionImmediately(user);
                } catch (Exception e) {
                    log.error("Failed to cancel Stripe subscription during account deletion for {}", email, e);
                }
            }

            Set<String> hardDeletedWorkspaceIds = new HashSet<>();
            for (Workspace workspace : ownedWorkspaces) {
                boolean hasOtherMembers = workspace.getMembers().stream()
                        .anyMatch(m -> m.getUserId() != null && !m.getUserId().equals(userId));
                if (!hasOtherMembers) {
                    hardDeletedWorkspaceIds.add(workspace.getWorkspaceId());
                }
            }

            for (Project project : ownedProjects) {
                if (hardDeletedWorkspaceIds.contains(project.getWorkspaceId())) {
                    continue;
                }
                boolean hasOtherMembers = project.getMembers().stream()
                        .anyMatch(m -> m.getUserId() != null && !m.getUserId().equals(userId));
                try {
                    if (hasOtherMembers) {
                        projectService.deleteProject(project.getProjectId(), userId);
                    } else {
                        projectService.hardDeleteProjectCompletely(project.getProjectId(), userId);
                    }
                } catch (SecurityException | IllegalStateException e) {
                    log.warn("Skipping project {} during account deletion for {}: {}",
                            project.getProjectId(), email, e.getMessage());
                }
            }

            for (Workspace workspace : ownedWorkspaces) {
                if (hardDeletedWorkspaceIds.contains(workspace.getWorkspaceId())) {
                    workspaceService.hardDeleteWorkspaceCompletely(workspace.getWorkspaceId(), userId);
                } else {
                    workspaceService.deleteWorkspace(workspace.getWorkspaceId(), userId);
                }
            }

            for (Project project : projectRepository.findByMembers_UserId(userId)) {
                if (!userId.equals(project.getOwnerId())) {
                    project.removeMember(userId);
                    projectRepository.save(project);
                }
            }

            for (Workspace workspace : workspaceRepository.findByMembers_UserId(userId)) {
                if (!workspace.getOwnerId().equals(userId)) {
                    workspaceService.removeMember(workspace.getWorkspaceId(), userId);
                }
            }

            issueReportClient.deleteIssueReportsForUser(email);

            userRepository.delete(user);
            auditService.logAccountDeleted(user.getUsername());

            return ResponseEntity.ok(Map.of("message", "Account deleted successfully"));
        } catch (Exception e) {
            log.error("Error deleting account", e);
            return ResponseEntity.internalServerError().body(Map.of(
                "error", "Failed to delete account: " + e.getMessage()
            ));
        }
    }

    /**
     * Update user role based on deployment type
     */
    @PutMapping("/update-role")
    public ResponseEntity<?> updateRole(@RequestBody Map<String, String> request,
                                        org.springframework.security.core.Authentication authentication) {
        try {
            Optional<User> signedIn = authenticatedUsers.find(authentication);
            if (signedIn.isEmpty()) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
            }
            User user = signedIn.get();
            String username = request.get("username");
            String deploymentType = request.get("deploymentType");

            log.info("Update role request for the signed-in user, deploymentType: {}", deploymentType);

            if (username == null || deploymentType == null) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Username and deploymentType are required"
                ));
            }
            if (!user.isKnownAs(username)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.of("error", "You can only update your own role"));
            }
            log.info("Current user roles: {}", user.getRoles());
            
            Set<String> currentRoles = user.getRoles() != null ? user.getRoles() : new HashSet<>();
            if (user.getEmail().equalsIgnoreCase(adminEmail) && currentRoles.contains("ROLE_ADMIN")) {
                log.info("Skipping role update — user {} is designated admin", username);
            } else {
                user.setRoles(Set.of("ROLE_USER"));
                log.info("Setting {} roles (ROLE_USER) for user: {}",
                        "self-hosted".equalsIgnoreCase(deploymentType) ? "desktop" : "cloud", username);
            }
            
            userRepository.save(user);
            log.info("User roles saved. New roles: {}", user.getRoles());
            
            UserDetails userDetails = userDetailsService.loadUserByUsername(user.getEmail());
            String jwt = jwtUtil.generateToken(userDetails, user.getEmail(), user.getId(), user.getSubscriptionPlanName());
            log.info("Successfully updated role for user: {} to deployment type: {}", username, deploymentType);
            return ResponseEntity.ok(Map.of(
                    "jwt", jwt,
                    "username", user.getUsername(),
                    "email", user.getEmail(),
                    "roles", user.getRoles(),
                    "isAdmin", user.getRoles().contains("ROLE_ADMIN"),
                    "message", "Role updated successfully"));
        } catch (Exception e) {
            log.error("Failed to update user role for username: {}", request.get("username"), e);
            return ResponseEntity.internalServerError().body(Map.of(
                "error", "Failed to update role: " + e.getMessage()
            ));
        }
    }

    /**
     * Get client IP address (handles proxy headers)
     */
    private String getClientIP(HttpServletRequest request) {
        String xfHeader = request.getHeader("X-Forwarded-For");
        if (xfHeader == null) {
            return request.getRemoteAddr();
        }
        return xfHeader.split(",")[0];
    }

    /**
     * Get last opened project/file context for the authenticated user
     */
    @GetMapping("/last-opened")
    public ResponseEntity<?> getLastOpened(HttpServletRequest request) {
        try {
            String email;
            if (desktopMode) {
                email = desktopUserEmail;
            } else {
                String authHeader = request.getHeader("Authorization");
                if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                    return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
                }
                email = jwtUtil.extractEmail(authHeader.substring(7));
            }
            Optional<User> userOpt = userRepository.findByEmail(email);
            if (userOpt.isEmpty()) return ResponseEntity.notFound().build();
            User user = userOpt.get();
            Map<String, Object> result = new HashMap<>();
            result.put("projectId", user.getLastOpenedProjectId());
            result.put("projectName", user.getLastOpenedProjectName());
            result.put("fileId", user.getLastOpenedFileId());
            result.put("fileName", user.getLastOpenedFileName());
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            log.error("Failed to get last-opened context", e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * Save last opened project/file context for the authenticated user
     */
    @PutMapping("/last-opened")
    public ResponseEntity<?> saveLastOpened(@RequestBody Map<String, String> body, HttpServletRequest request) {
        try {
            String email;
            if (desktopMode) {
                email = desktopUserEmail;
            } else {
                String authHeader = request.getHeader("Authorization");
                if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                    return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
                }
                email = jwtUtil.extractEmail(authHeader.substring(7));
            }
            Optional<User> userOpt = userRepository.findByEmail(email);
            if (userOpt.isEmpty()) return ResponseEntity.notFound().build();
            User user = userOpt.get();
            user.setLastOpenedProjectId(body.get("projectId"));
            user.setLastOpenedProjectName(body.get("projectName"));
            user.setLastOpenedFileId(body.get("fileId"));
            user.setLastOpenedFileName(body.get("fileName"));
            userRepository.save(user);
            return ResponseEntity.ok(Map.of("status", "saved"));
        } catch (Exception e) {
            log.error("Failed to save last-opened context", e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
