---
name: salesforce-toolkit
description: Use the optional sf-agentic-tools provider for Salesforce, Agent Script, Flow, Code Analyzer, metadata and Data 360 operations through Zana’s scoped gateway and SF-PI Code Mode.
---

# Salesforce toolkit

## Code Mode for multi-step reads

These tools come from **SF-PI** and run outside the Pi harness in Both and Toolkit
modes. Use `sf_search` with `{"query":"sf.lwc.component.list","limit":1}`.
Search accepts a 1–200 character query, a limit of 1–10 (default 5) and an
optional nonnegative offset. Pass `nextOffset` as `offset` for the next page.
Check the method, signature, result fields and permissions. Replace template
values before use. Ranking alone does not authorize a method. Search is also
available for remote projects.

Use `sf_execute` with `code`, a JavaScript or erasable TypeScript async
function body up to 64 KiB. It runs in isolation with no imports, Node APIs or
direct network access. The host chooses the registered local project and org.
Only methods marked `permissions.access: "policy"` are eligible. Each call is
checked at execution time. Use the regular tools for org writes, exports and tests.

| Scope | Eligible reads |
| --- | --- |
| Local project | `sf.flow.quality.rules`, `sf.apex.author.plan`, `sf.codeAnalyzer.recipes` |
| Verified DX root | `sf.lwc.project.scan`, `sf.lwc.component.list`, `sf.lwc.component.inspect`, `sf.flow.project.scan` |
| Selected org | `sf.soql.schema.search`, `sf.soql.schema.describe`, `sf.soql.schema.relationships`, `sf.soql.query.validate`, `sf.soql.query.sample`, `sf.soql.query.run` |

For example, use this body as `code` to inspect a component chosen from the first result.

```ts
const list = await sf.lwc.component.list({ limit: 5 });
if (!list.ok) return list.error;
const first = list.data.components[0];
if (!first) return [];
const item = await sf.lwc.component.inspect({ component: first.name });
if (!item.ok) return item.error;
return { name: first.name, status: item.status, runId: item.execution?.runId };
```

Stay within eight calls per program, including any `await sf.search({query:"..."})`.
Use at most 25 rows for SOQL sample/run and 25 items for component lists or
schema search. Return compact JSON up to 24,000 bytes. Include `execution.runId`
when you need the saved evidence. Never supply host settings or grants.

## Request a local manifest

To request one new XML file, add `saveManifest` to the `sf_execute` input.
The program must return an array of 1–40 explicit metadata selectors. For example,

```json
{"code":"return [{type:'ApexClass',fullName:'Review'}]", "saveManifest":"review.xml"}
```

The program finishes before Zana asks the operator to approve the complete XML
and destination. Each request requires its own human approval. Filenames start
with a letter, may contain letters, digits, dashes and underscores, and end in
`.xml`. They refer to the registered project root. Existing files, links,
directory paths, arbitrary XML and unattended writes are refused. This creates
no Salesforce records and does not deploy the manifest.

## Single actions and evidence

Use `sf_tools` to discover and execute the pinned sf-agentic-tools SDK:

1. `{ "action": "list" }` lists the complete catalog and current provider mode.
2. `{ "action": "describe", "tool": "sf_flow" }` returns its input schema, action availability and prerequisites.
3. `{ "action": "call", "tool": "sf_flow", "input": { "action": "quality.rules" } }` executes an action.
4. `{ "action": "result.read", "runId": "<returned ID>", "pointer": "/data", "offset": 0, "limit": 20 }` retrieves retained evidence.

`sf_flow`, `code_analyzer` and `sf_metadata` also accept toolkit inputs directly.
For the 58-rule Flow review catalog use `quality_profile: "review"`. The Zana
gateway keeps `diagnose.file` local. After `fix.apply`, check `data.applied`
for the edit and `data.clean` for remaining findings. A warning can mean the
edit succeeded. Review the new diagnostics before requesting another fix.
Use the gateway for toolkit `sf_soql`, `sf_apex`, `sf_lwc`, all four
`agentscript_*` tools and eleven `data360_*` tools. In Both mode the original
`sf_soql`, `sf_apex`, `sf_lwc` and `sf_agent` contracts remain available directly.
Schemas differ: always describe the toolkit action before calling it.

The host supplies the registered local project and selected org. Use
`sf_workbench context.select` to change the target. Do not supply workspace,
target_org, credentials, artifactDir, resume paths or allowEffects. File inputs
and outputs must stay inside the project. Toolkit execution on a remote project
requires a future host adapter; discovery remains available.

Read diagnostics, artifacts and nextActions before retrying. Follow prerequisite
failures with the specific setup action. Do not claim an unavailable capability
worked. Effectful operations (tests, fixes, exports, publish, activation and live
preview) require the host approval interaction, even on sandbox orgs. Never
retry a refused operation with alternate authorization flags.

Results are bounded. Keep the returned runId to read evidence or provide it as
resumeId on a subsequent `call` (or a direct toolkit tool). IDs are valid only
for this plugin activation and original project/org. Up to 32 runs are retained.

CLI equivalent:

```sh
zcc sf tool sf_tools --input '{"action":"describe","tool":"sf_flow"}' --json
zcc sf tool sf_flow --input '{"action":"quality.rules"}' --json
```

Plugins → Salesforce → Agent tool provider selects Both (default), Built-in or
Toolkit. `sf_workbench` remains available in every mode. Built-in mode loads no
toolkit runtime and refuses stale toolkit calls; Toolkit mode refuses stale
calls to the original family tools. New agent catalogs reflect the selection.
