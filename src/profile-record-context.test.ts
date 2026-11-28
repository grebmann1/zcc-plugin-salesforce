import { describe, expect, it, vi } from 'vitest';
import { profileRecordProvider } from '../lib/profile-record-context.js';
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
