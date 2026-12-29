import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { SalesforceToolkitAdapter } from '../lib/toolkit-adapter.js';
import type { SalesforceSdk } from '../lib/sdk-contract.js';
import * as real from 'sf-agentic-tools';

const ctx = { projectId: 'p', threadId: 't' };
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => { for (const fn of cleanups.splice(0).reverse()) await fn(); });
async function fixture() {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'sf-code-')));
  cleanups.push(() => rm(workspace, { recursive: true, force: true }));
  const child = join(workspace, 'agentforce-drafts');
  const bundle = join(child, 'force-app/main/default/lwc/tile');
  await mkdir(bundle, { recursive: true });
  await writeFile(join(bundle, 'tile.js'), 'export default class Tile {}');
  await writeFile(join(child, 'sfdx-project.json'), '{"packageDirectories":[{"path":"force-app","default":true}]}');
  const scope = { ...ctx, workspace, orgAlias: 'example' };
  const org = { alias: 'example', orgId: 'fixture-id', username: 'fixture@example.invalid', kind: 'sandbox' };
  const connect = vi.fn(async () => ({ ...org }));
  const confirm = vi.fn(async () => ({ approved: true }));
  const provider = vi.fn(async () => 'both' as 'both'|'builtin');
  const resolve = vi.fn(async () => ({...scope}));
  const executionWorkspace = vi.fn(async () => child);
  const adapter = new SalesforceToolkitAdapter({
    provider, scope: resolve, codeScope: resolve, executionWorkspace,
    sdk: { connect, confirm } as unknown as SalesforceSdk, loadRuntime: async () => real
  });
  cleanups.push(() => adapter.dispose());
  const run = (code: string, signal?: AbortSignal) => adapter.executeCode({code}, {...ctx, signal});
  return { adapter, run, scope, org, provider, connect, confirm, executionWorkspace, resolve };
}
it('discovers without credentials and projects scoped evidence before guest code can rename it', async () => {
  const f = await fixture();
  const search = (query: string) => f.adapter.search({ query, limit: 1 },ctx);
  expect((await search('sf.soql.schema.describe')).matches[0].permissions.access).toBe('policy');
  expect((await search('sf.metadata.deploy.start')).matches[0].permissions.access).toBe('exact-grant-required');
  const result = await f.run(`
    const r = await sf.lwc.component.list({limit:1});
    return { name: r.data.components[0].name, id: r.execution.runId, path: r.execution.resultFile ?? null, password: 'hidden' }
  `);
  expect(result).toEqual({name:'tile',id:expect.any(String),path:null,password:'[redacted]'});
  expect(f.connect).not.toHaveBeenCalled();
  expect(f.confirm).toHaveBeenCalledWith(expect.objectContaining({summary:expect.stringContaining('sf_lwc')}), 't');
  const read = (pointer: string) => f.adapter.read(result.id, ctx, {pointer});
  expect((await read('/data/components/0/name')).data.value).toBe('tile');
  for (const pointer of ['', '/execution', '/data']) {
    const page = await read(pointer);
    expect(page.execution).toEqual({runId:result.id});
    expect(JSON.stringify(page)).not.toMatch(/runFile|resultFile|fullResultFile|zcc-salesforce-tools-/);
  }
  for (const pointer of ['/execution/resultFile','/data/accessToken']) expect(await read(pointer)).toMatchObject({code:'refused'});
  f.scope.projectId = 'other';
  expect(await read('/data')).toMatchObject({code:'scope_mismatch'});
});
it('rejects unapproved or widened inputs before accessing the org or writing files', async () => {
  const f = await fixture();
  for (const call of [
    'sf.soql.query.run({query:"SELECT Id FROM Account LIMIT 1 ALL ROWS"})',
    'sf.soql.query.run({query:"SELECT Id FROM Account",max_rows:26})',
    'sf.soql.schema.describe({object:"Account",target_org:"someone"})',
    'sf.lwc.component.list({package_dir:"elsewhere"})',
    'sf.metadata.manifest.write({metadata:[{type:"ApexClass",fullName:"Foo"}],output_path:"out.xml"})'
  ]) expect(await f.run('return await '+call)).toMatchObject({code:'AUTHORIZATION'});
  f.scope.orgAlias = '';
  expect(await f.run('return await sf.soql.schema.describe({object:"Account"})')).toMatchObject({code:'AUTHORIZATION'});
  expect(f.connect).not.toHaveBeenCalled();
  expect(f.confirm).not.toHaveBeenCalled();
  expect(await f.adapter.executeCode({code:'return 1',allowEffects:true},ctx)).toMatchObject({code:'INPUT'});
  expect(await f.run('return "é".repeat(12000)')).toMatchObject({code:'output_limit'});
  expect(await f.run('return 1')).toBe(1);
});
it('pins the host username, checks refusal and rejects changed org identities before any live dispatch', async () => {
  const f = await fixture();
  const code = 'return await sf.soql.schema.describe({object:"Account"})';
  f.confirm.mockResolvedValueOnce({approved:false});
  expect(await f.run(code)).toMatchObject({code:'AUTHORIZATION'});
  expect(f.confirm).toHaveBeenCalledWith(expect.objectContaining({orgId:f.org.orgId,preview:expect.stringContaining(f.org.username)}),'t');
  f.confirm.mockImplementationOnce(async () => { f.org.orgId='changed'; return {approved:true}; });
  expect(await f.run(code)).toMatchObject({code:'AUTHORIZATION'});
  f.confirm.mockImplementationOnce(async () => { f.scope.orgAlias='changed'; return {approved:true}; });
  expect(await f.run(code)).toMatchObject({code:'AUTHORIZATION'});
});
it('fails closed when the project moves, its DX root changes, or the provider is disabled', async () => {
  const f = await fixture();
  f.executionWorkspace.mockResolvedValueOnce('/');
  const result = await f.adapter.search({query:'sf.lwc.component.list',limit:1},ctx);
  expect(result.matches[0].permissions.access).toBe('exact-grant-required');
  f.confirm.mockImplementationOnce(async () => { f.executionWorkspace.mockResolvedValue(f.scope.workspace); return {approved:true}; });
  expect(await f.run('return await sf.lwc.component.list()')).toMatchObject({code:'AUTHORIZATION'});
  f.provider.mockResolvedValue('builtin');
  expect(await f.run('return 42')).toMatchObject({code:'provider_disabled'});
  expect(await f.adapter.search({query:'help'},ctx)).toMatchObject({code:'provider_disabled'});
});
it('shares the four-operation limit, propagates cancellation and recovers', async () => {
  const f = await fixture();
  const pause = Promise.withResolvers<{approved:boolean}>();
  f.confirm.mockImplementation(() => pause.promise);
  const busy = Array.from({length:4}, () => f.run('return await sf.flow.quality.rules()'));
  try {
    await vi.waitFor(() => expect(f.confirm).toHaveBeenCalledTimes(4),{timeout:8000});
    expect(await f.run('return 1')).toMatchObject({code:'busy'});
    expect(await f.adapter.invoke('sf_flow',{action:'quality.rules'},ctx)).toMatchObject({code:'busy'});
    f.adapter.cancelActive();
    for (const item of await Promise.all(busy)) expect(item).toMatchObject({code:'interrupted'});
  } finally { pause.resolve({approved:false}); }
  expect(await f.run('return 42')).toBe(42);
  expect(await f.run('return 42', AbortSignal.abort())).toMatchObject({code:'interrupted'});
});
