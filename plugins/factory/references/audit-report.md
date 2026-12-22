# Audit report format

Shared by every `/audit-*` skill. A report is a **spec**: someone should be able to hand any finding group to `/factory-run audit:<report>#<group>` and get it fixed without asking a question.

## Where it goes

`.factory/audits/<audit-name>-<YYYY-MM-DD>/`

- `report.md` is for the human: summary first, then findings. The coverage audit also writes `report.html`.
- `findings.json` is for the factory: the same findings, machine-readable.

## report.md layout

1. **Summary**: the audit's headline number (a score or coverage %), counts by severity, and the top three risks in one line each.
2. **Scope**: repos, commits (`git rev-parse HEAD` per repo), knowledge files and external sources used, and anything skipped and why.
3. **Findings**: grouped by area, highest severity first.
4. **Fix as spec**: findings grouped into work items, each in the form below.

## A finding

Every finding carries all of these fields. A finding missing evidence is dropped by the skeptic pass.

| Field | Content |
| --- | --- |
| `id` | Audit prefix plus number: `COV-`, `UX-`, `FE-`, `BE-`, `SEC-` (e.g. `SEC-007`). Stable across reruns when the same issue is found again. |
| `severity` | `critical`, `high`, `medium` or `low` (see below). |
| `title` | One line, plain words. |
| `location` | `repo/path:line` (or route, screen, package). Several allowed. |
| `evidence` | What was observed: a code excerpt (5 lines max), a command's output, a screenshot path, a CVE ID. |
| `rule` | The knowledge rule ID (`UI-012`, `BE-004`) or external standard (`OWASP A01:2021`, `CWE-89`) it breaks. `none` if it's a consistency finding with no rule yet. |
| `fix` | The proposed fix as acceptance criteria in Given/When/Then form. |
| `effort` | `S`, `M` or `L`. |

## Severity

| Severity | Meaning |
| --- | --- |
| `critical` | Exploitable now, data at risk, or a key flow broken or untested. |
| `high` | A real risk, or a gap in a key flow. |
| `medium` | An inconsistency, or missing coverage outside key flows. |
| `low` | Polish or taste. |

Rate by impact on users and data, never by how easy the fix is.

## Fix as spec

Group findings that one change would fix together (same file area, same root cause). Each group:

```
### <group-id>: <title>
Severity: <highest in group>   Effort: <S|M|L>   Findings: <ids>
Goal: <one sentence>
Acceptance criteria:
- AC-1 Given … When … Then …
Non-goals: <what this group deliberately leaves alone>
```

## Skeptic pass

Before writing the report, reread every finding against the source: open the whole file and its callers, try to disprove the finding, and drop it if you can. Record dropped findings in `findings.json` under `dropped` with the reason, so tuning can learn from them.

## Proposed rules

A consistency finding with `rule: none` that appears three or more times becomes a **proposed rule** in `work/knowledge-proposals.md`, in the factory's state directory. It's never written into the knowledge files without your approval.
