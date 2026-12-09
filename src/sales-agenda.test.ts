import { describe, expect, it, vi } from 'vitest';
import { readSalesAgenda } from '../lib/sales-agenda.js';
import type { SalesforceQueryResult, SalesforceSdk } from '../lib/sdk-contract.js';

const org = { orgId: '00D000000000001AAA', username: 'seller@example.test', alias: 'seller', instanceUrl: 'https://crm.example.test',
  kind: 'sandbox' as const, apiVersion: '62.0', connectedStatus: 'Connected', isDefault: false };
const week = { orgId: org.orgId, scope: 'mine', firstDay: '2026-03-06', start: Date.parse('2026-03-06T08:00:00Z'), end: Date.parse('2026-03-13T07:00:00Z') };
const event = { Id: '00U000000000001AAA', Subject: 'Discovery', StartDateTime: '2026-03-08T14:30:00Z' };
const close = { Id: '006000000000001AAA', Name: 'Renewal', CloseDate: '2026-03-09', Account: {Name: 'North'} };
const result = (records: Record<string, unknown>[], overrides: Partial<SalesforceQueryResult> = {}): SalesforceQueryResult =>
  ({ org, response: {status:200, text:'', json:{}}, records, done:true, ...overrides });
function setup() {
  const query = vi.fn<SalesforceSdk['query']>();
  const listOrgs = vi.fn(async () => [org]);
  return { query, listOrgs, read:(args: Record<string, unknown> = week) => readSalesAgenda(args, { query, listOrgs }) };
}

describe('Sales agenda', () => {
  it('queries the entire selected civil week through the selected user, including across DST', async () => {
    const { query, read } = setup();
    query.mockResolvedValueOnce(result([event, { ...event, Id:'00U000000000002AAA', IsAllDayEvent:true, ActivityDate:'2026-03-07', Subject:null },
      { ...event, Id:'wrong' }, { ...event, StartDateTime:'bad' }])).mockResolvedValueOnce(result([close]));
    const reply = await read();
    expect(query.mock.calls[0][0]).toContain('FROM Event USING SCOPE mine');
    expect(query.mock.calls[0][0]).toContain('StartDateTime < 2026-03-13T07:00:00.000Z AND (EndDateTime > 2026-03-06T08:00:00.000Z');
    expect(query.mock.calls[0][0]).toContain('ActivityDate >= 2026-03-06 AND ActivityDate < 2026-03-13');
    expect(query.mock.calls[1][0]).toContain('FROM Opportunity USING SCOPE mine WHERE IsClosed = false AND CloseDate >= 2026-03-06');
    expect(query.mock.calls.every(([soql,options]) => options?.alias === org.username && soql.endsWith('LIMIT 101'))).toBe(true);
    expect(reply).toMatchObject({ok:true,value:{events:{items:[{kind:'event',title:'Discovery'},{kind:'all-day',when:'2026-03-07',title:'Salesforce event'}]},closes:{items:[{kind:'close',account:'North'}]}}});
  });
  it('retains readable sources, bounds results and never mixes connections', async () => {
    const { query, read } = setup();
    query.mockRejectedValueOnce(Error('connection failed')).mockResolvedValueOnce(result(Array(101).fill(close)));
    const partial = await read({...week,scope:'all'});
    expect(query.mock.calls[0][0]).not.toContain('USING SCOPE');
    expect(partial).toMatchObject({ok:true,value:{events:{unavailable:true,items:[]},closes:{unavailable:false,more:true}}});
    if(partial.ok) expect(partial.value.closes.items).toHaveLength(100);
    query.mockResolvedValueOnce(result([],{response:{status:403,text:'',json:{}}})).mockResolvedValueOnce(result([], {done:false}));
    expect(await read()).toMatchObject({ok:true,value:{events:{unavailable:true},closes:{more:true}}});
    query.mockResolvedValueOnce(result([event],{org:{...org,username:'another-account'}})).mockResolvedValueOnce(result([close]));
    expect(await read()).toMatchObject({ok:false,error:expect.stringMatching(/different org/)});
  });
  it('rejects malformed and unbounded selections before querying', async () => {
    const {read,query} = setup();
    for(const patch of [{firstDay:'invalid'}, {firstDay:'2026-02-31'}, {start:'TODAY'}, {end:Infinity},
      {end:week.end+86_400_000}, {scope:'team'}, {orgId:'invalid'}, {section:'other'}, {section:'events'}]) {
      expect(await read({...week,...patch})).toMatchObject({ok:false});
    }
    expect(query).not.toHaveBeenCalled();
  });
  it('reads timed meetings with their end time or upcoming closes independently', async () => {
    const { query, read } = setup();
    query.mockResolvedValueOnce(result([{ ...event, EndDateTime: '2026-03-08T15:30:00Z' }]));
    expect(await read({ ...week, firstDay:'2026-03-08', start:Date.parse('2026-03-08T08:00:00Z'),
      end:Date.parse('2026-03-09T07:00:00Z'), section:'events' })).toMatchObject({
      ok:true, value:{events:{items:[{ until:'2026-03-08T15:30:00Z' }]},closes:{items:[]}},
    });
    expect(query).toHaveBeenCalledTimes(1);
    query.mockResolvedValueOnce(result([close]));
    expect(await read({ ...week, section:'closes' })).toMatchObject({
      ok:true, value:{events:{items:[]},closes:{items:[{ title:'Renewal' }]}},
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain('FROM Opportunity');
  });
});
