import { describe, expect, it, vi } from 'vitest';
import type { SalesforceQueryResult } from '../lib/sdk-contract.js';
import { registerSupportView } from '../lib/support-view.js';

const orgId = '00D000000000001AAA';
const caseId = '500000000000001AAA';
const queueId = '00G000000000001AAA';
const listed = {
  orgId, alias: 'desk', username: 'supporter@example.test', instanceUrl: 'https://desk.example.test',
  connectedStatus: 'Connected', kind: 'sandbox' as const, isDefault: false,
};
const row = { Id: caseId, Subject: 'Router offline', CaseNumber: '100', Account: { Name: 'Cedar' }, Owner: { Name: 'Lee' }, IsEscalated: true, Description: 'Power LED off' };
const result = (records: Record<string, unknown>[], overrides: Partial<SalesforceQueryResult> = {}): SalesforceQueryResult => ({
  org: { ...listed, apiVersion: '62.0' }, response: { status: 200, json: {}, text: '' }, done: true, totalSize: records.length, records, ...overrides,
});
const unsupported = result([], { response: { status: 400, json: [{errorCode: 'INVALID_TYPE'}], text: '' } });
function setup(...responses: SalesforceQueryResult[]) {
  const query = vi.fn(async () => responses.shift() ?? result([]));
  const handlers = new Map<string, (args: unknown) => unknown>();
  registerSupportView((name, fn) => handlers.set(name, fn), { listOrgs: async () => [listed], query });
  return { query, call: (name: string, args: object = {}) => handlers.get('support.' + name)!({ orgId, ...args }) };
}

describe('Support record queries', () => {
  it('lists only case queues and requests an extra case for an honest bound', async () => {
    const { call, query } = setup(result([{ Id: queueId, Name: 'Triage' }, { Id: 'bad' }]), result([...Array(151)].map(() => row)));
    expect(await call('queues')).toMatchObject({ ok: true, value: { queues: [{ id: queueId, name: 'Triage' }], available: true } });
    const list = await call('cases') as any;
    expect(list.value.more).toBe(true);
    expect(list.value.cases).toHaveLength(150);
    expect(list.value.cases[0]).toMatchObject({ id: caseId, account: 'Cedar', owner: 'Lee', escalated: true });
    expect(list.value.cases[0]).not.toHaveProperty('Description');
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('USING SCOPE mine WHERE IsClosed = false'), expect.objectContaining({ alias: listed.username }));
  });

  it('builds filters from known values and refuses invalid records, disconnected orgs and arbitrary filters', async () => {
    const { call, query } = setup();
    for (const filter of ['all', 'escalated', queueId]) expect(await call('cases', {filter})).toMatchObject({ ok: true });
    expect(query.mock.calls.map(call => call[0])).toEqual([
      expect.not.stringContaining('USING SCOPE'), expect.stringContaining("(IsEscalated = true OR Status = 'Escalated')"), expect.stringContaining("OwnerId = '" + queueId + "'"),
    ]);
    const prev = query.mock.calls.length;
    for (const [method, args] of [['cases', {filter: "x'"}], ['case', { recordId: queueId }], ['case', {orgId: '00D000000000002AAA'}], ['case', {orgId: ':'}]] as const) {
      expect(await call(method,args)).toMatchObject({ok: false});
    }
    expect(query).toHaveBeenCalledTimes(prev);
  });

  it('reads a pinned case and the real next milestone, including optional feature and deleted record states', async () => {
    const {call} = setup(result([row]), result([{ TargetDate: '2026-11-29T12:00:00Z', MilestoneType: { Name: 'First Response' } }]),
      result([row]), unsupported, result([]));
    expect(await call('case',{recordId:caseId})).toMatchObject({ value: { description: 'Power LED off', milestone: {label: 'First Response',due:'2026-11-29T12:00:00Z'} } });
    expect(await call('case',{recordId:caseId})).toMatchObject({ value: { record: {id:caseId}, milestone: null } });
    expect(await call('case',{recordId:caseId})).toMatchObject({ value: { record: null, milestone: null } });
  });

  it('preserves case detail for legacy 15-character IDs and unavailable milestone service',async () => {
    const {call} = setup(result([{...row, IsEscalated:false, Status:'Escalated'}]), result([], {response:{status:500,json:{},text:''}}));
    expect(await call('case',{recordId:caseId.slice(0,15)})).toMatchObject({ value: {record:{id:caseId,escalated:true}, milestone:null} });
  });

  it('maps only published article fields and distinguishes missing capability, failed read, and wrong org',async () => {
    const {call} = setup(result([{Id: 'ka0000000000001AAA', Title:'Reconnect', Summary:'Turn it on', Private:'hidden'},{Id:'bad'}]),
      unsupported, unsupported, result([], {response:{status:500,json:{},text:''}}), result([], {org:{...listed, orgId:'different', apiVersion:'62'}}));
    expect(await call('knowledge')).toMatchObject({ value: { articles: [{id:'ka0000000000001AAA',title:'Reconnect',summary:'Turn it on'}], available:true } });
    expect(await call('knowledge')).toMatchObject({ value: {available:false} });
    expect(await call('queues')).toMatchObject({ value: {available:false} });
    expect(await call('knowledge')).toMatchObject({ok:false, error:'Could not read published knowledge articles.'});
    expect(await call('queues')).toMatchObject({ok:false,error:expect.stringContaining('different org')});
  });
});
