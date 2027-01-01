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
  const org = { alias: 'example', orgId: 'fixture-id', username: 'fixture@example.invalid', kind: 'sandbox', instanceUrl: 'https://example.invalid', apiVersion: '68.0' };
  const connect = vi.fn(async () => ({ ...org }));
  const request = vi.fn(async (path: string) => {
    const body = path === '/sobjects' ? {sobjects:[{name:'Account',queryable:true}]}
      : path === '/tooling/sobjects' ? {sobjects:[]}
      : path === '/sobjects/Account/describe' ? {name:'Account',queryable:true,fields:[{name:'Id',type:'id',filterable:true,groupable:true}],childRelationships:[]}
      : path === '/query/' ? {records:[{Id:'fixture-only'}],totalSize:1,done:true} : {plans:[]};
    return {org:{...org},response:{status:200,json:body,text:''}};
  });
  const confirm = vi.fn(async () => ({ approved: true }));
  const provider = vi.fn(async () => 'both' as 'both'|'builtin');
  const resolve = vi.fn(async () => ({...scope}));
  const executionWorkspace = vi.fn(async () => child);
  const adapter = new SalesforceToolkitAdapter({
    provider, scope: resolve, codeScope: resolve, executionWorkspace,
    sdk: { connect, confirm, request } as unknown as SalesforceSdk, loadRuntime: async () => real
  });
  cleanups.push(() => adapter.dispose());
  const run = (code: string, signal?: AbortSignal) => adapter.executeCode({code}, {...ctx, signal});
  return { adapter, run, scope, org, provider, connect, confirm, request, executionWorkspace, resolve };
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

it('asks separately for each exact private preview and only creates approved local XML', async () => {
  const f = await fixture();
  const { readFile, writeFile, symlink, readdir } = await import('node:fs/promises');
  const file = join(f.scope.workspace, 'review.xml');
  const input = {code:'return [{type:"ApexClass", fullName:"Demo"}]', saveManifest:'review.xml'};
  const create = () => f.adapter.executeCode(input,ctx);
  expect(await f.adapter.executeCode(input,{projectId:'p'})).toMatchObject({code:'refused'});
  for (const bad of [{saveManifest:'../outside.xml'}, {saveManifest:42}, {code:'return []'}, {code:'return [{type:"ApexClass",fullName:"*",extra:true}]'}, {allowEffects:true}])
    expect(await f.adapter.executeCode({...input,...bad},ctx)).toMatchObject({code:'INPUT'});
  expect(f.confirm).not.toHaveBeenCalled();
  f.confirm.mockResolvedValueOnce({approved:false});
  expect(await create()).toMatchObject({code:'refused'});
  expect(await readdir(f.scope.workspace)).not.toContain('review.xml');
  expect(await create()).toMatchObject({ok:true,manifest:'review.xml',count:1});
  expect(f.confirm).toHaveBeenCalledTimes(2);
  const [decision, thread] = f.confirm.mock.calls[1] as any;
  expect(thread).toBe('t');
  expect(decision.kind).toBe('org.write');
  const preview=JSON.parse(decision.preview);
  expect(preview.destination).toBe(file);
  expect(preview.xml).toContain('<members>Demo</members>');
  expect(await readFile(file,'utf8')).toBe(preview.xml);
  expect(await create()).toMatchObject({code:'INPUT'});
  await symlink(file,join(f.scope.workspace,'link.xml'));
  expect(await f.adapter.executeCode({...input,saveManifest:'link.xml'},ctx)).toMatchObject({code:'INPUT'});
  f.confirm.mockImplementationOnce(async () => {await writeFile(join(f.scope.workspace,'race.xml'),'mine'); return {approved:true};});
  expect(await f.adapter.executeCode({...input,saveManifest:'race.xml'},ctx)).toMatchObject({code:'INPUT'});
  expect(await readFile(join(f.scope.workspace,'race.xml'),'utf8')).toBe('mine');
  f.confirm.mockImplementationOnce(async () => {f.scope.orgAlias='elsewhere';return {approved:true};});
  expect(await f.adapter.executeCode({...input,saveManifest:'changed.xml'},ctx)).toMatchObject({code:'scope_mismatch'});
  expect(await readdir(f.scope.workspace)).not.toContain('changed.xml');
  expect(f.connect).not.toHaveBeenCalled();
});
it('executes the packaged SDK query with the host session, binds evidence to that org and denies replay elsewhere', async () => {
  const f = await fixture();
  const result = await f.run(`
    const response = await sf.soql.query.run({query:'SELECT Id FROM Account LIMIT 1'});
    if (!response.ok) return { error:response.error?.code };
    return { rows:response.data.result.sample_rows.length, id:response.execution.runId };
  `);
  expect(result).toEqual({rows:1,id:expect.any(String)});
  expect(f.request).toHaveBeenCalledWith('/query/',expect.objectContaining({
    alias:'example',method:'GET',approvedTarget:{orgId:f.org.orgId,username:f.org.username}
  }));
  const read = () => f.adapter.read(result.id,ctx,{pointer:'/data/result/sample_rows/0/Id'});
  expect((await read()).data.value).toBe('fixture-only');
  f.org.orgId = 'different';
  expect(await read()).toMatchObject({code:'scope_mismatch'});
});

const liveQuery = 'const r=await sf.soql.query.run({query:"SELECT Id FROM Account LIMIT 1"});return {ok:r.ok,count:r.data.result.sample_rows.length,id:r.execution.runId}';
it('caches only schema across programs, still authorizes every call and records independent evidence', async () => {
  const f = await fixture();
  const first = await f.run(liveQuery);
  expect(first).toMatchObject({ok:true,count:1});
  expect(f.request.mock.calls.map(([p]) => p).sort()).toEqual(['/query/', '/sobjects', '/sobjects/Account/describe', '/tooling/sobjects']);
  f.request.mockClear();
  const second = await f.run(liveQuery);
  expect(second).toMatchObject({ok:true,count:1});
  expect(second.id).not.toBe(first.id);
  expect(f.request.mock.calls.map(([p]) => p)).toEqual(['/query/']);
  expect(f.confirm).toHaveBeenCalledTimes(2);
  f.confirm.mockResolvedValueOnce({approved:false});
  await expect(f.run(liveQuery)).resolves.toMatchObject({code:'AUTHORIZATION'});
  expect(f.request).toHaveBeenCalledTimes(1);
  f.adapter.clearMetadata();
  await f.run(liveQuery);
  expect(f.request).toHaveBeenCalledTimes(5);
});

it('separates registered projects even at the same physical root and drops changed identities', async () => {
  const f = await fixture();
  await f.run(liveQuery);
  f.request.mockClear();
  f.scope.projectId = 'other';
  expect(await f.adapter.executeCode({code:liveQuery}, {...ctx,projectId:'other'})).toMatchObject({ok:true});
  expect(f.request).toHaveBeenCalledTimes(4);
  f.scope.projectId = 'p';
  await f.run(liveQuery);
  expect(f.request).toHaveBeenCalledTimes(8);
  f.org.username='another@example.invalid';
  await f.run(liveQuery);
  expect(f.request).toHaveBeenCalledTimes(12);
  f.confirm.mockImplementationOnce(async () => { f.org.instanceUrl='https://other.invalid'; return {approved:true}; });
  await expect(f.run(liveQuery)).resolves.toMatchObject({code:'AUTHORIZATION'});
  expect(f.request).toHaveBeenCalledTimes(12);
  await f.run(liveQuery);
  expect(f.request).toHaveBeenCalledTimes(16);
});

it('invalidates warm reads on cancellation and refuses guest cache overrides', async () => {
  const f = await fixture();
  await f.run(liveQuery);
  f.adapter.cancelActive();
  f.request.mockClear();
  expect(await f.run(liveQuery)).toMatchObject({ok:true});
  expect(f.request).toHaveBeenCalledTimes(4);
  expect(await f.adapter.executeCode({code:liveQuery,soqlMetadataCache:{}},ctx)).toMatchObject({code:'INPUT'});
  expect(f.request).toHaveBeenCalledTimes(4);
});
