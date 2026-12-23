import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createFakePluginHost } from '@zana-ai/zcc-plugin-sdk/testing';
import { createNodeDeps } from '../lib/node-deps.js';
import { createSalesforcePlugin } from '../lib/plugin.js';
import { AGENT_SCRIPT_EXAMPLES } from '../lib/agent-script-model.js';
import { ACTION_FLOW_XML } from './action-fixtures.js';

const imports = vi.hoisted(() => ({ flow: vi.fn(), lsp: vi.fn() }));
vi.mock('../lib/flow-visualizer.js', async original => {
  imports.flow();
  return original<typeof import('../lib/flow-visualizer.js')>();
});
vi.mock('../lib/agent-script-lsp.js', async original => {
  imports.lsp();
  return original<typeof import('../lib/agent-script-lsp.js')>();
});

it('loads editor libraries only when a validated action needs them, once per plugin instance', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sf-lazy-actions-'));
  const { zcc, harness } = createFakePluginHost({
    pluginId: 'salesforce', listProjects: async () => [{ id: 'p', name: 'Fixture', path: root }]
  });
  const execSf = vi.fn(async () => { throw Error('No CLI needed for local actions'); });
  try {
    mkdirSync(join(root, 'flows'));
    writeFileSync(join(root, 'flows', 'CheckReturn.flow-meta.xml'), ACTION_FLOW_XML);
    await createSalesforcePlugin(zcc, { ...createNodeDeps(), execSf });
    expect(execSf).not.toHaveBeenCalled();
    harness.setSettings({ defaultOrg: 'dev' });
    expect(imports.flow).not.toHaveBeenCalled();
    expect(imports.lsp).not.toHaveBeenCalled();

    const flow = { projectId: 'p', target: 'flow://CheckReturn', origin: 'project' };
    await expect(harness.callRpc('agentActions.source', { ...flow, projectId: 'unregistered', visualize: true }))
      .resolves.toMatchObject({ ok: false });
    await expect(harness.callRpc('agentActions.source', flow)).resolves.toMatchObject({ ok: true, data: { status: 'ready' } });
    expect(imports.flow).not.toHaveBeenCalled();
    for (let n = 0; n < 2; n++) {
      await expect(harness.callRpc('agentActions.source', { ...flow, visualize: true })).resolves.toMatchObject({
        ok: true, data: { visualization: { fileName: 'CheckReturn.flow-meta.xml' } }
      });
    }
    expect(imports.flow).toHaveBeenCalledOnce();
    expect(imports.lsp).not.toHaveBeenCalled();

    for (const query of ['symbols', 'diagnostics']) {
      await expect(harness.callRpc('agentScript.query', {
        projectId: 'p', source: AGENT_SCRIPT_EXAMPLES[0]!.source, dialect: 'agentforce', query
      })).resolves.toMatchObject({ ok: true, result: { query } });
    }
    expect(imports.lsp).toHaveBeenCalledOnce();
  } finally {
    await harness.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});

it('uses the scoped org snapshot without rereading shared settings or resolving a CLI fallback', async () => {
  const { zcc, harness } = createFakePluginHost({ pluginId: 'salesforce' });
  const define = zcc.settings.define.bind(zcc.settings);
  const read = vi.fn();
  vi.spyOn(zcc.settings, 'define').mockImplementation(descriptors => {
    const settings = define(descriptors);
    return {
      ...settings,
      get: async () => { read(); return settings.get(); }
    };
  });
  const execSf = vi.fn(async () => { throw Error('No shared target configured'); });
  try {
    await createSalesforcePlugin(zcc, { ...createNodeDeps(), execSf });
    const configure = harness.agentConfigurers[0]!;
    expect(await configure({})).toEqual({});
    expect(read).toHaveBeenCalledTimes(2);
    expect(execSf).not.toHaveBeenCalled();
  } finally {
    await harness.dispose();
  }
});
