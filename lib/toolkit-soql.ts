import type { PublicOrgView, SalesforceSdk } from './sdk-contract.js';

/**
 * The Zana host owns CLI authentication. The sandbox only receives the public
 * identity and this read transport, never a Salesforce token or a generic URL.
 */
export function hostSoqlTransport(
  sdk: Pick<SalesforceSdk, 'request'>,
  selected: () => Promise<PublicOrgView> | undefined,
  current: () => Promise<boolean>
) {
  return async (targetOrg: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    const org = await selected();
    if (!org?.orgId || !org.username || !org.alias || org.username !== targetOrg ||
        !/^\d+\.\d+$/.test(org.apiVersion) || !await current()) {
      throw Error('The approved SOQL target is unavailable.');
    }
    const { alias, username, orgId, apiVersion, instanceUrl } = org;
    const prefix = '/services/data/v' + apiVersion;
    return {
      alias, username, orgId, apiVersion, instanceUrl,
      async request(resource: string, requestSignal: AbortSignal) {
        const abort = AbortSignal.any([signal, requestSignal]);
        abort.throwIfAborted();
        const [full, params] = resource.split('?');
        const path = full.slice(prefix.length);
        const schema = /^\/(?:tooling\/)?sobjects(?:\/[A-Za-z0-9_]+\/describe)?\/?$/.test(path);
        const cursor = /^\/(?:tooling\/)?query\/[A-Za-z0-9_-]+$/.test(path);
        const query = /^\/(?:tooling\/)?query\/?$/.test(path);
        const entries = [...new URLSearchParams(params)];
        const allowed = query ? entries.length === 1 && ['q', 'explain'].includes(entries[0][0]) && !!entries[0][1]
          : (schema || cursor) && params === undefined;
        if (!full.startsWith(prefix + '/') || resource.includes('#') || resource.split('?').length > 2 || !allowed || !await current())
          throw Error('SOQL read is outside the active project or approved routes.');
        abort.throwIfAborted();
        const { org: actual, response } = await sdk.request(path, {
          method: 'GET', alias, apiVersion, approvedTarget: { orgId, username },
          query: Object.fromEntries(entries), signal: abort
        });
        abort.throwIfAborted();
        if (actual.orgId !== orgId || actual.username !== username || !await current())
          throw Error('The approved SOQL target changed during the read.');
        return { status: response.status, body: response.json };
      }
    };
  };
}
