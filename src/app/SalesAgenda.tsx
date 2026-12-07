import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Flag } from 'lucide-react';
import { useGoogleAgenda } from './google-agenda.js';
import type { AgendaItem, SalesAgendaData } from '../../lib/sales-agenda.js';
import type { ProfileOrg } from '../../lib/profile-records.js';
import type { SalesOpportunity } from '../../lib/sales-view.js';
import { connectionOf } from '../../lib/profile-records.js';
import type { SalesRecordScope } from './sales-record-scope.js';
import { useProfileRpc } from './profile-data.js';

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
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

function AgendaRow({ item, org, openDeal }: { item: AgendaItem; org: ProfileOrg; openDeal(id: string): void }) {
  const close = item.kind === 'close';
  const content = <>
    <span className="sf-agenda-time">{close ? <Flag size={14} aria-hidden="true"/> :
      item.kind === 'all-day' ? 'All day' : clock.format(new Date(item.when))}</span>
    <span className="sf-agenda-subject"><strong>{item.title}</strong><small>{close ? 'Opportunity close' : 'Salesforce event'}{item.account && ' · ' + item.account}</small></span>
    {close ? <ChevronRight size={14} aria-hidden="true"/> : <ExternalLink size={13} aria-label="Open in Salesforce"/>}
  </>;
  return close ? <button type="button" className="sf-agenda-entry" onClick={() => openDeal(item.id)}>{content}</button> :
    <a className="sf-agenda-entry" href={org.origin + '/lightning/r/Event/' + item.id + '/view'} target="_blank" rel="noreferrer">{content}</a>;
}

export function SalesAgenda({ pluginId, org, today, scope, opportunities, openDeal }: {
  pluginId: string; org?: ProfileOrg; today: string; scope: SalesRecordScope; opportunities: readonly SalesOpportunity[]; openDeal(id: string): void;
}) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => offsetDay(today, offset + i));
  const first = days[0];
  const { value, busy, error } = useProfileRpc<SalesAgendaData>(pluginId, 'sales.agenda', org ? {
    orgId: connectionOf(org), scope, firstDay: localDay(first), start: first.getTime(), end: offsetDay(today, offset + 7).getTime(),
  } : null);
  const { data: google, refresh } = useGoogleAgenda(first.getTime(), offsetDay(today, offset + 7).getTime());
  type Row = { item: AgendaItem; google?: boolean };
  const entries = new Map<string, Row[]>();
  function add(day: string, row: Row) {
    const group = entries.get(day);
    if (group) group.push(row); else entries.set(day, [row]);
  }
  for (const item of [...(value?.events.items ?? []), ...(value?.closes.items ?? [])]) {
    add(item.kind === 'event' ? localDay(new Date(item.when)) : item.when, { item });
  }
  if (google.state === 'connected') {
    for (const event of google.items) {
      const item: AgendaItem = { ...event, kind: event.allDay ? 'all-day' : 'event', account: '' };
      const startDay = event.allDay ? event.when : localDay(new Date(event.when));
      for (const day of days) {
        const key = localDay(day);
        const continues = event.until && (event.allDay ? event.until > key : Date.parse(event.until) > day.getTime());
        if (key === startDay || (key > startDay && continues)) add(key, { item, google: true });
      }
    }
  }
  for (const group of entries.values()) group.sort((a, b) => {
    const time = (row: Row) => row.item.kind === 'event' ? Date.parse(row.item.when) : row.item.kind === 'close' ? Infinity : -Infinity;
    return time(a) - time(b) || a.item.title.localeCompare(b.item.title);
  });
  const setup = google.native ? '/settings/plugins/google-calendar?area=plugin' : google.state === 'missing' || google.state === 'update'
    ? '/extensions/plugins/enterprise-integrations' : google.state === 'account' ? '/settings/plugins/enterprise-integrations?area=configuration&setting=calendarAccount' : '/settings/plugins/enterprise-integrations?area=plugin';
  const connect = <a className="sf-sales-link" href={setup}><b className="sf-google-calendar-icon" aria-hidden="true">31</b>
    {google.state === 'account' ? 'Set Google Calendar account' : google.state === 'expired' ? 'Reconnect Google Calendar' : google.state === 'disabled' ? 'Enable Google Calendar' : google.state === 'update' ? 'Update Google Calendar connector' : 'Connect Google Calendar'}</a>;
  const needsSetup = ['missing', 'expired', 'account', 'disabled', 'disconnected', 'update'].includes(google.state);
  const shown = days.filter(day => (!selected || localDay(day) === selected) && entries.has(localDay(day)));
  const afterWeek = localDay(offsetDay(today, offset + 7));
  const nextClose = opportunities.find(deal => deal.closeDate >= afterWeek);
  function jumpToClose(day: string) {
    // Date-only values are UTC here so weeks always contain seven civil days.
    const distance = (Date.parse(day) - Date.parse(today)) / 86_400_000;
    changeWeek(Math.floor(distance / 7) * 7);
  }
  function changeWeek(next: number) { setOffset(next); setSelected(''); }
  return <section className="sf-sales-card sf-agenda" aria-label="Sales agenda">
    <header className="sf-cockpit-head"><div><h2>Sales agenda</h2><p>{shortDate.formatRange(first, days[6])}</p></div>
      <div className="sf-agenda-nav">
        <button type="button" aria-label="Previous seven days" onClick={() => changeWeek(offset - 7)}><ChevronLeft size={16}/></button>
        <button type="button" onClick={() => changeWeek(0)}>Today</button>
        <button type="button" aria-label="Next seven days" onClick={() => changeWeek(offset + 7)}><ChevronRight size={16}/></button>
      </div></header>
    <div className="sf-agenda-days" role="group" aria-label="Filter agenda by day">{days.map(day => {
      const key = localDay(day);
      const count = entries.get(key)?.length ?? 0;
      return <button type="button" key={key} aria-current={key === today ? 'date' : undefined} aria-pressed={selected === key}
        aria-label={longDate.format(day) + ((value || google.state === 'connected') ? ' · ' + count + (count === 1 ? ' item' : ' items') : '')}
        onClick={() => setSelected(selected === key ? '' : key)}>
        <span>{weekday.format(day)}</span><strong>{day.getDate()}</strong><i data-populated={count > 0}/>
      </button>;
    })}</div>
    {selected && <button className="sf-sales-link sf-agenda-reset" type="button" onClick={() => setSelected('')}>Show full week</button>}
    {busy && <p className="sf-sales-empty" role="status">Loading agenda…</p>}
    {error && <p className="sf-sales-error" role="alert">{error}</p>}
    {google.state === 'unavailable' && <p className="sf-sales-empty" role="status">Google Calendar could not load. <button type="button" className="sf-sales-link" onClick={refresh}>Retry</button> · <a className="sf-sales-link" href={setup}>Check connection</a></p>}
    {google.state === 'loading' && <p className="sf-sales-empty" role="status">Checking Google Calendar…</p>}
    {needsSetup && (shown.length > 0 || !value || value.events.unavailable || value.closes.unavailable) && <div className="sf-agenda-reset">{connect}</div>}
    <>
      {value?.events.unavailable && <p className="sf-sales-empty" role="status">Salesforce events are unavailable for this connection.</p>}
      {value?.closes.unavailable && <p className="sf-sales-empty" role="status">Opportunity close dates are unavailable for this connection.</p>}
      {shown.map(day => <div className="sf-agenda-group" key={localDay(day)}>
        <h3>{localDay(day) === today ? 'Today' : weekday.format(day)} <span>{shortDate.format(day)}</span></h3>
        {entries.get(localDay(day))!.map(({item, google: fromGoogle}) => fromGoogle
          ? <div className="sf-agenda-entry" key={'google:' + item.id}><span className="sf-agenda-time">{item.kind === 'all-day' ? 'All day' : localDay(new Date(item.when)) !== localDay(day) ? 'Continues' : clock.format(new Date(item.when))}</span><span className="sf-agenda-subject"><strong>{item.title}</strong><small>Google Calendar</small></span></div>
          : org && <AgendaRow key={item.id} item={item} org={org} openDeal={openDeal}/>)}
      </div>)}
      {(!org || value) && !shown.length && !value?.events.unavailable && !value?.closes.unavailable && (org || google.state === 'connected') && <div className="sf-agenda-empty">
        <CalendarDays size={23} aria-hidden="true"/><strong>{google.state === 'connected' && !google.more && !value?.events.more && !value?.closes.more ? (selected ? 'Nothing scheduled for this day' : 'Nothing scheduled for these seven days') : google.state === 'connected' ? 'No items shown for this period' : 'No Salesforce items in this period'}</strong>
        {needsSetup && connect}
        {!selected && nextClose && <button type="button" className="sf-sales-link" onClick={() => jumpToClose(nextClose.closeDate)}>
          Next opportunity close · {shortDate.format(offsetDay(nextClose.closeDate, 0))}<ChevronRight size={13} aria-hidden="true"/>
        </button>}</div>}
      {google.state === 'connected' && google.more && <p className="sf-sales-count">More meetings are available in Google Calendar.</p>}
      {(value?.events.more || value?.closes.more) && <p className="sf-sales-count">Showing up to 100 events and 100 opportunity closes for these seven days.</p>}
    </>
  </section>;
}
