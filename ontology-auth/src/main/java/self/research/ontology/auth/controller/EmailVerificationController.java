package self.research.ontology.auth.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.service.AuditService;
import self.research.ontology.auth.service.EnterpriseBypassService;
import self.research.ontology.auth.util.JwtUtil;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.HashMap;
import java.util.Set;
import self.research.ontology.auth.service.AuthSessions;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public record EmailVerificationController(AuthSessions sessions, UserRepository userRepository,
        EnterpriseBypassService enterpriseBypassService, AuditService auditService,
        UserDetailsService userDetailsService, JwtUtil jwtUtil) {

    @PostMapping({"/verify", "/verify-email"})
    public ResponseEntity<?> verify(@RequestBody Map<String, String> body) {
        if (!sessions.validSessionClient()) {
            return ResponseEntity.status(403).build();
        }
        String token = body.get("token");
        if (token == null || token.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        Optional<User> userOpt = userRepository.findByVerificationToken(token);

        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Invalid verification token"
            ));
        }

        User user = userOpt.get();

        if (user.isVerificationTokenExpired()) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Verification token has expired. Please request a new verification link.",
                "email", user.getEmail()
            ));
        }

        user.setEnabled(true);
        user.clearVerificationToken();
        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);

        enterpriseBypassService.applyBypassIfEligible(user);
        user = userRepository.findByEmailIgnoreCase(user.getEmail()).orElse(user);

        auditService.logEmailVerified(user.getEmail());

        UserDetails userDetails = userDetailsService.loadUserByUsername(user.getEmail());
        String jwt = jwtUtil.generateToken(userDetails, user.getEmail(), user.getId(), user.getSubscriptionPlanName());

        Set<String> verifyRoles = user.getRoles() != null ? user.getRoles() : Set.of();
        boolean isAdmin = verifyRoles.contains("ROLE_ADMIN");

        Map<String, Object> verifyResp = new HashMap<>();
        verifyResp.put("message", "Email verified successfully!");
        verifyResp.put("jwt", jwt);
        verifyResp.put("profile", jwtUtil.issuedProfile());
        verifyResp.put("username", user.getUsername());
        verifyResp.put("email", user.getEmail());
        verifyResp.put("roles", verifyRoles);
        verifyResp.put("isAdmin", isAdmin);
        return ResponseEntity.ok(verifyResp);
    }
}
