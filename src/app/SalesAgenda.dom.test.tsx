// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SalesAgenda, localDay, useToday } from './SalesAgenda.js';
import type { SalesOpportunity } from '../../lib/sales-view.js';
import type { AgendaItem } from '../../lib/sales-agenda.js';

const {rpc,calendar} = vi.hoisted(() => ({rpc:vi.fn(), calendar:vi.fn()}));
vi.mock('@zana-ai/zcc-plugin-sdk/app',()=>({callPluginRpc:(id:string, ...args:unknown[])=>id === 'zana-google-connector' ?
  (calendar(...args) ?? Promise.resolve({state:'connected',items:[],more:false})) : rpc(id,...args)}));
const org = {id:'00D000000000001AAA',label:'Raccoon',origin:'https://crm.example.test'};
const today = '2026-03-06';
const props = {pluginId:'salesforce',org,today,scope:'mine' as const,opportunities:[] as SalesOpportunity[],openDeal:vi.fn()};
const timed: AgendaItem = {id:'00U000000000001AAA',title:'Renewal discovery',kind:'event',when:new Date(today+'T10:30:00').toISOString(),account:''};
const deal: AgendaItem = {id:'006000000000001AAA',title:'License renewal',kind:'close',when:'2026-03-08',account:'Redwood'};
const source = (items:AgendaItem[] = [], unavailable=false, more=false) => ({items,unavailable,more});
afterEach(()=>{cleanup();vi.resetAllMocks()});
describe('Sales agenda day navigation',()=>{
  it('rolls the current day forward when the page stays open overnight', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 2, 6, 23, 59, 59, 900));
      const hook = renderHook(useToday);
      expect(hook.result.current).toBe('2026-03-06');
      act(() => vi.advanceTimersByTime(100));
      expect(hook.result.current).toBe('2026-03-07');
      hook.unmount();
    } finally { vi.useRealTimers(); }
  });
  it('shows a local week, opens records, filters by day and restores the week',async()=>{
    const allDay:AgendaItem = {...timed,id:'00U000000000002AAA',title:'Summit',kind:'all-day',when:'2026-03-07'};
    rpc.mockResolvedValue({ok:true,value:{events:source([timed,allDay]),closes:source([deal])}});
    render(<SalesAgenda {...props}/>);
    const event = await screen.findByRole('link',{name:/Renewal discovery/});
    expect(event.getAttribute('href')).toBe(org.origin+'/lightning/r/Event/'+timed.id+'/view');
    expect(screen.getByRole('link',{name:/Summit/}).textContent).toContain('All day');
    fireEvent.click(screen.getByRole('button',{name:/License renewal/}));expect(props.openDeal).toHaveBeenCalledWith(deal.id);
    const day=within(screen.getByRole('group')).getAllByRole('button')[0];
    fireEvent.click(day);expect(day.getAttribute('aria-pressed')).toBe('true');expect(screen.queryByText(deal.title)).toBeNull();
    fireEvent.click(day);expect(screen.getByText(deal.title)).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group')).getAllByRole('button')[5]);
    expect(screen.getByText('Nothing scheduled for this day')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Show full week'}));expect(screen.getByText(deal.title)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Next seven days'}));await screen.findByText('Nothing scheduled for these seven days');
    expect(rpc).toHaveBeenLastCalledWith('salesforce','sales.agenda',expect.objectContaining({firstDay:'2026-03-13'}));
    fireEvent.click(screen.getByRole('button',{name:'Previous seven days'}));await screen.findByText(deal.title);
    fireEvent.click(screen.getByRole('button',{name:'Previous seven days'}));await screen.findByText('Nothing scheduled for these seven days');
    fireEvent.click(screen.getByRole('button',{name:'Today',exact:true}));await screen.findByText(deal.title);
    expect(localDay(new Date(2027,0,2,23))).toBe('2027-01-02');
  });
  it('jumps from a quiet week to the week of the next known opportunity close', async () => {
    rpc.mockResolvedValueOnce({ok:true,value:{events:source(),closes:source()}})
      .mockResolvedValueOnce({ok:true,value:{events:source(),closes:source([{...deal,when:'2026-03-29'}])}});
    render(<SalesAgenda {...props} opportunities={[{closeDate:'2026-03-29'} as SalesOpportunity]}/>);
    fireEvent.click(await screen.findByRole('button',{name:/Next opportunity close/}));
    await screen.findByText(deal.title);
    expect(rpc).toHaveBeenLastCalledWith('salesforce','sales.agenda',expect.objectContaining({firstDay:'2026-03-27'}));
  });
  it('reports source failures, incomplete weeks and connection errors distinctly',async()=>{
    rpc.mockResolvedValueOnce({ok:true,value:{events:source([],true),closes:source([deal],false,true)}})
      .mockResolvedValueOnce({ok:true,value:{events:source(),closes:source([],true)}}).mockResolvedValueOnce({ok:false,error:'Read failed'});
    render(<SalesAgenda {...props}/>);
    await screen.findByText(/Salesforce events are unavailable/);expect(screen.getByText(deal.title)).toBeTruthy();
    expect(screen.getByText(/Showing up to 100/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Next seven days'}));await screen.findByText(/Opportunity close dates are unavailable/);
    expect(screen.queryByText('Nothing scheduled for these seven days')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Next seven days'}));await screen.findByRole('alert');expect(screen.getByText('Read failed')).toBeTruthy();
  });
});

it('opens connector setup and preserves Salesforce entries', async () => {
  rpc.mockResolvedValue({ok:true,value:{events:source([timed]),closes:source()}});
  calendar.mockRejectedValue(new Error('unknown rpc zana-google-connector.desktop.calendarAgenda'));
  render(<SalesAgenda {...props}/>);
  const link=await screen.findByRole('link',{name:/Find Zana Google Connector/});
  expect(link.getAttribute('href')).toBe('/extensions/plugins');
  expect(screen.getByText(timed.title)).toBeTruthy();
});
it('sorts Google and Salesforce meetings, including a multi-day event that began before the week', async () => {
  rpc.mockResolvedValue({ok:true,value:{events:source([timed]),closes:source()}});
  calendar.mockResolvedValue({state:'connected',more:false,items:[
    {id:'prior',title:'Offsite',when:'2026-03-05',until:'2026-03-07',allDay:true},
    {id:'google',title:'Design review',when:new Date(today+'T08:00:00').toISOString(),allDay:false}
  ]});
  render(<SalesAgenda {...props}/>);
  await screen.findByText('Design review'); await screen.findByText(timed.title);
  expect([...document.querySelectorAll('.sf-agenda-entry strong')].map(el=>el.textContent)).toEqual(['Offsite','Design review',timed.title]);
});
it('offers reconnect on expiry and reports a failed read separately from an empty calendar',async()=>{
  rpc.mockResolvedValue({ok:true,value:{events:source(),closes:source()}});
  calendar.mockResolvedValueOnce({state:'unavailable'}).mockResolvedValueOnce({state:'expired'});
  render(<SalesAgenda {...props}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Retry'}));
  expect(await screen.findByRole('button',{name:/Reconnect Google Calendar/})).toBeTruthy();
  expect(screen.queryByText('Nothing scheduled for these seven days')).toBeNull();
});

it('can connect Google Calendar before choosing a Salesforce org',async()=>{
  calendar.mockResolvedValue({state:'disconnected'});
  render(<SalesAgenda {...props} org={undefined}/>);
  expect(await screen.findByRole('button',{name:/Authorize Google Calendar/})).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('opens connector consent only on click and keeps Salesforce meetings after cancellation', async () => {
  calendar.mockImplementation((method:string) => Promise.resolve({state:method === 'desktop.connect' ? 'opened' : 'disconnected'}));
  rpc.mockResolvedValue({ok:true,value:{events:source([timed]),closes:source()}});
  render(<SalesAgenda {...props}/>);
  const authorize = await screen.findByRole('button',{name:'Authorize Google Calendar'});
  expect(calendar).not.toHaveBeenCalledWith('desktop.connect',{});
  fireEvent.click(authorize);
  expect(await screen.findByText(/Finish authorization/)).toBeTruthy();
  fireEvent.focus(window);
  expect(await screen.findByRole('button',{name:'Authorize Google Calendar'})).toBeTruthy();
  expect(await screen.findByText(timed.title)).toBeTruthy();
  expect(calendar).toHaveBeenCalledWith('desktop.connect',{});
  expect(calendar).not.toHaveBeenCalled();
});
