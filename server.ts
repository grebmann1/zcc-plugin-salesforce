import type { ZccPluginApi } from '@zana-ai/zcc-plugin-sdk/server';
import { withSession } from './lib/session.js';
import { createNodeDeps } from './lib/node-deps.js';
import { createSalesforcePlugin } from './lib/plugin.js';

export default async function plugin(zcc: ZccPluginApi): Promise<void> {
  const deps = createNodeDeps();
  await createSalesforcePlugin(zcc, { ...deps, execSf: withSession(zcc, deps.execSf) });
}
