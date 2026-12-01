import { describe, expect, it, vi } from 'vitest';
import { profileRecordProvider, resolveProfilePin } from '../lib/profile-record-context.js';
import type { registerSalesView } from '../lib/sales-view.js';
import type { registerSupportView } from '../lib/support-view.js';

const connection = '00D000000000001AAA.0123456789abcdefabcdef00';
const caseId = '500000000000001AAA';
const accountId = '001000000000001AAA';
const oppId = '006000000000001AAA';
const org = {id:'00D000000000001AAA',label:'desk',origin:'https://desk.example.test'};
function setup() {
  const sales = vi.fn<ReturnType<typeof registerSalesView>>();
  const support = vi.fn<ReturnType<typeof registerSupportView>>();
  return {sales,support,provider:profileRecordProvider(sales,support)};
}
describe('retained record references',()=>{
  it('reads the selected credential and only exposes the requested support subject and projected fields',async ()=>{
    const {support,sales,provider}=setup();
    expect(provider.search()).toEqual([]);
    support.mockResolvedValueOnce({ok:true,value:{org,record:{id:caseId} as any,description:'Replace battery',milestone:null}});
    const {context}=await provider.resolve('case~'+connection+'~'+caseId);
    expect(support).toHaveBeenCalledWith({orgId:connection,recordId:caseId});
    expect(context).toContain('Replace battery'); expect(sales).not.toHaveBeenCalled();
  });
  it('excludes unrelated CRM records and bounds related opportunity summaries',async ()=>{
    const {sales,provider}=setup();
    const brief={id:oppId,name:'Expansion',stage:'Review',amount:'50'};
    const snapshot={org,accounts:[{id:accountId,name:'Cedar'}],opportunities:Array(18).fill({...brief,private:'Not in the account summary'})} as any;
    sales.mockResolvedValue({ok:true,snapshot});
    const account=(await provider.resolve('account~'+connection+'~'+accountId)).context;
    const data=JSON.parse(account.split('\n')[1]);
    expect(data.openOpportunities).toHaveLength(16);
    expect(data.openOpportunities[0]).toEqual(brief);
    expect(sales).toHaveBeenCalledWith({orgId:connection,record:{object:'Account',id:accountId}});
    const deal=(await provider.resolve('opportunity~'+connection+'~'+oppId)).context;
    expect(deal).not.toContain('Cedar');
    expect(deal).toContain('Expansion');
  });
  it('rejects malformed and unbound requests and reports unavailable records',async ()=>{
    const {sales,support,provider}=setup();
    for(const key of ['case~'+org.id+'~'+caseId,'case~'+connection+'~bad','unknown~'+connection+'~'+caseId,'case~'+connection+'~'+caseId+'~extra']){
      await expect(provider.resolve(key)).rejects.toThrow();
    }
    expect(sales).not.toHaveBeenCalled();expect(support).not.toHaveBeenCalled();
    support.mockResolvedValueOnce({ok:false,error:'Unavailable connection'}).mockResolvedValueOnce({ok:true,value:{org,record:null,description:'',milestone:null}});
    sales.mockResolvedValueOnce({ok:false,error:'Denied'}).mockResolvedValueOnce({ok:true,snapshot:{org,accounts:[],opportunities:[],fetchedAt:0,truncated:false}});
    for(const kind of ['case','case','account','opportunity']) {
      await expect(provider.resolve(kind+'~'+connection+'~'+caseId)).rejects.toThrow();
    }
  });
});

describe('pinned CRM record titles', () => {
  const listing = {orgId:org.id, alias:'desk', username:'user@example.test', instanceUrl:org.origin, connectedStatus:'Connected', kind:'sandbox' as const, isDefault:false};
  const publicOrg = {...listing, apiVersion:'62.0'};
  const reply = (records: Array<Record<string,unknown>>, status=200) => ({org:publicOrg, records, response:{status,text:'',json:{}}});
  const setupPins = () => ({listOrgs:vi.fn(async()=>[listing]), query:vi.fn()});
  it('reads just a verified title for Account, Opportunity or Case', async () => {
    const sdk = setupPins();
    for (const [kind, object, column, title] of [
      ['case','Case','CaseNumber','0001056'], ['account','Account','Name','New customer'], ['opportunity','Opportunity','Name','Expansion'],
    ]) {
      sdk.query.mockResolvedValueOnce(reply([{Id:caseId,[column]:title}]));
      expect(await resolveProfilePin(sdk,{itemKey:[kind,org.id,caseId].join('~')})).toEqual({
        available:true,title:kind === 'case' ? 'Case '+title : title,
      });
      expect(sdk.query).toHaveBeenLastCalledWith(`SELECT Id, ${column} FROM ${object} WHERE Id = '${caseId}' LIMIT 1`,expect.objectContaining({alias:listing.username}));
    }
    sdk.query.mockResolvedValueOnce(reply([{Id:caseId,Name:''}]));
    expect(await resolveProfilePin(sdk,{itemKey:'account~'+org.id+'~'+caseId})).toEqual({available:true});
  });
  it('distinguishes removed records, malformed keys and transient server or identity failures', async () => {
    const sdk=setupPins();
    for (const itemKey of [undefined, 'x'.repeat(161), 'case~bad~'+caseId, 'case~'+org.id+'~bad','workflow~'+org.id+'~'+caseId,'case~'+org.id+'~'+caseId+'~extra']) {
      expect(await resolveProfilePin(sdk,{itemKey})).toEqual({available:false});
    }
    expect(sdk.listOrgs).not.toHaveBeenCalled();
    const itemKey='account~'+org.id+'~'+accountId;
    sdk.query.mockResolvedValueOnce(reply([])).mockResolvedValueOnce(reply([],503)).mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({...reply([]),org:{...publicOrg,username:'other@example.test'}});
    expect(await resolveProfilePin(sdk,{itemKey})).toEqual({available:false});
    for (let i=0;i<3;i++) expect(await resolveProfilePin(sdk,{itemKey})).toEqual({});
  });
});
