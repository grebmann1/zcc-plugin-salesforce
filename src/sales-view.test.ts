import { describe, expect, it, vi } from 'vitest';
import type { SalesforceSdk, SalesforceQueryResult } from '../lib/sdk-contract.js';
import { isSalesId, registerSalesView } from '../lib/sales-view.js';

const orgId = '00D000000000001AAA';
const otherId = '00D000000000002AAA';
const accountId = '001000000000001AAA';
const dealId = '006000000000001AAA';
const listed = {
  orgId, alias: 'demo', username: 'seller@example.test', kind: 'sandbox' as const,
  instanceUrl: 'https://demo.example.test', connectedStatus: 'Connected', isDefault: false,
};
const org = { ...listed, apiVersion: '62.0' };
const result = (records: Array<Record<string, unknown>>, overrides: Partial<SalesforceQueryResult> = {}): SalesforceQueryResult => ({
  org, response: { status: 200, text: '', json: {} }, records, done: true, totalSize: records.length, ...overrides,
});

function setup(query = vi.fn<SalesforceSdk['query']>()) {
  const handlers = new Map<string, (args?: unknown) => unknown>();
  registerSalesView((name, handler) => handlers.set(name, handler), {
    listOrgs: async () => [listed, { ...listed, orgId: otherId, connectedStatus: 'Expired' }],
    query,
  }, () => 100);
  return { query, call: (name: string, args?: unknown) => handlers.get(name)!(args) };
}

describe('Sales records RPC', () => {
  it('lists only connected orgs and refuses malformed or disconnected ids before querying', async () => {
    const { call, query } = setup();
    expect(await call('sales.orgs')).toEqual([{ id: expect.stringMatching(/^00D.*\.[a-f0-9]{24}$/), label: 'demo' }]);
    for (const id of [null, 'x', '00D... OR Name', otherId]) {
      expect(await call('sales.snapshot', { orgId: id })).toMatchObject({ ok: false });
    }
    expect(query).not.toHaveBeenCalled();
    expect(isSalesId(orgId.slice(0, 15))).toBe(true);
  });

  it('uses fixed bounded reads with the chosen org and projects only public fields', async () => {
    const query = vi.fn<SalesforceSdk['query']>()
      .mockResolvedValueOnce(result([{ Id: accountId, Name: 'Account', Industry: 'Energy', Private: 'ignored' }, { Id: 'wrong' }], { done: false }))
      .mockResolvedValueOnce(result([{
        Id: dealId, Name: 'Deal', AccountId: accountId, Account: { Name: 'Account' }, StageName: 'Proposal',
        Amount: 42, Owner: { Name: 'Owner' }, CloseDate: '2026-12-01', NextStep: '  Send brief  ',
        LastActivityDate: 'bad date', Probability: 50, Private: 'ignored',
      }]));
    const { call } = setup(query);
    const reply = await call('sales.snapshot', { orgId, query: 'DELETE FROM Account' });
    expect(reply).toEqual({
      ok: true, snapshot: {
        org: { id: orgId, connectionId:expect.stringMatching(/^00D.*\./), label: 'demo', origin: 'https://demo.example.test' },
        accounts: [{ id: accountId, name: 'Account', industry: 'Energy', type: '' }],
        opportunities: [{
          id: dealId, name: 'Deal', accountId, accountName: 'Account', stage: 'Proposal', amount: '42',
          owner: 'Owner', closeDate: '2026-12-01', nextStep: 'Send brief', lastActivity: '', probability: 50,
        }],
        fetchedAt: 100, truncated: true,
      },
    });
    expect(query).toHaveBeenNthCalledWith(1, expect.stringMatching(/^SELECT .* FROM Account .* LIMIT 150$/), expect.objectContaining({ alias: listed.username }));
    expect(query).toHaveBeenNthCalledWith(2, expect.stringMatching(/FROM Opportunity USING SCOPE mine WHERE IsClosed = false.*LIMIT 150$/), expect.objectContaining({ alias: listed.username }));
  });

  it('scopes both list queries to the selected owner before LIMIT and can include all visible records', async () => {
    const {query, call} = setup(vi.fn<SalesforceSdk['query']>().mockResolvedValue(result([])));
    expect(await call('sales.snapshot', {orgId})).toMatchObject({ok:true,snapshot:{accounts:[],opportunities:[]}});
    expect(query.mock.calls[0][0]).toContain('FROM Account USING SCOPE mine ORDER BY');
    expect(query.mock.calls[1][0]).toContain('FROM Opportunity USING SCOPE mine WHERE');
    await call('sales.snapshot', {orgId,scope:'all'});
    expect(query.mock.calls[2][0]).toContain('FROM Account ORDER BY');
    expect(query.mock.calls[3][0]).toContain('FROM Opportunity WHERE');
    expect(await call('sales.snapshot', {orgId,scope:'other'})).toMatchObject({ok:false});
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('reads pinned subjects outside the initial list using their validated IDs', async () => {
    const {query, call} = setup(vi.fn<SalesforceSdk['query']>().mockResolvedValue(result([])));
    expect(await call('sales.snapshot', {orgId, record:{object:'Opportunity',id:dealId}})).toMatchObject({ok:true});
    expect(query.mock.calls[1][0]).toContain("FROM Opportunity WHERE Id = '" + dealId + "' LIMIT 1");
    expect(await call('sales.snapshot', {orgId, record:{object:'Account',id:accountId}})).toMatchObject({ok:true});
    expect(query.mock.calls[2][0]).toContain("FROM Account WHERE Id = '" + accountId + "' LIMIT 1");
    expect(query.mock.calls[3][0]).toContain("AND AccountId = '" + accountId + "'");
    expect(await call('sales.snapshot', {orgId, record:{object:'Opportunity',id:"' OR Name='bad"}})).toMatchObject({ok:false});
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('disambiguates Salesforce users with the same org ID, preserving pins when an alias changes', async () => {
    const handlers = new Map<string, (input: unknown) => unknown>();
    const sales = { ...listed, alias: 'sales', username: 'sales@example.test' };
    const service = { listOrgs: vi.fn(async () => [listed, sales]), query: vi.fn<SalesforceSdk['query']>().mockResolvedValue(result([])) };
    registerSalesView((name, handler) => handlers.set(name, handler), service);
    const connections = await handlers.get('sales.orgs')!(undefined) as Array<{id:string;label:string}>;
    expect(connections[0].id).not.toEqual(connections[1].id);
    expect(connections[1].id).toMatch(/^00D[\w]+\.[0-9a-f]{24}$/);
    expect(await handlers.get('sales.snapshot')!({orgId})).toMatchObject({ ok: false, error: expect.stringContaining('Multiple users') });
    expect(service.query).not.toHaveBeenCalled();
    service.listOrgs.mockResolvedValue([{ ...sales, alias:'new-name' }]);
    service.query.mockResolvedValue(result([], { org: {...org,username:sales.username} }));
    expect(await handlers.get('sales.snapshot')!({orgId:connections[1].id})).toMatchObject({ ok:true, snapshot:{ org:{ id:orgId, connectionId:connections[1].id } } });
    expect(service.query).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({alias:sales.username}));
    const oldForm = orgId.slice(0,15) + '.' + connections[1].id.split('.')[1];
    expect(await handlers.get('sales.snapshot')!({orgId:oldForm})).toMatchObject({ok:true});
    expect(await handlers.get('sales.snapshot')!({orgId:connections[0].id})).toMatchObject({ok:false});
  });

  it('fails closed when a request returns a different org, a failed response, or an unsafe origin', async () => {
    for (const wrong of [
      result([], { org: { ...org, orgId: otherId } }),
      result([], { org: { ...org, username: 'other@example.test' } }),
      result([], { response: { status: 403, text: '', json: {} } }),
      result([], { org: { ...org, instanceUrl: 'http://demo.example.test' } }),
    ]) {
      const { call } = setup(vi.fn<SalesforceSdk['query']>().mockResolvedValueOnce(wrong).mockResolvedValueOnce(result([])));
      expect(await call('sales.snapshot', { orgId })).toMatchObject({ ok: false });
    }
  });
});
