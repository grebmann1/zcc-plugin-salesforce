import type { ZccPluginApi } from '@zana-ai/zcc-plugin-sdk/server';
import type { SalesforceDeps } from './lib/types.js';

type SessionHost = {
  experimental_client(): { call(method: string, input: unknown, options: { hostId: string; timeoutMs: number }): Promise<unknown> };
};
type Result = { code: number; stdout: string; stderr: string };

function sessionClient(zcc: ZccPluginApi) {
  // Reuse the bridge handle for this activation. Resolve the primary machine
  // per request in case it changes while the plugin is running.
  let client: ReturnType<SessionHost['experimental_client']> | undefined;
  return async (request: object): Promise<Result> => {
    // An implicit target is ambiguous when SSH machines are connected.
    // Never take a machine ID from a caller or pick the first online host.
    try {
      const primary = await zcc.sdk.system.defaultHost();
      if (primary?.id) {
        client ??= (zcc.host as unknown as SessionHost).experimental_client();
        const result = await client.call('salesforceSession', request, { hostId: primary.id, timeoutMs: 30000 }) as Result;
        if (Number.isInteger(result?.code) && typeof result.stdout === 'string' && typeof result.stderr === 'string') return result;
      }
    } catch { /* A failed host call can be indeterminate. Never replay it. */ }
    return { code: 1, stdout: '', stderr: 'The Salesforce CLI service on the primary machine is unavailable. Check the machine and plugin installation.' };
  };
}

export function withSession(zcc: ZccPluginApi, direct: SalesforceDeps['execSf'], platform = process.platform): SalesforceDeps['execSf'] {
  if (platform !== 'darwin') return direct;
  const session = sessionClient(zcc);
  return async (args, opts) => {
    if (opts?.cwd || opts?.signal || opts?.timeoutMs !== undefined) return direct(args, opts);
    if (args.length === 3 && args.join(' ') === 'org list --json') return session({ operation: 'list' });
    if (args.length === 5 && args.slice(0, 4).join(' ') === 'org display --json --target-org') {
      return session({ operation: 'display', alias: args[4] });
    }
    if (args.length === 6 && args.slice(0, 5).join(' ') === 'org auth show-access-token --json --target-org') {
      return session({ operation: 'access', alias: args[5] });
    }
    return direct(args, opts);
  };
}
