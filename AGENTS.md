# Working on gvs-factory-v2

- The plugin is `plugins/factory/`. Skills are user-invoked (`disable-model-invocation: true`); the pipeline's stage guides live in `references/stages/` and are read one at a time.
- All work-item state changes go through `plugins/factory/scripts/factory.mjs`. Keep it dependency-free (Node 20+). Add a test in `plugins/factory/tests/` for every engine change.
- Write skills and guides by the writing-for-agents rules: steps end on a **Done when** criterion; one source of truth per meaning; positive instructions.
- Nothing project-specific goes in this repo. Project knowledge belongs in that project's `.factory/`.
- Host-neutral: refer to "the host's form tool", "the host's Figma MCP", never one product's tool names except as an example.
- `evals/potluck/judge/` and `evals/potluck/po/` are hidden from approaches under test; never copy them into a workspace.
- Run `npm test` and `claude plugin validate .` before committing.
