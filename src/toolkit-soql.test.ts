import { expect, it, vi } from 'vitest';
import { hostSoqlTransport } from '../lib/toolkit-soql.js';
import type { PublicOrgView } from '../lib/sdk-contract.js';

function fixture() {
  const org: PublicOrgView = { orgId: 'fixture', username: 'fixture@example.invalid', alias: 'fixture',
    apiVersion: '68.0', instanceUrl: 'https://example.invalid', kind: 'sandbox', isDefault: false };
  const request = vi.fn(async () => ({ org, response: { status: 200, json: { ok: true }, text: '' } }));
  const selected = vi.fn(async () => org);
  const current = vi.fn(async () => true);
  const controller = new AbortController();
  const open = hostSoqlTransport({request}, selected, current);
  const connect = () => open(org.username, controller.signal);
  return {org,request,current,controller,connect,open};
}
it('routes only version-matched reads through the same approved account', async () => {
  const f = fixture();
  const session = await f.connect();
  for (const path of ['/sobjects','/tooling/sobjects/Account/describe','/query?q=SELECT+Id+FROM+Account','/tooling/query/?explain=Id','/query/ABC-2000']) {
    const result = await session.request('/services/data/v68.0' + path, new AbortController().signal);
    expect(result).toEqual({status:200, body:{ok:true}});
    expect(f.request).toHaveBeenLastCalledWith(path.split('?')[0], expect.objectContaining({
      method:'GET', alias:'fixture', approvedTarget:{orgId:f.org.orgId,username:f.org.username}, apiVersion:'68.0',
      query:Object.fromEntries(new URLSearchParams(path.split('?')[1]))
    }));
  }
});
it('refuses changed accounts, unsafe paths, unrelated endpoints, duplicate arguments and cancellation', async () => {
  const f = fixture();
  await expect(f.open('other', f.controller.signal)).rejects.toThrow();
  const session = await f.connect();
  for (const path of ['https://example.invalid/query','/services/data/v67.0/sobjects',...[
    '/queryAll?q=Id','/sobjects/../limits','/limits','/query?q=foo&q=bar','/query?q=foo?bar',
    '/query?next=bad','/sobjects#other','/query/abc%2Fdef','/sobjects?x=1'
  ].map(p => '/services/data/v68.0'+p)])
    await expect(session.request(path, f.controller.signal)).rejects.toThrow();
  f.current.mockResolvedValueOnce(false);
  await expect(session.request('/services/data/v68.0/sobjects',f.controller.signal)).rejects.toThrow();
  await expect(session.request('/services/data/v68.0/sobjects',AbortSignal.abort())).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
  f.request.mockResolvedValueOnce({ org:{...f.org,orgId:'changed'},response:{status:200,json:{ok:true},text:''} });
  await expect(session.request('/services/data/v68.0/sobjects',f.controller.signal)).rejects.toThrow(/changed/);
  f.controller.abort();
  await expect(f.connect()).rejects.toThrow();
});
