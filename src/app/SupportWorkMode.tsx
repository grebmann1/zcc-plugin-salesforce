import { CockpitCanvas, CockpitStencil, createCockpitLayout } from '@zana-ai/zcc-ui/cockpit-canvas';
import { calendarAgendaPresentation } from '@zana-ai/zcc-ui/calendar-agenda';
import { GoogleCalendarAgenda } from './GoogleCalendarAgenda.js';
import { useEffect, useId, useState } from 'react';
import {
  ArrowLeft, BookOpen, CircleAlert, ChevronRight, ExternalLink, Headset, Inbox, Layers, Pin,
  Plus, RefreshCw, Search, SquarePen, Users,
} from 'lucide-react';
import { useZccNavigate } from '@zana-ai/zcc-plugin-sdk/app';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';
import { ProfileOrgPicker } from './ProfileOrgPicker.js';
import { RecordBotActions } from './RecordBotActions.js';
import { connectionOf } from '../../lib/profile-records.js';
import type { CaseDetail, CaseList, KnowledgeList, QueueList, SupportCase } from '../../lib/support-view.js';
import type { SalesOrg } from '../../lib/sales-view.js';
import { type PageContextNavigation, profileDestinationPath, useProfileRpc, useRecordContext, type ProfilePageProps, type ProfileSidebarProps } from './profile-data.js';
import { recordDraftPrompt } from './sales-mode-model.js';
import { SALES_MODE_STYLES } from './sales-mode-styles.js';
import { casePath, queuePath, supportDestinationPath, supportRoute } from './support-mode-model.js';

type Navigate = ReturnType<typeof useZccNavigate> & PageContextNavigation & {
  pinTab?(item: { itemKey: string; title: string; icon?: string }): boolean;
};
const supportPages = { queue: ['My queue', Headset], escalations: ['Escalations', CircleAlert], knowledge: ['Knowledge', BookOpen] } as const;
const instant = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateLabel = (value: string) => Number.isFinite(Date.parse(value)) ? instant.format(new Date(value)) : '—';

export function SupportWorkModeSidebar({ pluginId, subPath, openPage, viewProfile, active: onPage = true }: ProfileSidebarProps) {
  const route = supportRoute(subPath);
  const orgId = route.orgId ?? viewProfile?.connectionId;
  const list = useProfileRpc<QueueList>(pluginId, 'support.queues', orgId ? { orgId } : null);
  const groups = list.value?.queues ?? [];
  return <div className="sf-sales-sidebar"><style>{SALES_MODE_STYLES}</style>
    {!viewProfile && Object.entries(supportPages).map(([key, [label, Icon]]) =>
      <button key={key} className={`nav-item ${onPage && route.page === key ? 'active' : ''}`} type="button"
        onClick={() => openPage(profileDestinationPath(key, orgId))}><Icon size={15} /><span>{label}</span></button>)}
    {viewProfile && !orgId && <section className="sf-sales-tree"><h2>Case queues</h2>
      <button type="button" className="nav-item" onClick={() => openPage('queue')}>Choose a Support org</button></section>}
    {orgId && <section className="sf-sales-tree"><h2>Case queues</h2>
      {[
        { id: 'mine', name: 'Assigned to me', icon: Inbox }, { id: 'all', name: 'All open cases', icon: Layers },
        ...groups.map(group => ({ ...group, icon: Users })),
      ].map(({ id, name, icon: Icon }) => {
        const active = onPage && route.page === 'queue' && !route.recordId && route.filter === id;
        return <button type="button" key={id} className={`nav-item ${active ? 'active' : ''}`}
          aria-current={active ? 'page' : undefined} onClick={() => openPage(queuePath(orgId, id))}>
          <Icon size={14} /><span className="nav-item-label">{name}</span></button>;
      })}
      {list.error && <p className="sf-sales-muted">{list.error}</p>}
    </section>}
  </div>;
}

function CaseRecord({ detail, navigate, openPage, showContext, viewProfile }: {
  viewProfile?: ProfilePageProps['viewProfile']; detail: CaseDetail; navigate: Navigate; openPage(path: string): void; showContext: boolean;
}) {
  const [notice, setNotice] = useState('');
  const { record, org } = detail;
  const key = record && casePath(connectionOf(org), record.id);
  useRecordContext(navigate, key, record ? `Case ${record.number} · ${record.subject}` : undefined);
  if (!record || !key) return <p role="status" className="sf-sales-empty">This Salesforce case is unavailable.</p>;
  const subject = record;
  function draft(instruction: string) {
    const prompt = recordDraftPrompt(instruction, {
      object: 'Case', orgId: org.id, ...(org.connectionId ? {connectionId: org.connectionId} : {}), orgLabel: org.label, fields: { ...subject, description: detail.description, milestone: detail.milestone },
    });
    if (!navigate.openPanelAgent({ title: `Case ${subject.number}`, draft: { prompt: navigate.setPageContext ? instruction : prompt, view: key! } })) {
      navigate.toCompose({ initialPrompt: prompt, focusPrompt: true });
    }
  }
  return <div className="sf-sales-record"><div className="sf-sales-record-main">
    <section className="sf-sales-card sf-sales-highlights">
      <div className="sf-sales-breadcrumb"><button type="button" className="sf-sales-link" onClick={() => openPage(queuePath(connectionOf(org), 'mine'))}><ArrowLeft size={14} /> My queue</button></div>
      <header className="sf-sales-heading"><span className="sf-sales-icon" data-tone="teal"><Headset size={21} /></span>
        <div className="sf-sales-heading-copy"><h1>{record.subject}</h1><p>Case {record.number} · {org.label}</p></div>
        <div className="sf-sales-actions">
          {navigate.pinTab && <button type="button" className="sf-sales-button" onClick={() =>
            setNotice(navigate.pinTab?.({ itemKey: key, title: `Case ${record.number}`, icon: 'Headset' }) ? 'Case pinned.' : 'Choose a project before pinning this case.')}>
            <Pin size={14} /> Pin tab</button>}
          <button type="button" className="sf-sales-button primary" onClick={() => draft('Help me with this Salesforce case.')}><Plus size={15} /> New thread</button>
        </div>
      </header>
      <dl className="sf-sales-facts"><div><dt>Status</dt><dd><span className="sf-sales-stage">{record.status || '—'}</span></dd></div>
        <div><dt>Priority</dt><dd>{record.priority || '—'}</dd></div><div><dt>Owner</dt><dd>{record.owner || '—'}</dd></div></dl>
    </section>
    {notice && <p role="status">{notice}</p>}
    <section className="sf-sales-card sf-sales-section"><h2>Case description</h2><p className="sf-support-description">{detail.description || 'No description in Salesforce.'}</p></section>
    <RecordBotActions profile={viewProfile} navigate={navigate} object="Case" recordKey={key} orgLabel={org.label} />
    <section className="sf-sales-section"><h2>Work with an agent</h2><div className="sf-sales-actions">
      <button type="button" className="sf-sales-button" onClick={() => draft('Draft a reply to the customer about this case. Leave placeholders for any missing facts.')}><SquarePen size={15} /> Draft reply</button>
      <button type="button" className="sf-sales-button" onClick={() => draft('Prepare an escalation brief for the team handling this case.')}><CircleAlert size={15} /> Prepare escalation</button>
    </div></section>
  </div>{showContext && <aside className="sf-sales-card sf-sales-section sf-sales-context" aria-label="Case context">
    <h2>Case context</h2><dl>
      <div><dt>Customer</dt><dd>{record.account || '—'}</dd></div>
      <div><dt>Origin</dt><dd>{record.origin || '—'}</dd></div>
      <div><dt>Last updated</dt><dd>{dateLabel(record.updated)}</dd></div>
      {detail.milestone && <div><dt>{detail.milestone.label}</dt><dd>{dateLabel(detail.milestone.due)}</dd></div>}
      <div><dt>Salesforce org</dt><dd>{org.label}</dd></div>
    </dl><a className="sf-sales-button" href={`${org.origin}/lightning/r/Case/${record.id}/view`} target="_blank" rel="noreferrer">Open in Salesforce <ExternalLink size={13}/></a>
  </aside>}</div>;
}

function CaseQueue({ cases, openCase }: { cases: SupportCase[]; openCase(id: string): void }) {
  const listId = useId();
  const escalated = cases.filter(row => row.escalated);
  const other = cases.filter(row => !row.escalated);
  return <>{[
    { heading: 'Escalated', rows: escalated },
    { heading: escalated.length ? 'Other open cases' : 'Open cases', rows: other },
  ].filter(group => group.rows.length).map(({ heading, rows }) => <section className="sf-case-group" key={heading}>
    <h2>{heading} <span>{rows.length}</span></h2>
    <ul>{rows.map(row => <li key={row.id}>
      <button type="button" className="sf-case-entry" aria-label={row.subject} aria-describedby={listId + row.id + '-case ' + listId + row.id + '-traits'} onClick={() => openCase(row.id)}>
        <span className="sf-case-symbol" data-escalated={Boolean(row.escalated)} aria-hidden="true">
          {row.escalated ? <CircleAlert size={16}/> : <Inbox size={16}/>}</span>
        <span className="sf-case-copy"><strong>{row.subject}</strong><small id={listId + row.id + '-case'}>Case {row.number}{row.account && ' · ' + row.account}</small></span>
        <span className="sf-case-traits" id={listId + row.id + '-traits'}>{row.priority && <span>{row.priority} priority</span>}{row.status && <span className="sf-sales-stage">{row.status}</span>}</span>
        <ChevronRight size={14} aria-hidden="true"/>
      </button>
    </li>)}</ul>
  </section>)}</>;
}

function Knowledge({ data, term }: { data: KnowledgeList; term: string }) {
  if (!data.available) return <p className="sf-sales-empty">Published Knowledge articles are unavailable for this Salesforce connection.</p>;
  const visible = data.articles.filter(article => `${article.title} ${article.summary}`.toLowerCase().includes(term));
  return <>{data.more && <p className="sf-sales-count">Searching the 150 most recently published articles.</p>}
    {visible.map(article => <a key={article.id} className="sf-sales-row sf-support-article" target="_blank" rel="noreferrer" href={`${data.org.origin}/${article.id}`}>
      <BookOpen size={16} /><span><b>{article.title}</b><small>{article.summary}</small></span><ExternalLink size={14} /></a>)}
    {!visible.length && <p className="sf-sales-empty">{term ? 'No articles match your search.' : 'No published articles.'}</p>}</>;
}

const supportLayout = createCockpitLayout({
  summary: { id: 'summary', height: 169, narrowHeight: 220 },
  main: [{ id: 'queue', height: 470 }],
  side: [{ id: 'agenda', height: 525, narrowHeight: 368 }],
});

export function SupportWorkMode({ pluginId, subPath, viewProfile }: ProfilePageProps) {
  const navigate = useZccNavigate() as Navigate;
  const route = supportRoute(subPath);
  const orgId = route.orgId ?? viewProfile?.connectionId;
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState('');
  const openPage = (path: string) => navigate.toPluginPanel('support', { subPath: path });
  const orgs = useProfileRpc<SalesOrg[]>(pluginId, 'sales.orgs', {}, version);
  const knowledge = route.page === 'knowledge';
  const detail = useProfileRpc<CaseDetail>(pluginId, 'support.case', orgId && route.recordId ? { orgId, recordId: route.recordId } : null, version);
  const cases = useProfileRpc<CaseList>(pluginId, 'support.cases', orgId && !route.recordId && !knowledge ? { orgId, filter: route.filter } : null, version, true);
  const articles = useProfileRpc<KnowledgeList>(pluginId, 'support.knowledge', orgId && knowledge ? { orgId } : null, version, true);
  const groups = useProfileRpc<QueueList>(pluginId, 'support.queues', orgId && route.page === 'queue' && !route.recordId ? { orgId } : null, version);
  const resource = route.recordId ? detail : knowledge ? articles : cases;
  const loadingList = (resource.busy || !orgId && orgs.busy) && !resource.value;
  useEffect(() => { setSearch(''); }, [subPath]);
  const [pageTitle, Icon] = supportPages[route.page];
  const queueName = route.filter === 'all' ? 'All open cases' : route.filter === 'queued' ? 'Queue-owned cases' : groups.value?.queues.find(group => group.id === route.filter)?.name;
  const title = route.page === 'queue' ? queueName ?? pageTitle : pageTitle;
  const term = search.trim().toLowerCase();
  const visible = cases.value?.cases.filter(row => `${row.number} ${row.subject} ${row.account}`.toLowerCase().includes(term)) ?? [];
  const actions = (
    <div className="sf-sales-actions">
      <ProfileOrgPicker orgs={orgs.value} connectionId={orgId} onChange={id => {
        viewProfile?.setConnection(id);
        const destination = route.filter === 'all' ? 'all-open' : route.filter === 'queued' ? 'queued' : route.page;
        openPage(supportDestinationPath(destination, id));
      }} />
      <button type="button" className="sf-sales-button" disabled={resource.busy || orgs.busy} onClick={() => setVersion(value => value + 1)}><RefreshCw size={14} /> Refresh</button>
    </div>
  );
  const listing = <>
    {orgs.error && <p className="sf-sales-error" role="alert">{orgs.error}</p>}
    {resource.error ? <p className="sf-sales-error" role="alert">{resource.error}</p> : !orgId && !loadingList ?
      <p className="sf-sales-empty" role="status">Choose a connected Salesforce org.</p>
      : <section className="sf-sales-card sf-sales-list">
        <div className="sf-sales-toolbar">
          <label className="sf-sales-search"><Search size={15} /><input aria-label={knowledge ? 'Search articles' : 'Search cases'} placeholder={knowledge ? 'Search articles' : 'Search cases'} disabled={loadingList} value={search} onChange={event => setSearch(event.target.value)} /></label>
          {route.page === 'queue' && orgId && <SalesforcePicklist ariaLabel="Case queue" value={route.filter} searchPlaceholder="Search queues…"
            options={[{ value: 'mine', label: 'Assigned to me' }, { value: 'all', label: 'All open cases' }, { value: 'queued', label: 'Queue-owned cases' },
              ...(groups.value?.queues ?? []).map(group => ({ value: group.id, label: group.name }))]}
            onChange={value => openPage(queuePath(orgId, value))} />}
        </div>
        {cases.value && <p className="sf-sales-count">{visible.length} {visible.length === 1 ? 'case' : 'cases'}{cases.value.more ? ' · Most recent 150' : ''}</p>}
        <div className="zcc-cockpit-scroll" role="region" aria-label={knowledge ? 'Article results' : 'Case results'} tabIndex={0}>
          {loadingList && <CockpitStencil label={route.recordId ? 'Loading case…' : knowledge ? 'Loading articles…' : 'Loading cases…'}
            className="sf-cockpit-loading" rows={route.recordId ? 3 : 5} />}
          {articles.value && <Knowledge data={articles.value} term={term} />}
          {cases.value && orgId && <>
            {visible.length ? <CaseQueue cases={visible} openCase={id => openPage(casePath(orgId, id))}/> : <p className="sf-sales-empty">{term ? 'No cases match your search.' : route.page === 'escalations' ? 'No open escalations.' : 'No open cases in this queue.'}</p>}
          </>}
        </div>
      </section>}
  </>;
  if (route.page === 'queue' && !route.recordId) {
    const summary = <header className="sf-sales-hero sf-support-hero zcc-cockpit-panel">
      <div className="sf-sales-hero-art" aria-hidden="true"><span className="sf-sales-hero-trace" /></div>
      <div className="sf-sales-hero-main">
        <p>Salesforce Support</p>
        <h1>{title}</h1>
        {actions}
      </div>
      {(cases.value || loadingList) && <div className="sf-sales-hero-summary">
        <p>{cases.value?.more ? 'Most recent open cases' : 'Open cases in this queue'}</p>
        {cases.value ? <strong>{cases.value.cases.length}{cases.value.more ? '+' : ''}</strong>
          : <CockpitStencil label="Loading case count…" variant="metric" />}
      </div>}
    </header>;
    return <div className="sf-sales-mode sf-sales-today">
      <style>{SALES_MODE_STYLES}</style>
      <CockpitCanvas label="Support canvas" className="sf-sales-cockpit"
        storageKey={`salesforce:support-canvas:v1:${viewProfile?.id ?? 'support'}`} defaultLayout={supportLayout}
        cards={[
          { id: 'summary', title: 'Support summary', minWidth: 230, minHeight: 135, render: () => summary },
          { id: 'queue', title: 'Case queue', minWidth: 250, minHeight: 230, render: () => (
            <section className="sf-sales-card sf-support-queue zcc-cockpit-panel" aria-label="Case queue">
              <header className="sf-cockpit-head"><h2>Cases</h2></header>
              {listing}
            </section>
          ) },
          { id: 'agenda', title: 'Agenda', minWidth: 235, minHeight: 310,
            render: size => <GoogleCalendarAgenda compact={calendarAgendaPresentation(size) === 'list'} /> },
        ]} />
    </div>;
  }
  return <div className="sf-sales-mode"><style>{SALES_MODE_STYLES}</style><div className="sf-sales-content">
    {detail.value ? <CaseRecord key={route.recordId} detail={detail.value} viewProfile={viewProfile} navigate={navigate} openPage={openPage} showContext={viewProfile?.showContext !== false} /> : <>
      <header className="sf-sales-heading">
        <span className="sf-sales-icon" data-tone="teal"><Icon size={21} /></span>
        <div className="sf-sales-heading-copy"><h1>{route.recordId ? 'Case' : title}</h1><p>Salesforce Support</p></div>
        {actions}
      </header>
      {listing}
    </>}
  </div></div>;
}
