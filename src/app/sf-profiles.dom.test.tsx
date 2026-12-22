// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choosePicklistValue, selectPicklistOption } from '../test/picklist.js';
import { SalesWorkMode, SalesWorkModeSidebar } from './SalesWorkMode.js';
import { SupportWorkMode, SupportWorkModeSidebar } from './SupportWorkMode.js';
import { ProfileOrgPicker } from './ProfileOrgPicker.js';
import { listProfileConnections, resetProfileCache } from './profile-data.js';
import { supportDestinationPath, supportRoute } from './support-mode-model.js';
import { salesDestinationPath, salesRoute, salesRouteDestination } from './sales-mode-model.js';

const {rpc, nav} = vi.hoisted(() => ({
  rpc:vi.fn(), nav:{toPluginPanel:vi.fn(),setPanelScope:vi.fn(),setPageContext:vi.fn(),recordConversations:vi.fn(),pinTab:vi.fn(),openPanelAgent:vi.fn(),toCompose:vi.fn()},
}));
vi.mock('@zana-ai/zcc-plugin-sdk/app', () => ({ callPluginRpc:rpc,useZccNavigate:()=>nav }));
const org = {id:'00D000000000001AAA',label:'desk',origin:'https://example.test'};
const account = { id:'001000000000001AAA',name:'Redwood',industry:'Health',type:'Customer' };
const deal = { id:'006000000000001AAA',name:'Expansion',accountId:account.id,accountName:account.name,stage:'Proposal',amount:'$45',closeDate:'2026-01-01', nextStep:'',probability:50,lastActivity:'2026-01-01',owner:'Lee' };
const issue = { id:'500000000000001AAA',number:'00100',subject:'Router offline',priority:'High',status:'New',account:'Redwood',owner:'Lee',updated:'2026-01-02',origin:'Web' };
const group = { id:'00G000000000001AAA',name:'Routing' };
const viewProfile = {id:'personal',connectionId:org.id,showContext:true,setConnection:vi.fn()};
const props = {pluginId:'salesforce',viewProfile};
const go = (panel:string,path:string) => expect(nav.toPluginPanel).toHaveBeenCalledWith(panel,{subPath:path});
const click = (name:string|RegExp, scope = screen) => fireEvent.click(scope.getByRole('button',{name}));
beforeEach(() => {
  vi.resetAllMocks();
  nav.pinTab.mockReturnValue(true);
  nav.recordConversations.mockResolvedValue([]);
  nav.openPanelAgent.mockReturnValue(true);
  rpc.mockImplementation(async (_plugin:string,method:string) => {
    if (method === 'sales.orgs') return [org];
    if (method === 'sales.snapshot') return {ok:true,snapshot:{org,accounts:[account],opportunities:[deal],fetchedAt:100}};
    const data:Record<string,unknown> = {
      'support.cases':{org,cases:[issue],more:false}, 'support.queues':{queues:[group],available:true},
      'support.case':{org,record:issue,description:'Power LED is off.',milestone:{label:'First Response',due:'2026-11-29T13:30:00Z'}},
      'support.knowledge':{org,available:true,articles:[{id:issue.id,title:'Restore power',summary:'Check outlet'}]},
    };
    return {ok:true,value:data[method]};
  });
});
afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); resetProfileCache(); });

describe('Salesforce profile surfaces', () => {
  it('filters orgs by keyboard and switches between connections to the same org', () => {
    const west = { id: org.id + '.west', label: 'West sales' };
    const east = { id: org.id + '.east', label: 'East service' };
    const change = vi.fn();
    const ui = render(<ProfileOrgPicker orgs={[west, east]} connectionId={west.id} onChange={change} />);
    const trigger = screen.getByRole('button', { name: 'Salesforce org' });
    expect(trigger.textContent).toContain(west.label);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const search = screen.getByRole('textbox', { name: 'Search orgs…' });
    fireEvent.change(search, { target: { value: 'service' } });
    expect(screen.getAllByRole('option').map(row => row.textContent)).toEqual([east.label]);
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(change).toHaveBeenCalledWith(east.id);
    ui.rerender(<ProfileOrgPicker orgs={[west, east]} connectionId={east.id} onChange={change} />);
    expect(trigger.textContent).toContain(east.label);
    choosePicklistValue(trigger, '');
    expect(change).toHaveBeenLastCalledWith(undefined);
  });

  it('lets a borrowed account or case section open its org picker without a saved connection', () => {
    const openPage = vi.fn();
    const unbound = { ...props, viewProfile: { ...viewProfile, connectionId: undefined }, openPage, subPath: '' };
    render(<><SupportWorkModeSidebar {...unbound}/><SalesWorkModeSidebar {...unbound}/></>);
    click('Choose a Support org');
    expect(openPage).toHaveBeenLastCalledWith('queue');
    click('Choose a Sales org');
    expect(openPage).toHaveBeenLastCalledWith('accounts');
  });

  it('opens real case rows, switches queues, searches customer/number and refreshes', async () => {
    render(<SupportWorkMode {...props} subPath={'queue~'+org.id}/>);
    fireEvent.click(await screen.findByRole('button', { name: 'Router offline' }));
    go('support','case~'+org.id+'~'+issue.id);
    await selectPicklistOption(screen.getByRole('button', { name: 'Case queue' }), group.name);
    go('support','queue~'+org.id+'~'+group.id);
    fireEvent.change(screen.getByLabelText('Search cases'),{target:{value:'missing'}});
    expect(screen.getByText('No cases match your search.')).toBeTruthy();
    choosePicklistValue(screen.getByRole('button', { name: 'Salesforce org' }), '');
    expect(viewProfile.setConnection).toHaveBeenCalledWith(undefined);
    click('Refresh');
    await waitFor(()=>expect(rpc.mock.calls.filter(call=>call[1]==='support.cases')).toHaveLength(2));
  });

  it('keeps escalations first and preserves case identity when searching the queue', async () => {
    const escalated = {...issue,id:'500000000000002AAA',number:'00101',subject:'Service interrupted',escalated:true};
    const ordinary = {...issue,account:'',priority:'',status:''};
    rpc.mockImplementation(async (_plugin, method) => method === 'sales.orgs' ? [org] :
      {ok:true,value:method === 'support.queues' ? {queues:[]} : {org,cases:[ordinary,escalated],more:true}});
    render(<SupportWorkMode {...props} subPath={'queue~'+org.id+'~all'}/>);
    const urgent = await screen.findByRole('button',{name:'Service interrupted',description:/00101.*Redwood.*High priority.*New/});
    const canvas = screen.getByRole('region', { name: 'Support canvas' });
    const queue = within(within(canvas).getByRole('region', { name: 'Case queue' }));
    expect(queue.getAllByRole('heading',{level:2}).map(h=>h.textContent)).toEqual(['Cases','Escalated 1','Other open cases 1']);
    expect(within(canvas).getByRole('region', { name: 'Google Calendar' })).toBeTruthy();
    expect(screen.getByText(/Most recent 150/)).toBeTruthy();
    fireEvent.click(urgent);go('support','case~'+org.id+'~'+escalated.id);
    fireEvent.change(screen.getByLabelText('Search cases'),{target:{value:'offline'}});
    expect(screen.getByRole('heading',{name:'Open cases 1'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Service interrupted'})).toBeNull();
  });

  it('distinguishes an empty escalation list from an empty assigned queue',async()=>{
    rpc.mockImplementation(async (_plugin,method)=>method === 'sales.orgs' ? [org] :
      {ok:true,value:method === 'support.queues' ? {queues:[]} : {org,cases:[],more:false}});
    const ui=render(<SupportWorkMode {...props} subPath={'escalations~'+org.id}/>);
    await screen.findByText('No open escalations.');
    ui.rerender(<SupportWorkMode {...props} subPath={'queue~'+org.id}/>);
    await screen.findByText('No open cases in this queue.');
  });

  it('opens a scoped reply or escalation, pins a case and updates context visibility', async () => {
    const path='case~'+org.id+'~'+issue.id;
    const ui=render(<SupportWorkMode {...props} subPath={path}/>);
    await screen.findByRole('heading',{name:'Router offline'});
    expect(screen.getByRole('complementary',{name:'Case context'})).toBeTruthy();
    expect(screen.getByText('First Response')).toBeTruthy();
    expect(nav.setPanelScope).toHaveBeenCalledWith({id:path});
    click('Pin tab'); expect(nav.pinTab).toHaveBeenCalledWith({itemKey:path,title:'Case 00100',icon:'Headset'});
    expect(nav.setPageContext).toHaveBeenCalledWith({resourceId:path,view:path,title:expect.stringContaining(issue.subject),mention:{providerId:'crm-record',itemId:path}});
    click('Draft reply');
    expect(nav.openPanelAgent).toHaveBeenCalledWith({title:'Case 00100',draft:{view:path,prompt:expect.stringContaining('Draft a reply')}});
    nav.openPanelAgent.mockReturnValue(false);
    click('Prepare escalation'); expect(nav.toCompose).toHaveBeenCalledWith({initialPrompt:expect.stringContaining('escalation brief'),focusPrompt:true});
    click('New thread'); click('My queue'); go('support','queue~'+org.id);
    ui.rerender(<SupportWorkMode {...props} subPath={path} viewProfile={{...viewProfile,showContext:false}}/>);
    expect(screen.queryByLabelText('Case context')).toBeNull();
    ui.unmount(); expect(nav.setPanelScope).toHaveBeenCalledWith(null);
  });

  it('navigates sidebar queues and supports search across knowledge article summaries', async () => {
    const openPage=vi.fn();
    const inactive = render(<SupportWorkModeSidebar {...props} active={false} subPath={'queue~'+org.id} openPage={openPage}/>);
    expect(inactive.getByRole('button', { name: 'Assigned to me' }).hasAttribute('aria-current')).toBe(false);
    inactive.unmount();
    const sidebar=render(<SupportWorkModeSidebar {...props} subPath={'escalations~'+org.id} openPage={openPage}/>);
    await screen.findByRole('button',{name:'Routing'}); click('All open cases'); expect(openPage).toHaveBeenCalledWith('queue~'+org.id+'~all');
    click('Routing'); expect(openPage).toHaveBeenCalledWith('queue~'+org.id+'~'+group.id);
    expect(screen.queryByRole('button',{name:'Knowledge'})).toBeNull();
    sidebar.unmount();
    render(<SupportWorkMode {...props} subPath={'knowledge~'+org.id}/>);
    expect((await screen.findByRole('link',{name:/Restore power/})).getAttribute('href')).toBe(org.origin+'/'+issue.id);
    fireEvent.change(screen.getByLabelText('Search articles'),{target:{value:'no match'}});
    expect(screen.getByText('No articles match your search.')).toBeTruthy();
  });

  it('explores sales attention, pipeline filters, account records, scoped drafts, and profile context', async () => {
    const ui=render(<SalesWorkMode {...props} subPath={'today~'+org.id}/>);
    await screen.findByRole('button',{name:/Missing a next step/}); click(/Missing a next step/); go('sales','pipeline~'+org.id+'~missing');
    click(/Expansion/); go('sales','opportunity~'+org.id+'~'+deal.id);
    ui.rerender(<SalesWorkMode {...props} subPath={'pipeline~'+org.id}/>);
    await screen.findByLabelText('Search pipeline');
    fireEvent.change(screen.getByLabelText('Search pipeline'),{target:{value:'none'}});
    expect(screen.getByText('No opportunities match this view.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search pipeline'),{target:{value:'redwood'}});
    choosePicklistValue(screen.getByRole('button', { name: 'Opportunity stage' }), 'Proposal');
    choosePicklistValue(screen.getByRole('button', { name: 'Pipeline filter' }), 'overdue');
    go('sales','pipeline~'+org.id+'~overdue');
    ui.rerender(<SalesWorkMode {...props} subPath={'accounts~'+org.id}/>);
    await screen.findByLabelText('Search accounts'); click(/Redwood/); go('sales','account~'+org.id+'~'+account.id);
    const key='opportunity~'+org.id+'~'+deal.id;
    ui.rerender(<SalesWorkMode {...props} subPath={key}/>);
    await screen.findByRole('heading',{name:'Expansion'}); click('Pin tab'); click('Prep for meeting'); click('Draft follow-up'); click('New thread');
    expect(nav.openPanelAgent).toHaveBeenCalledWith({title:deal.name,draft:{view:key,prompt:expect.stringContaining('meeting brief')}});
    expect(screen.getByLabelText('Record context')).toBeTruthy();
    ui.rerender(<SalesWorkMode {...props} subPath={key} viewProfile={{...viewProfile,showContext:false}}/>);
    expect(screen.queryByLabelText('Record context')).toBeNull();
    ui.rerender(<SalesWorkMode {...props} subPath={'account~'+org.id+'~'+account.id}/>);
    await screen.findByRole('heading',{name:'Open opportunities'}); click(deal.name); go('sales',key);
  });

  it('keeps Google Calendar visible while Salesforce loads or has no selected org', async () => {
    rpc.mockImplementation(async (_plugin, method) => {
      if (method === 'sales.orgs') return [org];
      if (method === 'desktop.calendarAgenda') return { state: 'connected', items: [] };
      throw new Error('Unexpected CRM query');
    });
    render(<SalesWorkMode {...props} viewProfile={{ ...viewProfile, connectionId: undefined }} subPath="today" />);
    expect(await screen.findByText('Choose a connected Salesforce org.')).toBeTruthy();
    expect(await screen.findByText('No events today.')).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search opportunities' }).hasAttribute('disabled')).toBe(true);
  });

  it('orders and filters the opportunity queue, keeps the pipeline link and supports keyboard search', async () => {
    const sample = [
      ...Array.from({ length: 7 }, (_, index) => ({
        ...deal, id: String(index), name: 'Deal ' + index, nextStep: 'Schedule demo', closeDate: '2099-01-01'
      })),
      { ...deal, name: 'Overdue renewal' },
      { ...deal, id: 'missing', name: 'Missing renewal', closeDate: '2099-01-01' }
    ];
    rpc.mockImplementation(async (_plugin, method) => {
      if (method === 'sales.orgs') return [org];
      if (method === 'desktop.calendarAgenda') throw new Error('Calendar is offline');
      if (method === 'sales.snapshot') return { ok: true, snapshot: { org, accounts: [account], opportunities: sample, fetchedAt: 100 } };
      return { ok: true };
    });
    render(<SalesWorkMode {...props} subPath={'today~' + org.id} />);
    const overdue = await screen.findByRole('button', { name: /Overdue renewal/ });
    const missing = screen.getByRole('button', { name: /Missing renewal/ });
    expect(overdue.compareDocumentPosition(missing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    click('Open full pipeline');
    go('sales', 'pipeline~' + org.id);
    click('Past close');
    expect(screen.queryByRole('button', { name: /Missing renewal/ })).toBeNull();
    fireEvent.keyDown(window, { key: '/' });
    const search = screen.getByRole('searchbox', { name: 'Search opportunities' });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: 'none' } });
    expect(screen.getByText('No opportunities match this view.')).toBeTruthy();
    expect(await screen.findByText('Google Calendar is unavailable.')).toBeTruthy();
  });

  it.each([
    {kind:'account', row:account, length:15}, {kind:'account', row:account, length:18},
    {kind:'opportunity', row:deal, length:15}, {kind:'opportunity', row:deal, length:18},
  ])('opens the same $kind conversation from a $length-character link', async ({kind, row, length}) => {
    const canonical = [kind, org.id, row.id].join('~');
    const subPath = [kind, org.id, row.id.slice(0, length)].join('~');
    nav.recordConversations.mockImplementation(async key => key === canonical ? [{id:'existing', title:'Prior conversation'}] : []);
    render(<>
      <SalesWorkModeSidebar {...props} subPath={subPath} openPage={vi.fn()}/>
      <SalesWorkMode {...props} subPath={subPath}/>
    </>);

    await screen.findByRole('heading', {name:row.name});
    expect(screen.getByRole('button', {name:row.name, current:'page'})).toBeTruthy();
    await waitFor(() => expect(nav.setPanelScope).toHaveBeenCalledWith({id:canonical}));
    expect(nav.setPageContext).toHaveBeenCalledWith({title:row.name,resourceId:canonical,view:canonical,mention:{providerId:'crm-record',itemId:canonical}});
    click('New thread');
    expect(nav.openPanelAgent).toHaveBeenCalledWith(expect.objectContaining({draft:expect.objectContaining({view:canonical})}));
    fireEvent.click(await screen.findByRole('button', {name:'Prior conversation'}));
    await waitFor(() => expect(nav.openPanelAgent).toHaveBeenCalledWith({threadId:'existing',title:'Prior conversation'}));
  });

  it('expands sales records and reads only connection identifiers and labels', async () => {
    const openPage=vi.fn();
    render(<SalesWorkModeSidebar {...props} subPath={'accounts~'+org.id} openPage={openPage}/>);
    await screen.findByRole('button',{name:'Redwood'});
    click('Toggle opportunities for Redwood');
    click(deal.name); expect(openPage).toHaveBeenCalledWith('opportunity~'+org.id+'~'+deal.id);
    fireEvent.change(screen.getByLabelText('Find account or opportunity'),{target:{value:'wrong'}});
    expect(screen.getByText('No accounts match.')).toBeTruthy();
    expect((await listProfileConnections('salesforce'))[0].id).toBe(org.id);
  });

  it('applies the locally selected ownership scope to both Sales surfaces, remembers it, and isolates personal profiles', async () => {
    rpc.mockImplementation(async (_plugin: string, method: string, args: {scope:string}) => {
      if (method === 'sales.orgs') return [org];
      const visible = args.scope === 'all';
      return { ok:true, snapshot:{org, accounts: visible ? [account] : [], opportunities: visible ? [deal] : [], fetchedAt:10} };
    });
    const view = (id: string) => <>
      <SalesWorkModeSidebar {...props} subPath={'accounts~'+org.id} openPage={vi.fn()} viewProfile={{...viewProfile,id}}/>
      <SalesWorkMode {...props} subPath={'accounts~'+org.id} viewProfile={{...viewProfile,id}}/>
    </>;
    const ui=render(view('sales'));
    expect(await screen.findByText('You own no accounts in this org.')).toBeTruthy();
    expect(screen.getByText('No accounts or opportunities in this scope.')).toBeTruthy();
    choosePicklistValue(screen.getByRole('button', { name: 'Sales record scope' }), 'all');
    await screen.findByRole('button',{name:'Redwood'});
    expect(screen.getByText('Accounts and opportunities')).toBeTruthy();
    expect(screen.getByRole('button',{name:/Redwood.*1 open/})).toBeTruthy();
    ui.rerender(view('other-profile'));
    expect(await screen.findByText('You own no accounts in this org.')).toBeTruthy();
    ui.rerender(view('sales'));
    await screen.findByRole('button',{name:'Redwood'});
    expect(screen.getByRole('button', {name:'Sales record scope'}).textContent).toBe('All visible records');
  });

  it('keeps the scope usable when browser storage is blocked and responds to profile changes in other windows', async () => {
    localStorage.setItem('salesforce.view-profile.all-visible.v1', '{invalid');
    render(<SalesWorkMode {...props} subPath={'accounts~'+org.id}/>);
    const input = await screen.findByRole('button', {name:'Sales record scope'});
    expect(input.textContent).toBe('My records');
    const blocked = vi.fn(() => { throw new Error('blocked'); });
    vi.stubGlobal('localStorage', { getItem: localStorage.getItem.bind(localStorage), setItem: blocked });
    try {
      choosePicklistValue(input, 'all');
      expect(blocked).toHaveBeenCalled();
      expect(input.textContent).toBe('All visible records');
    } finally { vi.unstubAllGlobals(); }
    act(() => window.dispatchEvent(new StorageEvent('storage',{key:'salesforce.view-profile.all-visible.v1'})));
    await waitFor(() => expect(screen.getByRole('button', {name:'Sales record scope'}).textContent).toBe('My records'));
    await screen.findByLabelText('Search accounts');
  });

  it('retains a filtered Sales home through local connection selection and refreshes the same org',async () => {
    const ui=render(<SalesWorkMode {...props} subPath="missing-next-step" viewProfile={{...viewProfile,connectionId:undefined}}/>);
    await screen.findByText('Choose a connected Salesforce org.');
    choosePicklistValue(screen.getByRole('button', { name: 'Salesforce org' }), org.id);
    expect(viewProfile.setConnection).toHaveBeenCalledWith(org.id);
    go('sales','pipeline~'+org.id+'~missing');
    ui.rerender(<SalesWorkMode {...props} subPath={'pipeline~'+org.id+'~missing'}/>);
    await screen.findByLabelText('Pipeline filter');
    click('Refresh'); await waitFor(()=>expect(rpc.mock.calls.filter(call=>call[1]==='sales.snapshot')).toHaveLength(2));
  });

  it('recovers from connection errors, permission failures and unavailable Knowledge without replacing the profile',async () => {
    rpc.mockRejectedValueOnce(new Error('offline'));
    rpc.mockResolvedValueOnce({ok:false,error:'Permission required'});
    const ui=render(<SupportWorkMode {...props} subPath={'knowledge~'+org.id}/>);
    await screen.findByText('Permission required'); expect(screen.getByText('Could not read Salesforce data.')).toBeTruthy();
    rpc.mockImplementation(async (_plugin:string,method:string)=>method==='sales.orgs' ? [org] : {ok:true,value:{org,available:false,articles:[]}});
    click('Refresh'); await screen.findByText(/Published Knowledge articles are unavailable/);
    ui.unmount();
    rpc.mockResolvedValueOnce({});
    await expect(listProfileConnections('broken')).rejects.toThrow('Could not list Salesforce orgs');
  });

  it('keeps optional filters portable, including setup without a connection',()=>{
    for (const [key, filter] of [['missing-next-step','missing'],['past-close','overdue']] as const) {
      expect(salesDestinationPath(key)).toBe(key);
      expect(salesRoute(key)).toMatchObject({page:'pipeline',filter});
      expect(salesRouteDestination(salesRoute(key),org.id)).toBe('pipeline~'+org.id+'~'+filter);
    }
    for (const [key,filter] of [['all-open','all'],['queued','queued']] as const) {
      expect(supportRoute(key).filter).toBe(filter);
      expect(supportDestinationPath(key)).toBe(key);
      expect(supportRoute(supportDestinationPath(key,org.id))).toMatchObject({page:'queue',orgId:org.id,filter});
    }
    expect(supportDestinationPath('knowledge',org.id)).toBe('knowledge~'+org.id);
    expect(salesDestinationPath('today',org.id)).toBe('today~'+org.id);
  });

  it('validates record routes and preserves unbound destination choices',()=>{
    expect(supportRoute('queue~wrong')).toEqual({page:'queue',filter:'mine'});
    expect(supportRoute('foo')).toEqual({page:'queue',filter:'mine'});
    expect(supportRoute('knowledge').page).toBe('knowledge');
    expect(supportRoute('queue~'+org.id+'~all').filter).toBe('all');
    expect(supportRoute('queue~'+org.id+'~'+group.id).filter).toBe(group.id);
    expect(salesRoute('pipeline')).toEqual({page:'pipeline'});
  });
});
