# Security & Privacy Policy

## Privacy-by-Design Guarantees
- **Multi-tenant isolation:** Every user table enforces `tenant_id` scoping through `TenantScopedRepo`.
- **Zero-EXIF/GPS:** Binary JPEG APP1/EXIF and COM segments are stripped in memory before saving to object storage (R2).
- **Short-TTL Signed Media:** Private photos are served only via HMAC-SHA256 tokens bound to `(tenantId, photoId, exp)` with TTL `<= 15 minutes`.
- **Zero Biometrics & Zero Training:** Prompts strictly prohibit facial/body-identity evaluation; commercial APIs are configured with training disabled.
- **Right to Exit:** 1-click JSON export (`/export`) and full hard-delete (`/delete_me` across D1 + R2).

## Reporting a Vulnerability
Please do **not** open a public issue for security vulnerabilities. Use GitHub Private Vulnerability Reporting (Security Advisories) on this repository.
