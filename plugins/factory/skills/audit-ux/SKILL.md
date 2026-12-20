---
name: audit-ux
description: On-demand audit of the application's UI against the style guide and the Figma designs.
disable-model-invocation: true
---

# UX audit

Compare what users actually see against two sources of truth: `.factory/knowledge/ui-style.md` and the Figma designs. Write the report in the format in [`../../references/audit-report.md`](../../references/audit-report.md), with the `UX-` prefix.

## 1. Gather the sources

- Read `ui-style.md` and note every rule ID.
- Get the Figma file or frames from `.factory/config.yaml` (`design.figma`). Read them through the host's Figma MCP, or the Figma API with the token named in config. Pull the design tokens (colour, type, spacing, radius) and the frames per screen.
- List every screen from the frontend routes.

If Figma isn't reachable, continue against the style guide alone and say so in the report's Scope section.

## 2. Capture the screens

Run the app locally (command from config) or use `--target <url>`, then capture each screen with Playwright at desktop (1440 px) and mobile (390 px) widths. Include key states: empty, loading, error, and a form with validation errors. Save screenshots under the audit folder.

**Done when** every route has a desktop and a mobile capture, or a note on why it couldn't be reached.

## 3. Compare

For each screen, check against the style guide and the matching Figma frame:

- **Tokens:** colours, type scale, spacing and radius come from the design tokens, not hard-coded values. Check the rendered CSS and the source.
- **Components:** the same component is used for the same job everywhere (buttons, inputs, modals, tables, toasts).
- **Layout:** matches the Figma frame within the tolerance in `ui-style.md`, or 4 px if none is set.
- **States:** empty, loading, error and disabled states exist and match the designs.
- **Accessibility:** contrast (WCAG AA), visible focus, labels on inputs, alt text, keyboard reachability. Run axe-core on each capture.
- **Copy:** tone, casing and terminology match the style guide and glossary.

Where Figma and the style guide disagree, report it as its own finding with `rule: design-conflict`. Its fix is a decision, not code: change the design, follow the guide, or add a rule.

## 4. Findings

- A broken key flow, unreadable text, or a failure that blocks a keyboard or screen-reader user is `critical` or `high`.
- Inconsistent components or tokens are `medium`.
- Visual drift within a few pixels, or copy polish, is `low`.

Attach the screenshot path, and the Figma frame link, as evidence. Run the skeptic pass, then write the report.
