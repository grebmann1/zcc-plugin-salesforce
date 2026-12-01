// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SalesAgenda, localDay, useToday } from './SalesAgenda.js';
import type { SalesOpportunity } from '../../lib/sales-view.js';
import type { AgendaItem } from '../../lib/sales-agenda.js';

const {rpc} = vi.hoisted(() => ({rpc:vi.fn()}));
vi.mock('@zana-ai/zcc-plugin-sdk/app',()=>({callPluginRpc:rpc}));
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
