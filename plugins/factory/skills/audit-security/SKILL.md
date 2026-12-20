---
name: audit-security
description: On-demand security audit of the whole solution, using OWASP, CVE databases, dependency and secret scans, and code review.
disable-model-invocation: true
---

# Security audit

Assess the whole solution (frontend, backend, data, infrastructure config and third-party integrations) as an attacker would. Write the report in the format in [`../../references/audit-report.md`](../../references/audit-report.md), with the `SEC-` prefix. This audit reads and scans only. It never sends traffic to a production system or tries an exploit; at most it runs against a local or test target named in `--target`.

## 1. Map the attack surface

From the code and the C4 diagrams, list every entry point: public and authenticated routes, admin routes, webhooks, file uploads, scheduled jobs, and MCP or API endpoints exposed to third parties. Record for each one its authentication, its authorization check, and the data it touches.

**Done when** every entry point has its auth and authorization recorded, or is marked "none found".

## 2. Run the scanners

Run each and keep the raw output in the audit folder:

- **Dependencies:** `npm audit --omit=dev` per package, plus `osv-scanner` across the repos. Look up each CVE's severity and whether the vulnerable function is reachable from the code.
- **Secrets:** `gitleaks` over the working tree and the git history.
- **Code:** `semgrep` with the OWASP Top 10 and the JavaScript/TypeScript and Node rulesets.
- **Infrastructure:** `checkov` or `tfsec` on Terraform, CloudFormation and Serverless config, when present.

## 3. Review against OWASP

Walk the OWASP Top 10 (2021) and the relevant ASVS level 2 controls against the attack surface. Pay most attention to:

- **Broken access control:** every authorized route checks the right permission, IDs from the client are scoped to the caller's account (IDOR), and RBAC caching can't serve stale permissions.
- **Injection:** queries, shell calls and templates built from input.
- **Authentication and sessions:** token lifetime, storage, revocation, password and reset flows.
- **Sensitive data:** PII and payment data in logs, error messages, URLs and analytics. Encryption in transit and at rest.
- **Webhooks and integrations:** signature verification (Stripe, SendGrid, Twilio), replay protection, idempotency.
- **Security headers and CORS,** rate limiting, and file upload handling.
- **Least privilege:** IAM policies and the API keys each integration holds.

## 4. Findings

Rate with impact and reachability together:

- `critical`: exploitable now with a realistic path, a live secret, or a reachable critical CVE.
- `high`: missing access control on sensitive data, an unverified webhook, a reachable high CVE.
- `medium`: defence-in-depth gaps, unreachable vulnerable dependencies, missing headers.
- `low`: hardening and hygiene.

Each finding names its OWASP category or CWE in `rule`, and its CVE where there is one. For a leaked secret, the fix starts with rotating it. Run the skeptic pass, then write the report.
