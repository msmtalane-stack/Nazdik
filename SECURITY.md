# Security notes

- Never commit API keys, session secrets, OTP secrets, payment credentials, or personal data.
- Configure secrets with `wrangler secret put`; never place them in `config.js`.
- The current Worker is a starter, not a production-hardened service. It still needs rate limiting, robust session/CSRF design for cross-origin deployment, account deletion/export endpoints, report/block APIs, message authorization, admin MFA/TOTP, audit coverage, and security testing.
- Do not expose owner/admin navigation as a security boundary. Every admin endpoint must enforce owner authorization server-side.
- Before production: run dependency and static analysis, penetration testing, abuse-case testing, backup/restore drills, and incident-response exercises.
