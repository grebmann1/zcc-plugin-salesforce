import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, CalendarDays, ChevronDown, ChevronRight,
  CircleAlert, ExternalLink, LayoutDashboard, Pin, Plus, RefreshCw, Search, SquarePen,
} from 'lucide-react';
import { useZccNavigate } from '@zana-ai/zcc-plugin-sdk/app';
import { connectionOf, sameSalesId } from '../../lib/profile-records.js';
import type { SalesAccount, SalesOpportunity, SalesSnapshot } from '../../lib/sales-view.js';
import {
  SALES_PAGE_ID, isPastClose, recordDraftPrompt, salesOpportunityFilter, salesPagePath, salesRecordPath,
  salesRoute, salesRouteDestination, type SalesPage,
} from './sales-mode-model.js';
import { useSalesModeData } from './sales-mode-data.js';
import { type ProfilePageProps as PageProps, type PageContextNavigation, useRecordContext } from './profile-data.js';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';
import { ProfileOrgPicker } from './ProfileOrgPicker.js';
import { RecordBotActions } from './RecordBotActions.js';
import { useSalesRecordScope } from './sales-record-scope.js';
import { SalesAgenda, useToday } from './SalesAgenda.js';
import { SALES_MODE_STYLES } from './sales-mode-styles.js';

const orgPreference = 'salesforce:sales-mode:org';
const formatDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const dateLabel = (date: string) => date && Number.isFinite(Date.parse(date)) ? formatDate.format(new Date(date)) : '—';
const NO_RECORDS: SalesOpportunity[] = [];
type NavigatePage = (path?: string) => void;
// The preview host adds pinning after the plugin's pinned SDK snapshot.
type SalesNavigate = ReturnType<typeof useZccNavigate> & PageContextNavigation & {
  pinTab?(item: { itemKey: string; title: string; icon?: string }): boolean;
};

function preferredOrg(): string | undefined {
  try { return window.sessionStorage.getItem(orgPreference) || undefined; } catch { return undefined; }
}
function rememberOrg(orgId: string) {
  try { window.sessionStorage.setItem(orgPreference, orgId); } catch { /* optional preference */ }
}

function Stage({ children }: { children: string }) {
  return <span className="sf-sales-stage">{children || '—'}</span>;
}

function Heading({ title, caption, icon, tone = 'blue', actions }: {
  title: string; caption?: string; icon: ReactNode; tone?: string; actions?: ReactNode;
}) {
  return <header className="sf-sales-heading">
    <span className="sf-sales-icon" data-tone={tone} aria-hidden="true">{icon}</span>
    <div className="sf-sales-heading-copy"><h1>{title}</h1>{caption && <p>{caption}</p>}</div>
    {actions && <div className="sf-sales-actions">{actions}</div>}
  </header>;
}

function OpportunityTable({ rows, open, today, scrollLabel }: {
  rows: readonly SalesOpportunity[]; open: (record: SalesOpportunity) => void; today: string; scrollLabel?: string;
}) {
  if (!rows.length) return <p className="sf-sales-empty">No opportunities match this view.</p>;
  return <div className="sf-sales-table-wrap" role={scrollLabel ? 'region' : undefined} aria-label={scrollLabel}
    tabIndex={scrollLabel ? 0 : undefined}><table>
    <thead><tr><th>Opportunity</th><th>Stage</th><th>Amount</th><th>Close date</th></tr></thead>
    <tbody>{rows.map(deal => <tr key={deal.id}>
      <td><button type="button" className="sf-sales-link" onClick={() => open(deal)}>{deal.name}</button>
        {deal.accountName && <small>{deal.accountName}</small>}</td>
      <td><Stage>{deal.stage}</Stage></td>
      <td>{deal.amount || '—'}</td>
      <td className={isPastClose(deal, today) ? 'sf-sales-warn' : ''}>{dateLabel(deal.closeDate)}</td>
    </tr>)}</tbody>
  </table></div>;
}

function accountOpportunities(rows: readonly SalesOpportunity[]) {
  const byAccount = new Map<string, SalesOpportunity[]>();
  for (const row of rows) {
    if (!row.accountId) continue;
    const list = byAccount.get(row.accountId) ?? [];
    list.push(row);
    byAccount.set(row.accountId, list);
  }
  return byAccount;
}

export function SalesWorkModeSidebar({ pluginId, subPath, openPage, viewProfile }: PageProps & { openPage: NavigatePage }) {
  const route = salesRoute(subPath);
  const [scope] = useSalesRecordScope(viewProfile?.id);
  const orgId = route.orgId ?? viewProfile?.connectionId;
  const { snapshot, error, refresh } = useSalesModeData(pluginId, orgId, scope);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const byAccount = useMemo(() => accountOpportunities(snapshot?.opportunities ?? NO_RECORDS), [snapshot]);
  const term = query.trim().toLowerCase();
  const parents = new Map((snapshot?.accounts ?? []).map(account => [account.id, account.name]));
  // A rep can own a deal on an account managed by a teammate.
  for (const deal of snapshot?.opportunities ?? []) {
    if (deal.accountId && deal.accountName && !parents.has(deal.accountId)) parents.set(deal.accountId, deal.accountName);
  }
  const entries = [...parents].flatMap(([id, name]) => {
    const account = { id, name };
    const matches = account.name.toLowerCase().includes(term);
    const opportunities = (byAccount.get(account.id) ?? []).filter(deal => matches || deal.name.toLowerCase().includes(term));
    return matches || opportunities.length ? [{ account, opportunities }] : [];
  });
  const openRecord = (object: 'Account' | 'Opportunity', id: string) => {
    if (snapshot) openPage(salesRecordPath(object, connectionOf(snapshot.org), id));
  };

  return <div className="sf-sales-sidebar">
    <style>{SALES_MODE_STYLES}</style>
    {!viewProfile && ([
      ['today', 'Today', LayoutDashboard],
      ['pipeline', 'Pipeline', BriefcaseBusiness],
      ['accounts', 'Accounts', Building2],
    ] as const).map(([id, label, Icon]) =>
      <button key={id} type="button" className={`nav-item ${!route.record && route.page === id ? 'active' : ''}`}
        aria-current={!route.record && route.page === id ? 'page' : undefined} onClick={() => openPage(salesPagePath(id, route.orgId))}>
        <Icon size={15} aria-hidden="true" /><span className="nav-item-label">{label}</span>
      </button>
    )}
    {viewProfile && !snapshot && <section className="sf-sales-tree">
      <h2>Accounts and opportunities</h2>
      {!orgId ? <button type="button" className="nav-item" onClick={() => openPage('accounts')}>Choose a Sales org</button>
        : error ? <><p className="sf-sales-muted">{error}</p><button type="button" className="nav-item" onClick={() => void refresh()}>Retry accounts</button></>
        : <p className="sf-sales-muted" role="status">Loading accounts…</p>}
    </section>}
    {!!snapshot && <div className="sf-sales-tree">
      <h2>{scope === 'mine' ? 'My accounts and opportunities' : 'Accounts and opportunities'}</h2>
      <label className="sf-sales-search"><Search size={14} aria-hidden="true" />
        <input aria-label="Find account or opportunity" placeholder="Find account or opportunity" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {entries.slice(0, term ? 20 : 8).map(({ account, opportunities }) => {
        const activeAccount = route.record?.object === 'Account' && sameSalesId(route.record.id, account.id);
        const activeDeal = route.record?.object === 'Opportunity' && opportunities.some(deal => sameSalesId(deal.id, route.record?.id));
        const open = expanded.has(account.id) || activeAccount || activeDeal || Boolean(term);
        return <div key={account.id}>
          <div className="sf-sales-tree-row">
            {opportunities.length > 0 && <button type="button" className="sf-sales-disclosure" aria-expanded={open}
              aria-label={`Toggle opportunities for ${account.name}`} onClick={() => setExpanded(previous => {
                const next = new Set(previous);
                if (next.has(account.id)) next.delete(account.id); else next.add(account.id);
                return next;
              })}>{open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>}
            <button type="button" className={`nav-item ${activeAccount ? 'active' : ''}`} title={account.name} aria-current={activeAccount ? 'page' : undefined} onClick={() => openRecord('Account', account.id)}>
              <Building2 size={14} /><span className="nav-item-label">{account.name}</span>
            </button>
          </div>
          {open && opportunities.length > 0 && <div className="sf-sales-tree-deals">
            {opportunities.map(deal => {
              const selected = route.record?.object === 'Opportunity' && sameSalesId(route.record.id, deal.id);
              return <button key={deal.id} type="button" title={deal.name} aria-current={selected ? 'page' : undefined}
                className={`nav-item ${selected ? 'active' : ''}`} onClick={() => openRecord('Opportunity', deal.id)}>
                <BriefcaseBusiness size={12} /><span className="nav-item-label">{deal.name}</span>
              </button>;
            })}
          </div>}
        </div>;
      })}
      {!entries.length && <p className="sf-sales-muted">{term ? 'No accounts match.' : 'No accounts or opportunities in this scope.'}</p>}
    </div>}
  </div>;
}

export function SalesWorkMode({ pluginId, subPath, viewProfile }: PageProps) {
  const navigate = useZccNavigate() as SalesNavigate;
  const route = salesRoute(subPath);
  const [scope, setScope] = useSalesRecordScope(viewProfile?.id);
  const { orgs, snapshot, busy, error, refresh } = useSalesModeData(pluginId, route.orgId ?? viewProfile?.connectionId, scope, route.record);
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const [notice, setNotice] = useState('');
  const today = useToday();
  const openPage: NavigatePage = next => navigate.toPluginPanel(SALES_PAGE_ID, { subPath: next });
  const record = route.record;
  const deal = record?.object === 'Opportunity' ? snapshot?.opportunities.find(row => sameSalesId(row.id, record.id)) : undefined;
  const account = record?.object === 'Account' ? snapshot?.accounts.find(row => sameSalesId(row.id, record.id)) : undefined;
  const item = deal ?? account;
  const key = snapshot && record && item ? salesRecordPath(record.object, connectionOf(snapshot.org), item.id) : null;

  useEffect(() => {
    if (!route.orgId) {
      const org = viewProfile ? orgs?.find(entry => entry.id === viewProfile.connectionId)
        : orgs?.find(entry => entry.id === preferredOrg()) ?? (orgs?.length === 1 ? orgs[0] : undefined);
      if (org) navigate.toPluginPanel(SALES_PAGE_ID, { subPath: salesRouteDestination(route, org.id), replace: true });
    } else if (snapshot && !viewProfile) rememberOrg(connectionOf(snapshot.org));
  }, [navigate, orgs, route.page, route.filter, route.orgId, snapshot, viewProfile]);

  useRecordContext(navigate, key, item?.name);

  useEffect(() => {
    setNotice('');
    setSearch('');
    setStage('');
  }, [subPath]);

  function startThread(instruction: string) {
    if (!item || !snapshot || !record || !key) return;
    const prompt = recordDraftPrompt(instruction, { object: record.object, orgId: snapshot.org.id, ...(snapshot.org.connectionId ? {connectionId: snapshot.org.connectionId} : {}), orgLabel: snapshot.org.label, fields: item });
    if (!navigate.openPanelAgent({ title: item.name, draft: { prompt: navigate.setPageContext ? instruction : prompt, view: key } })) {
      navigate.toCompose({ initialPrompt: prompt, focusPrompt: true });
    }
  }

  const selectOrg = <ProfileOrgPicker orgs={orgs} connectionId={route.orgId ?? viewProfile?.connectionId} onChange={id => {
    viewProfile?.setConnection(id);
    openPage(salesRouteDestination(route, id));
  }} />;
  const refreshButton = <button className="sf-sales-button" type="button" disabled={busy} onClick={() => void refresh()}>
    <RefreshCw size={14} /> Refresh
  </button>;

  const openDeal = (row: SalesOpportunity) => {
    if (snapshot) openPage(salesRecordPath('Opportunity', connectionOf(snapshot.org), row.id));
  };

  function recordView(data: SalesSnapshot, subject: SalesAccount | SalesOpportunity, recordKey: string, object: 'Account' | 'Opportunity') {
    return <div className="sf-sales-record">
      <div className="sf-sales-record-main">
        <div className="sf-sales-card sf-sales-highlights">
          <div className="sf-sales-breadcrumb">
            <button type="button" className="sf-sales-link" onClick={() => openPage(salesPagePath(route.page, connectionOf(data.org)))}>
              <ArrowLeft size={13} /> {object === 'Account' ? 'Accounts' : 'Pipeline'}
            </button>
            {deal?.accountId && <button type="button" className="sf-sales-link" onClick={() => openPage(salesRecordPath('Account', connectionOf(data.org), deal.accountId))}>
              <ChevronRight size={13} /> {deal.accountName}
            </button>}
          </div>
          <Heading title={subject.name} caption={`${object} · ${data.org.label}`}
            icon={object === 'Account' ? <Building2 size={21} /> : <BriefcaseBusiness size={21} />}
            tone={object === 'Account' ? 'teal' : 'violet'}
            actions={<>
              {navigate.pinTab && <button type="button" className="sf-sales-button" onClick={() => {
                if (!navigate.pinTab?.({ itemKey: recordKey, title: subject.name.slice(0, 120), icon: object === 'Account' ? 'Building2' : 'BriefcaseBusiness' })) {
                  setNotice('Choose a project before pinning this record.');
                } else setNotice('');
              }}><Pin size={14} /> Pin tab</button>}
              <button type="button" className="sf-sales-button primary" onClick={() => startThread('Help me with this Salesforce record.')}>
                <Plus size={15} /> New thread
              </button>
            </>} />
          {deal && <dl className="sf-sales-facts">
            <div><dt>Stage</dt><dd><Stage>{deal.stage}</Stage></dd></div>
            <div><dt>Amount</dt><dd>{deal.amount || '—'}</dd></div>
            <div><dt>Close date</dt><dd>{dateLabel(deal.closeDate)}</dd></div>
          </dl>}
        </div>
        {notice && <p role="status">{notice}</p>}
        {deal && <section className="sf-sales-card sf-sales-section">
          <h2>Deal brief</h2>
          <dl className="sf-sales-brief">
            <div><dt>Next step</dt><dd>{deal.nextStep || 'No next step in Salesforce.'}</dd></div>
            <div><dt>Owner</dt><dd>{deal.owner || '—'}</dd></div>
            <div><dt>Last activity</dt><dd>{dateLabel(deal.lastActivity)}</dd></div>
            <div><dt>Probability</dt><dd>{deal.probability === null ? '—' : `${deal.probability}%`}</dd></div>
          </dl>
        </section>}
        {account && <section className="sf-sales-card sf-sales-section">
          <h2>Open opportunities</h2>
          <OpportunityTable rows={data.opportunities.filter(row => row.accountId === account.id)} open={openDeal} today={today} />
        </section>}
        <RecordBotActions profile={viewProfile} navigate={navigate} object={object} recordKey={recordKey} orgLabel={data.org.label} />
        <section className="sf-sales-section">
          <h2>Work with an agent</h2>
          <div className="sf-sales-actions">
            <button type="button" className="sf-sales-button" onClick={() => startThread('Prepare a meeting brief with a suggested agenda and open questions.')}><CalendarDays size={15} /> Prep for meeting</button>
            <button type="button" className="sf-sales-button" onClick={() => startThread('Draft a follow-up and leave placeholders for details that still need confirmation.')}><SquarePen size={15} /> Draft follow-up</button>
          </div>
        </section>
      </div>
      {viewProfile?.showContext !== false && <aside className="sf-sales-card sf-sales-section sf-sales-context" aria-label="Record context">
        <h2>Record context</h2>
        <strong>{subject.name}</strong>
        <p className="sf-sales-muted">{deal?.accountName || object}</p>
        <dl>
          <div><dt>Salesforce org</dt><dd>{data.org.label}</dd></div>
          {deal && <div><dt>Next step</dt><dd>{deal.nextStep || 'No next step in Salesforce.'}</dd></div>}
          {account?.industry && <div><dt>Industry</dt><dd>{account.industry}</dd></div>}
        </dl>
        <a className="sf-sales-button" href={`${data.org.origin}/lightning/r/${object}/${subject.id}/view`} target="_blank" rel="noreferrer">
          Open in Salesforce <ExternalLink size={13} />
        </a>
      </aside>}
    </div>;
  }

  function listView(data: SalesSnapshot) {
    if (route.page === 'accounts') {
      const rows = data.accounts.filter(entry => entry.name.toLowerCase().includes(search.trim().toLowerCase()));
      const related = accountOpportunities(data.opportunities);
      return <section className="sf-sales-card sf-sales-list">
        <div className="sf-sales-toolbar"><label className="sf-sales-search"><Search size={15} />
          <input aria-label="Search accounts" placeholder="Search accounts" value={search} onChange={event => setSearch(event.target.value)} />
        </label></div>
        <p className="sf-sales-count">{rows.length} {rows.length === 1 ? 'account' : 'accounts'}</p>
        {rows.map(entry => <button type="button" className="sf-sales-row" key={entry.id} onClick={() => openPage(salesRecordPath('Account', connectionOf(data.org), entry.id))}>
          <Building2 size={15} /><span>{entry.name}</span><small>{related.get(entry.id)?.length ?? 0} open</small><ChevronRight size={14} />
        </button>)}
        {!rows.length && <p className="sf-sales-empty">{search ? 'No accounts match.' : scope === 'mine' ? 'You own no accounts in this org.' : 'No visible accounts in this org.'}</p>}
      </section>;
    }
    if (route.page === 'pipeline') {
      const stages = [...new Set(data.opportunities.map(row => row.stage).filter(Boolean))].sort();
      const rows = salesOpportunityFilter(data.opportunities, { search, stage, filter: route.filter, today });
      return <section className="sf-sales-card sf-sales-list">
        <div className="sf-sales-toolbar">
          <label className="sf-sales-search"><Search size={15} /><input aria-label="Search pipeline" placeholder="Search opportunities" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <SalesforcePicklist ariaLabel="Opportunity stage" value={stage} onChange={setStage} searchPlaceholder="Search stages…"
            options={[{ value: '', label: 'All stages' }, ...stages.map(value => ({ value, label: value }))]} />
          <SalesforcePicklist ariaLabel="Pipeline filter" value={route.filter ?? ''} searchable={false}
            options={[{ value: '', label: 'All open' }, { value: 'missing', label: 'Missing next step' }, { value: 'overdue', label: 'Past close date' }]}
            onChange={filter => openPage(salesPagePath('pipeline', connectionOf(data.org), filter || undefined))} />
        </div>
        <p className="sf-sales-count">{rows.length} of {data.opportunities.length} opportunities</p>
        <OpportunityTable rows={rows} open={openDeal} today={today} scrollLabel="Pipeline opportunities" />
      </section>;
    }

    const missing = data.opportunities.filter(row => !row.nextStep);
    const overdue = data.opportunities.filter(row => isPastClose(row, today));
    const attention = [...new Map([...missing.slice(0, 4), ...overdue].map(row => [row.id, row])).values()].slice(0, 6);
    return <>
      <div className="sf-sales-metrics">{([
        ['Open opportunities', data.opportunities.length, undefined],
        ['Missing a next step', missing.length, 'missing'],
        ['Past close date', overdue.length, 'overdue'],
      ] as const).map(([label, count, filter]) => <button key={label} type="button" className="sf-sales-card sf-sales-metric"
        onClick={() => openPage(salesPagePath('pipeline', connectionOf(data.org), filter))}>
        <span>{label}</span><strong>{count}</strong><ChevronRight size={14} aria-hidden="true"/>
      </button>)}</div>
      <div className="sf-sales-day-layout">
      <SalesAgenda key={[connectionOf(data.org), scope, today].join('/')} org={data.org} today={today} scope={scope} opportunities={data.opportunities} pluginId={pluginId}
        openDeal={id => openPage(salesRecordPath('Opportunity', connectionOf(data.org), id))}/>
      <section className="sf-sales-card sf-sales-attention">
        <div className="sf-cockpit-head"><h2>Needs attention</h2>
          <button type="button" className="sf-sales-link" onClick={() => openPage(salesPagePath('pipeline', connectionOf(data.org)))}>Open pipeline <ArrowRight size={13} /></button>
        </div>
        {attention.map(row => <button type="button" className="sf-sales-row" key={row.id} onClick={() => openDeal(row)}>
          <CircleAlert size={16} className="sf-sales-warn" />
          <span><b>{row.name}</b><small>{[row.accountName, row.nextStep ? 'Past close date' : 'Next step missing'].filter(Boolean).join(' · ')}</small></span><ChevronRight size={14} />
        </button>)}
        {!attention.length && <p className="sf-sales-empty">No open opportunities need attention.</p>}
      </section></div>
    </>;
  }

  const title = { today: 'Today', pipeline: 'Pipeline', accounts: 'Accounts' }[route.page];
  const Icon = { today: LayoutDashboard, pipeline: BriefcaseBusiness, accounts: Building2 }[route.page];
  return <div className={`sf-sales-mode${route.page === 'pipeline' && !record ? ' sf-sales-pipeline' : ''}`}>
    <style>{SALES_MODE_STYLES}</style>
    <div className="sf-sales-content">
      {error && <p className="sf-sales-error" role="alert">{error}</p>}
      {snapshot?.truncated && <p className="sf-sales-muted">Showing up to 150 accounts and 150 open opportunities.</p>}
      {snapshot && item && record && key ? recordView(snapshot, item, key, record.object) : <>
        <Heading title={title} icon={<Icon size={21} />} tone={route.page === 'pipeline' ? 'violet' : route.page === 'accounts' ? 'teal' : 'blue'}
          caption={snapshot ? `Salesforce · Read ${new Date(snapshot.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Salesforce'}
          actions={<><SalesforcePicklist ariaLabel="Sales record scope" value={scope} onChange={setScope} searchable={false}
            options={[{ value: 'mine', label: 'My records' }, { value: 'all', label: 'All visible records' }]} />
            {selectOrg}{refreshButton}</>} />
        {snapshot ? (record ? <p className="sf-sales-empty" role="status">This Salesforce record is unavailable.</p> : listView(snapshot))
          : !error && <p className="sf-sales-empty" role="status">{busy ? 'Loading Salesforce…' : 'Choose a connected Salesforce org.'}</p>}
        {!snapshot && route.page === 'today' && <SalesAgenda pluginId={pluginId} scope={scope} today={today} opportunities={[]} openDeal={() => {}}/>}
      </>}
    </div>
  </div>;
}
