# Working on gvs-factory-v2

- The plugin is `plugins/factory/`. Skills are user-invoked (`disable-model-invocation: true`); the pipeline's stage guides live in `references/stages/` and are read one at a time.
- All work-item state changes go through `plugins/factory/scripts/factory.mjs`. Keep it dependency-free (Node 20+). Add a test in `plugins/factory/tests/` for every engine change.
- Write skills and guides by the writing-for-agents rules: steps end on a **Done when** criterion; one source of truth per meaning; positive instructions.
- Self-contained: every skill, agent, template and script the factory uses lives in `plugins/factory/`. No other plugin is required; external tools are optional and detected at initialize.
- Nothing project-specific goes in this repo. Project knowledge belongs in that project's `.factory/`.
- Host-neutral: refer to "the host's form tool", "the host's Figma MCP", never one product's tool names except as an example.
- The factory/harness boundary is `plugins/factory/HARNESS.md`. The factory decides the work and says what it needs as data (`handoff`); the harness owns tools, sessions, storage, delivery and merging. A change that moves a responsibility across that line updates HARNESS.md. The engine never writes to version control or calls a code host; it reads revisions only.
- Evaluations live in the private `gvs-factory-evals` repo, never here: anyone who installs this plugin downloads this whole repo.
- Run `npm test` and `claude plugin validate .` before committing.
