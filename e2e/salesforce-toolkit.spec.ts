import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, readdirSync, realpathSync } from 'node:fs';
import { installFakeSf } from './fixtures/fake-sf.js';
import { join, delimiter, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectPicklistValue } from './fixtures/picklist.js';
import { test as base, expect } from './fixtures/app.js';
import { AGENT_SCRIPT_EXAMPLES } from '../plugins/salesforce/lib/agent-script-model.js';

const test = base.extend({
  launchEnv: async ({ home }, use) => {
    const source = process.env.ZCC_E2E_APP_ROOT ?? fileURLToPath(new URL('../', import.meta.url));
    const bundle = join(home, 'runtime-plugins'); mkdirSync(bundle);
    // Keep normal boot providers; Salesforce itself is a compiled release tree.
    for (const id of ['provider-codex', 'provider-claude-code', 'provider-acp', 'provider-pi']) cpSync(join(source, 'plugins', id), join(bundle, id), { recursive: true, filter: p => !p.split(sep).includes('node_modules') });
    if (!process.env.SALESFORCE_PLUGIN_RUNTIME) throw Error('Run via npm run test:electron');
    cpSync(process.env.SALESFORCE_PLUGIN_RUNTIME, join(bundle, 'salesforce'), { recursive: true });
    expect(existsSync(join(bundle, 'salesforce/server.ts'))).toBe(false);
    expect(existsSync(join(bundle, 'salesforce/node_modules'))).toBe(false);
    expect(existsSync(join(bundle, 'salesforce/toolkit-runtime/sdk.mjs'))).toBe(true);
    const project = join(home, 'dx'); mkdirSync(project);
    writeFileSync(join(project, 'sfdx-project.json'), '{"packageDirectories":[],"sourceApiVersion":"63.0"}');
    writeFileSync(join(project, 'broken.js'), 'import { LightningElement } from "lwc"; export default class Bad extends LightningElement { render( }');
    writeFileSync(join(project, 'Example.agent'), AGENT_SCRIPT_EXAMPLES[0].source);
    const bin = join(home, 'bin'); mkdirSync(bin);
    writeFileSync(join(home, 'sf-mode'), 'success');
    // The toolkit filters custom environment variables before spawning commands.
    // Resolve fixture control files beside this fake CLI instead.
    installFakeSf(bin, `
const fs = require('node:fs');
const args = process.argv.slice(2);
const { join, dirname } = require('node:path');
const fixtureHome = dirname(FAKE_SF_BIN);
fs.appendFileSync(join(fixtureHome, 'sf-toolkit-trace.jsonl'), JSON.stringify({ args, cwd:process.cwd(), home:process.env.HOME }) + '\\n');
const mode = fs.readFileSync(join(fixtureHome, 'sf-mode'), 'utf8');
if(args[0] === 'org' && args[1] === 'list' && fs.existsSync(join(fixtureHome,'approval-orgs'))) {
  console.log(JSON.stringify({ status:0, result:{ sandboxes:[
    { alias:'dev-a', username:'a@example.test', orgId:'00Dxx0000000001', isSandbox:true, connectedStatus:'Connected' },
    { alias:'dev-b', username:'b@example.test', orgId:'00Dxx0000000002', isSandbox:true, connectedStatus:'Connected' }
  ] } }));
} else if(args[0] === 'plugins') {
  if(args[2] !== '@salesforce/plugin-code-analyzer') { console.error('Short plugin names require an unavailable npm registry'); process.exitCode=1; }
  else if(mode === 'failure') { console.error('Fixture plugin missing'); process.exitCode=1; }
  else if(mode === 'timeout') setTimeout(()=>console.log('too late'),20000);
  else console.log(JSON.stringify([{ padding:'Realistic plugin metadata '.repeat(1600), version:'9.8.7-tail' }]));
} else if(args[0] === '--version') console.log('@salesforce/cli/2.fixture');
else console.log(JSON.stringify({ status:0, result:{ nonScratchOrgs:[] } }));
`, { mode: 0o700 });
    writeFileSync(join(bin, 'java'), `#!${process.execPath}\nconsole.error('Fixture Java 21');`, { mode: 0o700 });
    writeFileSync(join(bin, 'python3'), `#!${process.execPath}\nprocess.exitCode=1;`, { mode: 0o700 });
    writeFileSync(join(bin, 'python'), `#!${process.execPath}\nconsole.log('Fixture Python fallback');`, { mode: 0o700 });
    await use({ ZCC_FAKE_PROVIDER: '1', ZCC_BUNDLED_PLUGINS_DIR: bundle, ZCC_MANAGED_DEV_BUILTIN_PLUGIN_HOT_RELOAD:'0', NODE_PATH:'', PATH:`${bin}${delimiter}${process.env.PATH ?? ''}` });
  }
});
test.use({ e2e:true, initialConfig:{ sponsorPromptDismissed:true } });
test.setTimeout(240_000);
test('Salesforce toolkit: Code Mode discovers and chains scoped reads through the packaged plugin', async ({ app, home }) => {
  const project = join(home, 'dx');
  writeFileSync(join(project, 'sfdx-project.json'), JSON.stringify({
    packageDirectories: [{ path: 'force-app', default: true }], sourceApiVersion: '67.0'
  }));
  for (const name of ['firstTile', 'secondTile']) {
    const bundle = join(project, 'force-app/main/default/lwc', name);
    mkdirSync(bundle, { recursive: true });
    writeFileSync(join(bundle, name + '.js'), `import { LightningElement } from 'lwc';
export default class Tile extends LightningElement {}`);
  }
  const projectId = await app.window.evaluate(async path => {
    const result = await window.cc.projects.add(path);
    if (!result.ok) throw Error(result.message);
    return result.value.id;
  }, project);
  const cli = join(process.env.ZCC_HOST_REPO!, 'packages/cli/dist/bin/zcc');
  const invoke = async (name: 'sf_search' | 'sf_execute', input: unknown, expectedExit = 0) => {
    const { stdout, exit } = await promisify(execFile)(
      process.execPath, [cli, 'sf', 'tool', name, '--input', JSON.stringify(input)], {
        cwd: project, timeout: 45000,
        env: {
          ...process.env, HOME: home, ZCC_DATA_DIR: join(home, '.zcc'),
          ZCC_SERVER_URL: new URL(app.window.url()).origin,
          ZCC_SESSION_ID: undefined, ZCC_SESSION_TOKEN: undefined,
          ZCC_THREAD_ID: undefined, BB_THREAD_ID: undefined,
          ZCC_PROJECT_ID: projectId, BB_PROJECT_ID: undefined
        }
      }
    ).then(({ stdout }) => ({ stdout, exit: 0 }), error => {
      if (error.code !== 1 || !error.stdout) throw error;
      return { stdout: error.stdout, exit: error.code };
    });
    expect(exit, stdout).toBe(expectedExit);
    return JSON.parse(stdout);
  };
  expect(await invoke('sf_execute', { code: `
    const result = await sf.flow.quality.rules({quality_profile: 'review'});
    return { count: result.data.count, distinct: new Set(result.data.rules.map(rule => rule.id)).size };
  ` })).toEqual({ count: 58, distinct: 58 });
  const match = await invoke('sf_search', { query: 'sf.lwc.component.inspect', limit: 1 });
  expect(match.matches).toMatchObject([{ method: 'sf.lwc.component.inspect', permissions: { access: 'policy' } }]);
  const result = await invoke('sf_execute', { code: `
    const first = await sf.lwc.component.list({limit: 1});
    if (!first.ok) return { error: first.error };
    const next = await sf.lwc.component.list({limit: 1, offset: first.data.nextOffset});
    const name: string = next.data.components[0].name;
    const inspect = await sf.lwc.component.inspect({component: name});
    return { count: first.data.components.length, total: first.data.total, name: inspect.data.inspection.bundle.name, execution: inspect.execution };
  ` });
  expect(result).toEqual({ count: 1, total: 2, name: 'secondTile', execution: { runId: expect.any(String) } });
  const read = (pointer: string) => app.window.evaluate(({ projectId, runId, pointer }) =>
    window.cc.pluginApps.callRpc('salesforce', 'toolkit.run', {
      projectId, action: 'result.read', runId, pointer
    }), { projectId, runId: result.execution.runId, pointer });
  const evidence = await read('/data/inspection/bundle/name');
  expect(evidence).toMatchObject({ ok: true, data: { value: 'secondTile' } });
  expect(evidence).toHaveProperty('execution', result.execution);
  expect(evidence).not.toHaveProperty('output.fullResultFile');
  expect(await read('/execution/resultFile')).toMatchObject({ ok: false, code: 'refused' });
  const denied = await invoke('sf_execute', {
    code: `return await sf.metadata.manifest.write({metadata: [{type: 'ApexClass', fullName: 'Test'}], output_path: 'manifest.xml'})`
  }, 1);
  expect(denied).toMatchObject({ ok: false, code: 'AUTHORIZATION' });
  expect(existsSync(join(project, 'manifest.xml'))).toBe(false);
  expect(await invoke('sf_execute', { code: 'return 42', allowEffects: true }, 1)).toMatchObject({ ok: false, code: 'INPUT' });
  expect(await invoke('sf_execute', { code: 'return 42' })).toBe(42);
});

test('Salesforce toolkit: compiled SDK, realistic CLI capture, isolated context and removable providers', async ({ app, home }) => {
  const win = app.window;
  expect(await win.evaluate(() => window.cc.extensions.install({ kind:'bundled', id:'salesforce' }))).toMatchObject({ ok:true });
  const trust = win.getByRole('button', { name:'Install with full trust' }); if(await trust.isVisible().catch(()=>false)) await trust.click();
  await expect.poll(()=>win.evaluate(async () => (await window.cc.pluginApps.list()).find(p=>p.id==='salesforce')?.status), { timeout:30_000 }).toMatch(/running|needs-configuration/);
  const projectId = await win.evaluate(async path => { const r=await window.cc.projects.add(path); if(!r.ok) throw Error(r.message); return r.value.id; },join(home,'dx'));
  const invoke = (tool:string,input:unknown) => win.evaluate(({ projectId,tool,input }) => window.cc.pluginApps.callRpc('salesforce','toolkit.run',{ projectId,action:'call',tool,input }), { projectId,tool,input }) as Promise<any>;
  const catalog:any = await win.evaluate(()=>window.cc.pluginApps.callRpc('salesforce','toolkit.run',{ action:'list' }));
  expect(catalog.version).toBe('0.3.2');
  expect(catalog.tools).toHaveLength(21);
  const soql = await invoke('sf_soql', { action: 'lsp.status' });
  expect(soql, JSON.stringify(soql)).toMatchObject({ ok: true });
  expect(soql.data.observations).toContainEqual({
    label: 'Official LSP', value: '@salesforce/soql-language-server Validator active'
  });
  const flow = await invoke('sf_flow',{ action:'quality.rules' }); expect(flow,JSON.stringify(flow)).toMatchObject({ ok:true, execution:{ runId:expect.any(String) } });
  expect(Object.keys(flow.execution)).toEqual(['runId']);
  const evidence:any = await win.evaluate(({ projectId,runId })=>window.cc.pluginApps.callRpc('salesforce','toolkit.run',{ projectId,action:'result.read',runId }),{ projectId,runId:flow.execution.runId }); expect(evidence,JSON.stringify(evidence)).not.toMatchObject({ ok:false });
  const manifest = await invoke('sf_metadata',{ action:'manifest',metadata:[{ type:'ApexClass',fullName:'Example' }] }); expect(manifest,JSON.stringify(manifest)).toMatchObject({ ok:true }); expect(manifest.data.xml).toContain('ApexClass');
  const lwc = await invoke('sf_lwc',{ action:'file.diagnose',file:'broken.js' }); expect(lwc,JSON.stringify(lwc)).toMatchObject({ tool:'sf_lwc' }); expect(lwc.diagnostics.length).toBeGreaterThan(0);
  const agent = await invoke('agentscript_authoring',{ verb:'compile',mode:'check',agent_file:'Example.agent' }); expect(agent,JSON.stringify(agent)).toMatchObject({ ok:true,data:{ clean:true,compiled_via:'local' } });
  const doctor = await invoke('code_analyzer',{ action:'doctor' }); expect(doctor,JSON.stringify(doctor)).toMatchObject({ ok:true }); expect(doctor.data.doctor.plugin.version).toBe('9.8.7-tail'); expect(doctor.data.doctor.python.detail).toMatch(/Python/);
  const trace = readFileSync(join(home,'sf-toolkit-trace.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line)); expect(trace.find(r=>r.args[0]==='plugins')).toMatchObject({ args:['plugins','inspect','@salesforce/plugin-code-analyzer','--json'], cwd:realpathSync(join(home,'dx')), home });
  expect(await invoke('sf_lwc',{ action:'file.diagnose',file:'../outside.html' })).toMatchObject({ ok:false });
  expect(await invoke('sf_soql',{ action:'query.run',target_org:'other' })).toMatchObject({ ok:false });
  expect(await invoke('sf_flow',{ action:'fix.apply',file:'broken.js' })).toMatchObject({ code:'refused' });
  writeFileSync(join(home,'sf-mode'),'failure'); const failed = await invoke('code_analyzer',{ action:'doctor' }); expect(failed.data.doctor.plugin).toMatchObject({ ok:false, detail:expect.stringContaining('Fixture plugin missing') });
  writeFileSync(join(home,'sf-mode'),'timeout'); const timed = await invoke('code_analyzer',{ action:'doctor' }); expect(timed.ok).toBe(false);
  writeFileSync(join(home,'sf-mode'),'success');
  // Drive the host's generated settings UI, then prove stale calls stop.
  await win.getByTestId('nav-extensions').click(); await win.getByTestId('extensions-nav-installed').click(); await win.getByRole('button', { name:'Salesforce plugin details' }).click();
  await win.getByRole('region', { name: 'Installed plugin' }).getByRole('link', { name: 'Settings →' }).click();
  await expect(win).toHaveURL(/\/settings\/plugins\/salesforce$/);
  await win.getByRole('button', { name: 'Configuration', exact: true }).click();
  const selector = win.getByRole('button', { name:'Agent tool provider', exact:true }); await expect(selector).toBeVisible();
  const probeCount = () => readFileSync(join(home,'sf-toolkit-trace.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line)).filter(r=>r.args[0]==='plugins').length;
  const before = probeCount(); writeFileSync(join(home,'sf-mode'),'timeout');
  const active = invoke('code_analyzer',{ action:'doctor' });
  await expect.poll(probeCount).toBeGreaterThan(before);
  await selectPicklistValue(selector, 'builtin'); expect(await active).toMatchObject({ code:'interrupted' });
  writeFileSync(join(home,'sf-mode'),'success');
  await expect.poll(()=>win.evaluate(()=>window.cc.pluginApps.getSettings('salesforce'))).toMatchObject({ values:{ toolProvider:'builtin' } });
  expect(await invoke('sf_flow',{ action:'quality.rules' })).toMatchObject({ code:'provider_disabled' });
  await selectPicklistValue(selector, 'toolkit'); expect(await invoke('sf_flow',{ action:'quality.rules' })).toMatchObject({ ok:true });
  await selectPicklistValue(selector, 'both');
  expect(await win.evaluate(()=>window.cc.pluginApps.reload('salesforce'))).toMatchObject({ ok:true });
  await expect.poll(()=>invoke('sf_flow',{ action:'quality.rules' })).toMatchObject({ ok:true });
  expect(await win.evaluate(({ projectId,runId })=>window.cc.pluginApps.callRpc('salesforce','toolkit.run',{ projectId,action:'result.read',runId }),{ projectId,runId:flow.execution.runId })).toMatchObject({ code:'scope_mismatch' });
  const files = readdirSync(join(home,'runtime-plugins/salesforce')); expect(files).not.toContain('lib'); expect(files).not.toContain('node_modules');
});

test('Salesforce approval policies stay with the selected org', async ({ app, home }, testInfo) => {
  const win = app.window;
  writeFileSync(join(home, 'approval-orgs'), 'enabled');
  const policies = async (threadId?: string, args = ['list']) => {
    const cli = join(process.env.ZCC_HOST_REPO!, 'packages/cli/dist/bin/zcc');
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [cli, 'sf', 'guardrails', ...args, '--json'],
      {
        cwd: home,
        timeout: 30000,
        env: {
          ...process.env,
          HOME: home,
          ZCC_DATA_DIR: join(home, '.zcc'),
          ZCC_SERVER_URL: new URL(win.url()).origin,
          ZCC_SESSION_ID: undefined,
          ZCC_SESSION_TOKEN: undefined,
          ZCC_THREAD_ID: threadId,
          BB_THREAD_ID: undefined,
          ZCC_PROJECT_ID: undefined,
          BB_PROJECT_ID: undefined
        }
      }
    );
    return JSON.parse(stdout);
  };
  await win.evaluate(() => window.cc.pluginApps.callRpc('salesforce', 'orgs', { refresh: true }));
  await win.getByTestId('nav-extensions').click();
  await win.getByTestId('extensions-nav-installed').click();
  await win.getByRole('button', { name: 'Salesforce plugin details' }).click();
  await win
    .getByRole('region', { name: 'Installed plugin' })
    .getByRole('link', { name: 'Settings →' })
    .click();
  await expect(win).toHaveURL(/\/settings\/plugins\/salesforce$/);
  const org = win.getByRole('button', { name: 'Approval org', exact: true });
  const policy = win.getByRole('button', { name: 'Approval policy', exact: true });
  await expect(org).toContainText('dev-a');
  const panel = win.locator('.sf-approvals');
  await expect(panel.getByText('Follows each Zana thread')).toBeVisible();
  await expect(panel.getByText('Full Access').locator('..')).toContainText('YOLO');
  if (process.env.ZCC_E2E_SCREENSHOTS) {
    await win.setViewportSize({ width: 1420, height: 1100 });
    await panel.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
    await win.screenshot({ path: testInfo.outputPath('approvals-auto.png'), animations: 'disabled' });
  }
  await selectPicklistValue(policy, 'block');
  await expect(win.getByText('Policy saved. Previous approvals cleared.')).toBeVisible();
  await expect(panel.getByText('Manual override')).toBeVisible();
  await expect(panel.getByText('SOQL exports').locator('..')).toContainText('Blocked');
  await panel.evaluate(el => { el.style.width = '310px'; });
  await expect.poll(() => panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  if (process.env.ZCC_E2E_SCREENSHOTS) {
    const theme = await win.evaluate(() => {
      const previous = document.documentElement.dataset.theme;
      document.documentElement.dataset.theme = 'light';
      return previous;
    });
    await panel.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
    await win.screenshot({ path: testInfo.outputPath('approvals-narrow.png'), animations: 'disabled' });
    await win.evaluate(previous => {
      if (previous) document.documentElement.dataset.theme = previous;
      else delete document.documentElement.dataset.theme;
    }, theme);
  }
  await panel.evaluate(el => { el.style.removeProperty('width'); });
  await selectPicklistValue(org, '00Dxx0000000002');
  await expect(policy).toContainText('Follow Zana');
  await selectPicklistValue(policy, 'standard');
  await expect(policy).toContainText('Standard');
  await selectPicklistValue(org, '00Dxx0000000001');
  await expect(policy).toContainText('Block changes and exports');
  expect(await policies()).toMatchObject([
    { alias: 'dev-a', mode: 'block', source: 'manual' },
    { alias: 'dev-b', mode: 'standard', source: 'manual' }
  ]);
  await win.getByRole('button', { name: 'Forget approvals for this org' }).click();
  await expect(win.getByText('Approvals cleared for this org.')).toBeVisible();
  await selectPicklistValue(policy, 'yolo');
  await expect(policy).toContainText('YOLO');
  await panel.getByRole('button', {name:'Restore Follow Zana'}).click();
  await expect(policy).toContainText('Follow Zana');
  await selectPicklistValue(org, '00Dxx0000000002');
  await expect(policy).toContainText('Standard');
  expect(await policies()).toMatchObject([
    { alias: 'dev-a', mode: 'inherit', source: 'fallback' },
    { alias: 'dev-b', mode: 'standard', source: 'manual' }
  ]);
  const threadId = await win.evaluate(
    async (path) => {
      const project = await window.cc.projects.add(path);
      if (!project.ok) throw Error(project.message);
      const response = await fetch('/api/v1/threads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          projectId: project.value.id,
          providerId: 'fake',
          model: 'fake-model',
          permissionMode: 'full',
          input: 'Salesforce approvals fixture'
        })
      });
      if (!response.ok) throw Error('Unable to start fake provider');
      const json = await response.json();
      return (json.thread ?? json.value).id as string;
    },
    join(home, 'dx')
  );
  expect(await policies(threadId)).toMatchObject([
    { alias: 'dev-a', source: 'thread', runMode: 'full', effectiveMode: 'yolo' },
    { alias: 'dev-b', source: 'manual', effectiveMode: 'standard' }
  ]);
  await win.evaluate((id) => {
    history.pushState({}, '', '/threads/' + id);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, threadId);
  await expect(win.getByTestId('thread-detail')).toBeVisible();
  const save = policies(threadId, ['set', 'block', '--org', 'dev-a']).catch(() => null);
  await win
    .getByTestId('salesforce-guardrail')
    .getByRole('button', { name: 'Save policy' })
    .click({ timeout: 15000 });
  expect(await save).toMatchObject({ alias: 'dev-a', source: 'manual', effectiveMode: 'block' });
  const reset = policies(threadId, ['reset', '--org', 'dev-a']).catch(() => null);
  await win
    .getByTestId('salesforce-guardrail')
    .getByRole('button', { name: 'Save policy' })
    .click({ timeout: 15000 });
  expect(await reset).toMatchObject({ alias: 'dev-a', source: 'thread', effectiveMode: 'yolo' });
});
