import { ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { callPluginRpc } from '@zana-ai/zcc-plugin-sdk/app';
import type { CalendarAgendaSupplement } from '@zana-ai/zcc-ui/calendar-agenda';
import type { SalesAgendaData } from '../../lib/sales-agenda.js';
import { connectionOf, type ProfileOrg, type ProfileReply } from '../../lib/profile-records.js';
import { GoogleCalendarAgenda } from './GoogleCalendarAgenda.js';
import { useProfileRpc } from './profile-data.js';
import type { SalesRecordScope } from './sales-record-scope.js';

const closeDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const closePreviewLimit = 3;

export function localDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function offsetDay(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00');
  date.setDate(date.getDate() + offset);
  return date;
}

export function useToday() {
  const [today, setToday] = useState(() => localDay(new Date()));
  useEffect(() => {
    const update = () => setToday(localDay(new Date()));
    const timer = window.setTimeout(update, Math.max(1, offsetDay(today, 1).getTime() - Date.now()));
    document.addEventListener('visibilitychange', update);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, [today]);
  return today;
}

type SalesSourceProps = { pluginId: string; scope: SalesRecordScope; refreshedAt?: number };

export function SalesCalendar({ pluginId, org, scope, refreshedAt, compact }: SalesSourceProps & { org?: ProfileOrg; compact?: boolean }) {
  const orgId = org && connectionOf(org);
  const origin = org?.origin;
  const supplement = useMemo<CalendarAgendaSupplement | undefined>(() => {
    if (!orgId || !origin) return;
    return {
      label: 'Salesforce',
      cacheId: JSON.stringify(['salesforce', orgId, scope]),
      async readAgenda({ start, end }) {
        const reply = await callPluginRpc(pluginId, 'sales.agenda', {
          orgId, scope, firstDay: localDay(new Date(start)), start, end, section: 'events'
        }) as ProfileReply<SalesAgendaData> | null;
        if (!reply?.ok || reply.value.events.unavailable) return { state: 'unavailable' };
        const { items, more } = reply.value.events;
        return {
          state: 'connected', more,
          items: items.map(item => ({
            id: item.id, title: item.title, until: item.until,
            when: item.kind === 'all-day' ? new Date(item.when + 'T00:00:00').toISOString() : item.when,
            allDay: item.kind === 'all-day',
          })),
        };
      },
      eventHref: event => origin + '/lightning/r/Event/' + encodeURIComponent(event.id) + '/view',
    };
  }, [pluginId, orgId, origin, scope, refreshedAt]);
  return <GoogleCalendarAgenda supplement={supplement} compact={compact} />;
}

export function UpcomingCloses({ pluginId, org, scope, today, refreshedAt, resized = false, openDeal }: SalesSourceProps & {
  org: ProfileOrg; today: string; resized?: boolean; openDeal(id: string): void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { value, busy, error } = useProfileRpc<SalesAgendaData>(pluginId, 'sales.agenda', {
    orgId: connectionOf(org), scope, firstDay: today, start: offsetDay(today, 0).getTime(),
    end: offsetDay(today, 7).getTime(), section: 'closes',
  }, refreshedAt);
  const data = value?.closes;
  const items = data?.items ?? [];
  const remaining = items.length - closePreviewLimit;
  const shown = expanded || resized ? items : items.slice(0, closePreviewLimit);
  return <section className="sf-sales-card sf-sales-closes" aria-label="Upcoming closes">
    <header className="sf-cockpit-head"><h2>Upcoming closes</h2><p>Next 7 days</p></header>
    {busy && !data && <p className="sf-sales-empty" role="status">Loading opportunity close dates…</p>}
    {(error || data?.unavailable) && <p className="sf-sales-empty" role="status">Opportunity close dates are unavailable.</p>}
    {data && !data.unavailable && !items.length && <p className="sf-sales-empty">No open opportunities close in the next 7 days.</p>}
    <div className="sf-sales-cockpit-rows">{shown.map(item => <button type="button" className="sf-sales-row sf-sales-close-row" key={item.id}
      onClick={() => openDeal(item.id)}>
      <time dateTime={item.when}>{closeDate.format(new Date(item.when))}</time>
      <span><b>{item.title}</b>{item.account && <small>{item.account}</small>}</span>
      <ChevronRight size={14} aria-hidden="true" />
    </button>)}</div>
    {!resized && remaining > 0 && <div className="sf-sales-cockpit-more"><button className="sf-sales-link" type="button" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : 'Show ' + remaining + ' more'}</button></div>}
    {data?.more && <p className="sf-sales-count">Showing up to 100 opportunity close dates.</p>}
  </section>;
}
