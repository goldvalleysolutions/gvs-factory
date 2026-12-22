# Security

- **SEC-001 (must)**: Every write checks that the caller may change that specific record, not just that they're signed in.
- **SEC-002 (must)**: No secrets in code, logs, URLs or error messages.
- **SEC-003 (must)**: Validate all input at the boundary.
- **SEC-004 (must)**: No high or critical dependency vulnerabilities at ship time.
