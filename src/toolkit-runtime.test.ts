import { mkdtemp, rm, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installFakeAnalyzerProbes, installFakeSf } from '../e2e/fixtures/fake-sf.js';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { build } from 'esbuild';
import type { toolkitRuntimeLoader } from '../lib/toolkit-runtime.js';
import { AGENT_SCRIPT_EXAMPLES } from '../lib/agent-script-model.js';
import { buildToolkitRuntime } from '../scripts/build-toolkit.mjs';
async function isolatedLoader(dir: string) {
  const { imports } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await writeFile(join(dir, 'package.json'), JSON.stringify({ type: 'module', imports }));
  const outfile = join(dir, 'loader.mjs');
  await build({ entryPoints: [join(import.meta.dirname, '../lib/toolkit-runtime.ts')], outfile, platform: 'node', format: 'esm', target: 'node22' });
  const mod = await import(pathToFileURL(outfile).href) as { toolkitRuntimeLoader: typeof toolkitRuntimeLoader };
  return mod.toolkitRuntimeLoader();
}
const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map(p => rm(p, { recursive: true, force: true }))); });
it('executes real SDK with packaged assets outside the source tree and reads evidence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sf-runtime-isolated-')); dirs.push(dir);
  await buildToolkitRuntime(join(dir, 'toolkit-runtime'));
  const workspace = join(dir, 'project'); await mkdir(workspace);
  await writeFile(join(workspace, 'broken.js'), 'import { LightningElement } from "lwc"; export default class Bad extends LightningElement { render( }');
  await writeFile(join(workspace, 'Example.agent'), AGENT_SCRIPT_EXAMPLES[0].source);
  await writeFile(join(workspace, 'Voice.agent'), `config:
  agent_name: "Voice"
system:
  instructions: "Help"
modality voice:
  outbound:
    persona_id: "example_persona"
    model:
      id: "eleven_flash_v2"
  additional_configs:
    endpointing_config:
      max_wait_time_ms: 1000
start_agent main:
  description: "Main"
`);
  const load = await isolatedLoader(dir);
  const runtime = await load(); expect(await load()).toBe(runtime);
  const { sf_search, sf_execute } = runtime.createCodeModeTools!({
    workspace, artifactDir: join(dir, 'evidence'), readPolicy: { methods: ['flow.quality.rules'] }
  });
  expect((runtime as typeof import('sf-agentic-tools')).listActionMethods()).toHaveLength(850);
  expect((await sf_search.execute({ query: 'sf.flow.quality.rules' })).matches[0]?.method).toBe('sf.flow.quality.rules');
  await expect(sf_execute.execute({ code: `
    const rules = await sf.flow.quality.rules({quality_profile:'review'});
    const ok: boolean = rules.ok;
    return { ok, ids: rules.data.rules.map(rule => rule.id), node: typeof process, net: typeof fetch };
  ` })).resolves.toMatchObject({
    ok: true, node: 'undefined', net: 'undefined',
    ids: expect.arrayContaining(['screen-field-dot-value', 'unknown-field', 'subflow-contract'])
  });
  await expect(sf_execute.execute({ code: 'return await sf.lwc.component.list()' })).rejects.toMatchObject({ code: 'AUTHORIZATION' });
  expect(await readFile(join(dir, 'toolkit-runtime/THIRD_PARTY_NOTICES.md'), 'utf8')).toContain('QuickJS Javascript Engine');
  const options = { workspace, artifactDir: join(dir, 'evidence'), allowEffects: false, signal: new AbortController().signal, timeoutMs: 60_000 };
  // Exercise the bundled process adapter with no real CLI, Java, Python or org.
  const bin = join(dir, 'fixture tools');
  installFakeSf(bin, `
    const args = process.argv.slice(2).join(' ');
    if (args === '--version') console.log('fixture CLI');
    else if (args === 'plugins inspect @salesforce/plugin-code-analyzer --json') console.log('[{"version":"9.8.7"}]');
    else process.exitCode = 1;
  `);
  installFakeAnalyzerProbes(bin);
  const previousPath = process.env.PATH;
  try {
    process.env.PATH = bin;
    const doctor = await runtime.executeTool('code_analyzer', { action: 'doctor' }, options);
    expect(doctor.data.doctor).toMatchObject({
      sf: { ok: true, detail: 'fixture CLI' }, plugin: { ok: true, version: '9.8.7' },
      java: { ok: true, detail: 'Fixture Java 21' }, python: { ok: true, detail: 'Fixture Python fallback' }
    });
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  }
  await expect(sf_execute.execute({ code: 'return await sf.codeAnalyzer.doctor()' })).rejects.toMatchObject({ code: 'AUTHORIZATION' });
  for (const [name, input] of [
    ['sf_flow', { action: 'quality.rules', quality_profile: 'review' }], ['code_analyzer', { action: 'recipes' }],
    ['sf_metadata', { action: 'manifest', metadata: [{ type: 'ApexClass', fullName: 'Example' }] }],
    ['sf_lwc', { action: 'file.diagnose', file: 'broken.js' }],
    ['sf_soql', { action: 'lsp.status' }],
    ['agentscript_authoring', { verb: 'compile', mode: 'check', agent_file: 'Example.agent' }],
    ['agentscript_authoring', { verb: 'compile', mode: 'check', agent_file: 'Voice.agent' }],
    ['data360_discover', { action: 'actions.search', params: { query: 'segment', limit: 5 } }]
  ] as const) {
    const result = await runtime.executeTool(name, input, options);
    if (name === 'sf_lwc') expect(result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ provider: 'lwc-js', severity: 'error' })]));
    else expect(result.error, JSON.stringify(result)).toBeUndefined();
    if (name === 'sf_flow') expect(result.data.count).toBe(58);
    expect(result.execution?.runId).toBeTruthy();
    expect(await stat(result.execution.resultFile)).toBeTruthy();
    expect(await runtime.readResult(result.execution.resultFile, {})).toBeTruthy();
    const projected = runtime.toModelResult(result, { maxBytes: 24_000 }); expect(JSON.stringify(projected).length).toBeLessThan(25_000);
    if (name === 'sf_metadata') expect(await readFile(result.artifacts[0]?.path ?? result.data.manifest, 'utf8')).toContain('ApexClass');
  }
}, 120_000);
it('retries the fixed optional runtime after a missing asset is restored', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sf-loader-')); dirs.push(dir);
  const loader = await isolatedLoader(dir);
  await expect(loader()).rejects.toThrow(/missing/);
  await mkdir(join(dir, 'toolkit-runtime')); await writeFile(join(dir, 'toolkit-runtime/sdk.mjs'), 'export const marker = true;');
  expect(await loader()).toMatchObject({ marker: true });
});
