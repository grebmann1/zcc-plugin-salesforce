// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SalesCalendar, UpcomingCloses, localDay, useToday } from './SalesAgenda.js';
import type { AgendaItem } from '../../lib/sales-agenda.js';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@zana-ai/zcc-plugin-sdk/app', () => ({ callPluginRpc: rpc }));
const org = { id: '00D000000000001AAA', label: 'Raccoon', origin: 'https://crm.example.test' };
const today = '2026-03-06';
const props = { pluginId: 'salesforce', org, today, scope: 'mine' as const, openDeal: vi.fn() };
const deal: AgendaItem = { id: '006000000000001AAA', title: 'License renewal', kind: 'close', when: '2026-03-08', account: 'Redwood' };
const source = (items: AgendaItem[] = [], unavailable = false, more = false) => ({ items, unavailable, more });
const reply = (events = source(), closes = source()) => ({ ok: true, value: { events, closes } });

afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); });

describe('Sales cockpit schedule', () => {
  it('rolls the current day forward when the page stays open overnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 6, 23, 59, 59));
    const { result } = renderHook(useToday);
    expect(result.current).toBe(today);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe('2026-03-07');
  });

  it('renders Google and Salesforce together with a date-scoped event link and duration', async () => {
    rpc.mockImplementation(async (_id, method, args) => {
      const when = new Date(args.start + 10 * 3_600_000).toISOString();
      if (method === 'desktop.calendarAgenda') return { state: 'connected', items: [{ id: 'google', title: 'Planning', when, allDay: false }] };
      const until = new Date(args.start + 11 * 3_600_000).toISOString();
      return reply(source([
        { id: '00U000000000001AAA', title: 'Discovery workshop', kind: 'event', when, until, account: '' },
        { id: '00U000000000002AAA', title: 'Offsite', kind: 'all-day', when: args.firstDay, account: '' },
      ]));
    });
    render(<SalesCalendar {...props} />);
    const calendar = screen.getByRole('region', { name: 'Google Calendar' });
    const meeting = await within(calendar).findByRole('button', { name: /^Discovery workshop · Salesforce/ });
    expect(meeting.style.height).toBe('48px');
    expect(await within(calendar).findByRole('button', { name: /^Planning/ })).toBeTruthy();
    expect(within(calendar).getByRole('button', { name: 'Offsite · Salesforce' })).toBeTruthy();
    fireEvent.click(meeting);
    expect(within(calendar).getByRole('link', { name: 'Open in Salesforce' }).getAttribute('href')).toBe(
      org.origin + '/lightning/r/Event/00U000000000001AAA/view');
    fireEvent.click(within(calendar).getByRole('button', { name: 'Next week' }));
    const next = new Date();
    next.setDate(next.getDate() + 7);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('salesforce', 'sales.agenda', expect.objectContaining({
      section: 'events', orgId: org.id, scope: 'mine', firstDay: localDay(next)
    })));
  });

  it('drops delayed results from the previous Salesforce org and preserves Google authorization', async () => {
    let finishOld!: (value: unknown) => void;
    rpc.mockImplementation((_id, method, args) => {
      if (method === 'desktop.calendarAgenda') return Promise.resolve({ state: 'disconnected' });
      if (args.orgId === org.id) return new Promise(resolve => { finishOld = resolve; });
      return Promise.resolve(reply(source([], true)));
    });
    const view = render(<SalesCalendar {...props} />);
    const authorize = await screen.findByRole('button', { name: 'Authorize Google Calendar' });
    view.rerender(<SalesCalendar {...props} org={{ ...org, id: '00D000000000002AAA' }} scope="all" />);
    await screen.findByText('Salesforce meetings are unavailable.');
    await act(async () => finishOld(reply(source([
      { id: '00U000000000001AAA', title: 'Old org meeting', kind: 'event', when: new Date().toISOString(), account: '' }
    ]))));
    expect(screen.queryByRole('button', { name: /^Old org meeting/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Authorize Google Calendar' })).toBe(authorize);
  });

  it('previews close dates, expands the list and opens the selected opportunity', async () => {
    const items = Array.from({ length: 5 }, (_, index) => ({ ...deal, id: deal.id + index, title: deal.title + ' ' + index }));
    rpc.mockResolvedValue(reply(source(), source(items, false, true)));
    render(<UpcomingCloses {...props} />);
    expect(await screen.findByText(items[0].title)).toBeTruthy();
    expect(screen.queryByText(items[4].title)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(items[4].title) }));
    expect(props.openDeal).toHaveBeenCalledWith(items[4].id);
    expect(screen.getByText(/Showing up to 100/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.queryByText(items[4].title)).toBeNull();
    expect(rpc).toHaveBeenCalledWith('salesforce', 'sales.agenda', expect.objectContaining({
      section: 'closes', firstDay: today, end: new Date('2026-03-13T00:00:00').getTime(), scope: 'mine',
    }));
  });

  it('reports an empty close range separately from a failed close read', async () => {
    rpc.mockResolvedValueOnce(reply()).mockResolvedValueOnce({ ok: false, error: 'Read failed' });
    const view = render(<UpcomingCloses {...props} />);
    await screen.findByText('No open opportunities close in the next 7 days.');
    view.rerender(<UpcomingCloses {...props} scope="all" />);
    await screen.findByText('Opportunity close dates are unavailable.');
  });
});
