// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GoogleCalendarAgenda } from './GoogleCalendarAgenda.js';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@zana-ai/zcc-plugin-sdk/app', () => ({ callPluginRpc: rpc }));

beforeEach(() => { rpc.mockReset(); });
afterEach(cleanup);

it('queries one local day and displays ordered all-day and timed events', async () => {
  rpc.mockImplementation(async (_plugin, _method, range) => {
    const time = (hour: number) => new Date(range.start + hour * 3_600_000).toISOString();
    return { state: 'connected', more: true, items: [
      { id: 'later', title: 'Design review', when: time(10), until: time(11), allDay: false },
      { id: 'all', title: 'Training', when: time(0), allDay: true },
      { id: 'start', title: 'Stand-up', when: time(9), allDay: false },
      { id: 'overnight', title: 'Maintenance', when: time(-1), until: time(1), allDay: false },
      { id: 'no-end', title: '', when: time(15), allDay: false },
      { id: 'continues', title: 'Retreat', when: time(-2), until: time(30), allDay: false },
      { id: 'invalid', title: 'Invalid date', when: 'never', allDay: false }
    ] };
  });
  render(<GoogleCalendarAgenda />);
  await screen.findByText('Design review');
  const training = screen.getByRole('button', { name: 'Training', exact: true });
  const maint = screen.getByRole('button', { name: /^Maintenance · Until/ });
  const retreat = screen.getByRole('button', { name: 'Retreat · Continues' });
  expect(training.compareDocumentPosition(retreat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(retreat.style.insetInlineStart).not.toBe(maint.style.insetInlineStart);
  expect(screen.queryByText('Invalid date')).toBeNull();
  expect(screen.getByText('Google Calendar returned a partial agenda.')).toBeTruthy();
  const busy = screen.getByRole('button', { name: /^Busy ·/ });
  fireEvent.click(busy);
  expect(screen.getByRole('dialog', { name: 'Busy' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close event details' }));
  await waitFor(() => expect(document.activeElement).toBe(busy));
  const { start, end } = rpc.mock.calls[0][2];
  expect(rpc).toHaveBeenCalledWith('zana-google-connector', 'desktop.calendarAgenda', { start, end });
  expect(new Date(start).getHours()).toBe(0);
  expect(new Date(end).getHours()).toBe(0);
  const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
  const nextWeek = new Date(start);
  nextWeek.setDate(nextWeek.getDate() + 7);
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  await waitFor(() => expect(rpc.mock.calls.at(-1)?.[2].start).toBe(nextWeek.getTime()));
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
  await waitFor(() => expect(rpc.mock.calls.at(-1)?.[2].start).toBe(start));
  const target = new Date(start);
  target.setDate(target.getDate() + (target.getDay() === 0 ? -1 : 1));
  fireEvent.click(screen.getByRole('button', { name: dateLabel.format(target) }));
  await waitFor(() => expect(rpc.mock.calls.at(-1)?.[2].start).toBe(target.getTime()));
  fireEvent.click(screen.getByRole('button', { name: 'Today', exact: true }));
  expect(screen.getByRole('heading', { name: 'Today’s agenda' })).toBeTruthy();
});

it('opens authorization only on request and reads again when focus returns', async () => {
  rpc.mockResolvedValueOnce({ state: 'disconnected' }).mockResolvedValueOnce({ state: 'opened' })
    .mockResolvedValueOnce({ state: 'connected', items: [], more: false });
  render(<GoogleCalendarAgenda />);
  const connect = await screen.findByRole('button', { name: 'Authorize Google Calendar' });
  expect(rpc).toHaveBeenCalledTimes(1);
  fireEvent.click(connect);
  expect(await screen.findByText('Finish authorization in your browser, then return to Zana.')).toBeTruthy();
  expect(rpc).toHaveBeenNthCalledWith(2, 'zana-google-connector', 'desktop.connect');
  fireEvent(window, new window.Event('focus'));
  expect(await screen.findByText('No events today.')).toBeTruthy();
});

it('keeps retry and reconnection available after read or authorization failures', async () => {
  rpc.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ state: 'expired' })
    .mockRejectedValueOnce(new Error('auth refused')).mockResolvedValueOnce({ state: 'unavailable' });
  render(<GoogleCalendarAgenda />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  const reconnect = await screen.findByRole('button', { name: 'Reconnect Google Calendar' });
  fireEvent.click(reconnect);
  const notice = 'Couldn’t open authorization. Try again.';
  expect(await screen.findByText(notice)).toBeTruthy();
  fireEvent.click(reconnect);
  expect(await screen.findByText(notice)).toBeTruthy();
  rpc.mockResolvedValueOnce({ state: 'connected', items: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  expect(await screen.findByText('No events on this day.')).toBeTruthy();
});

it('shares an explicit source across agendas and hides Salesforce when its Suite is removed', async () => {
  const installed = [
    { id: 'zana-google-connector', enabled: true },
    { id: 'google-workspace-dx', enabled: true },
    { id: 'enterprise-integrations', enabled: true },
    { id: 'custom-calendar', enabled: true },
  ];
  let changed!: (entries: typeof installed) => void;
  const desktop = window as Window & { cc?: unknown };
  const prior = desktop.cc;
  window.localStorage.removeItem('zcc:calendar-source:v1');
  desktop.cc = { pluginApps: {
    list: async () => installed,
    onChanged: (callback: typeof changed) => { changed = callback; return () => {}; }
  } };
  rpc.mockImplementation(async (id, method) => {
    if (method === 'desktop.calendarSource') {
      if (id === 'google-workspace-dx') return { version: 1, label: 'Salesforce Workspace', settingsPluginId: 'enterprise-integrations' };
      if (id === 'custom-calendar') return { version: 1, label: 'Custom calendar' };
      throw new Error('No Calendar source');
    }
    if (id === 'google-workspace-dx') return { state: 'disconnected' };
    return { state: 'connected', items: [] };
  });
  try {
    const first = render(<GoogleCalendarAgenda />);
    fireEvent.click(await screen.findByRole('button', { name: 'Calendar source' }));
    expect(screen.getByRole('option', { name: 'Custom calendar' })).toBeTruthy();
    expect(rpc.mock.calls.some(([id, method]) => id === 'google-workspace-dx' && method === 'desktop.calendarAgenda')).toBe(false);
    fireEvent.click(screen.getByRole('option', { name: 'Salesforce Workspace' }));
    expect((await screen.findByRole('link', { name: 'Open connection settings' })).getAttribute('href')).toBe('/settings/plugins/enterprise-integrations');
    first.unmount();
    render(<GoogleCalendarAgenda />);
    expect(await screen.findByRole('link', { name: 'Open connection settings' })).toBeTruthy();
    const directReads = rpc.mock.calls.filter(([id, method]) => id === 'zana-google-connector' && method === 'desktop.calendarAgenda').length;
    changed(installed.filter(plugin => plugin.id !== 'enterprise-integrations'));
    expect(await screen.findByText('Your selected Calendar source is unavailable. Choose an installed source to switch.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Calendar source' }));
    expect(screen.queryByRole('option', { name: 'Salesforce Workspace' })).toBeNull();
    expect(rpc.mock.calls.filter(([id, method]) => id === 'zana-google-connector' && method === 'desktop.calendarAgenda')).toHaveLength(directReads);
    fireEvent.click(screen.getByRole('option', { name: 'Custom calendar' }));
    expect(await screen.findByText('No events today.')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('custom-calendar', 'desktop.calendarAgenda', expect.any(Object));
  } finally {
    cleanup();
    desktop.cc = prior;
    window.localStorage.removeItem('zcc:calendar-source:v1');
  }
});
