import { useEffect, useState } from 'react';
import {
  ArrowLeft, BookOpen, CircleAlert, Cloud, ExternalLink, Headset, Inbox, Layers, Pin,
  Plus, RefreshCw, Search, SquarePen, Users,
} from 'lucide-react';
import { useZccNavigate } from '@zana-ai/zcc-plugin-sdk/app';
import { RecordBotActions } from './RecordBotActions.js';
import { connectionOf } from '../../lib/profile-records.js';
import type { CaseDetail, CaseList, KnowledgeList, QueueList } from '../../lib/support-view.js';
import type { SalesOrg } from '../../lib/sales-view.js';
import { type PageContextNavigation, profileDestinationPath, selectedConnection, useProfileRpc, useRecordContext, type ProfilePageProps, type ProfileSidebarProps } from './profile-data.js';
import { recordDraftPrompt } from './sales-mode-model.js';
import { SALES_MODE_STYLES } from './sales-mode-styles.js';
import { casePath, queuePath, supportDestinationPath, supportRoute } from './support-mode-model.js';

type Navigate = ReturnType<typeof useZccNavigate> & PageContextNavigation & {
  pinTab?(item: { itemKey: string; title: string; icon?: string }): boolean;
};
const supportPages = { queue: ['My queue', Headset], escalations: ['Escalations', CircleAlert], knowledge: ['Knowledge', BookOpen] } as const;
const instant = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateLabel = (value: string) => Number.isFinite(Date.parse(value)) ? instant.format(new Date(value)) : '—';

export function SupportWorkModeSidebar({ pluginId, subPath, openPage, viewProfile }: ProfileSidebarProps) {
  const route = supportRoute(subPath);
  const orgId = route.orgId ?? viewProfile?.connectionId;
  const list = useProfileRpc<QueueList>(pluginId, 'support.queues', orgId ? { orgId } : null);
  const groups = list.value?.queues ?? [];
  return <div className="sf-sales-sidebar"><style>{SALES_MODE_STYLES}</style>
    {!viewProfile && Object.entries(supportPages).map(([key, [label, Icon]]) =>
      <button key={key} className={`nav-item ${route.page === key ? 'active' : ''}`} type="button"
        onClick={() => openPage(profileDestinationPath(key, orgId))}><Icon size={15} /><span>{label}</span></button>)}
    {orgId && <section className="sf-sales-tree"><h2>Case queues</h2>
      {[
        { id: 'mine', name: 'Assigned to me', icon: Inbox }, { id: 'all', name: 'All open cases', icon: Layers },
        ...groups.map(group => ({ ...group, icon: Users })),
      ].map(({ id, name, icon: Icon }) => {
        const active = route.page === 'queue' && !route.recordId && route.filter === id;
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

function Knowledge({ data, term }: { data: KnowledgeList; term: string }) {
  if (!data.available) return <p className="sf-sales-empty">Published Knowledge articles are unavailable for this Salesforce connection.</p>;
  const visible = data.articles.filter(article => `${article.title} ${article.summary}`.toLowerCase().includes(term));
  return <>{data.more && <p className="sf-sales-count">Searching the 150 most recently published articles.</p>}
    {visible.map(article => <a key={article.id} className="sf-sales-row sf-support-article" target="_blank" rel="noreferrer" href={`${data.org.origin}/${article.id}`}>
      <BookOpen size={16} /><span><b>{article.title}</b><small>{article.summary}</small></span><ExternalLink size={14} /></a>)}
    {!visible.length && <p className="sf-sales-empty">{term ? 'No articles match your search.' : 'No published articles.'}</p>}</>;
}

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
  const cases = useProfileRpc<CaseList>(pluginId, 'support.cases', orgId && !route.recordId && !knowledge ? { orgId, filter: route.filter } : null, version);
  const articles = useProfileRpc<KnowledgeList>(pluginId, 'support.knowledge', orgId && knowledge ? { orgId } : null, version);
  const groups = useProfileRpc<QueueList>(pluginId, 'support.queues', orgId && route.page === 'queue' && !route.recordId ? { orgId } : null, version);
  const resource = route.recordId ? detail : knowledge ? articles : cases;
  useEffect(() => { setSearch(''); }, [subPath]);
  const [pageTitle, Icon] = supportPages[route.page];
  const queueName = route.filter === 'all' ? 'All open cases' : route.filter === 'queued' ? 'Queue-owned cases' : groups.value?.queues.find(group => group.id === route.filter)?.name;
  const title = route.page === 'queue' ? queueName ?? pageTitle : pageTitle;
  const term = search.trim().toLowerCase();
  const visible = cases.value?.cases.filter(row => `${row.number} ${row.subject} ${row.account}`.toLowerCase().includes(term)) ?? [];
  return <div className="sf-sales-mode"><style>{SALES_MODE_STYLES}</style><div className="sf-sales-content">
    {detail.value ? <CaseRecord key={route.recordId} detail={detail.value} viewProfile={viewProfile} navigate={navigate} openPage={openPage} showContext={viewProfile?.showContext !== false} /> : <>
      <header className="sf-sales-heading">
        <span className="sf-sales-icon" data-tone="teal"><Icon size={21} /></span>
        <div className="sf-sales-heading-copy"><h1>{route.recordId ? 'Case' : title}</h1><p>Salesforce Support</p></div>
        <div className="sf-sales-actions"><Cloud size={15} aria-hidden="true" />
          <select aria-label="Salesforce org" value={selectedConnection(orgs.value, orgId)} onChange={event => {
            const id = event.target.value || undefined;
            viewProfile?.setConnection(id);
            const destination = route.filter === 'all' ? 'all-open' : route.filter === 'queued' ? 'queued' : route.page;
            openPage(supportDestinationPath(destination, id));
          }}><option value="">Choose an org</option>{orgs.value?.map(org => <option key={org.id} value={org.id}>{org.label}</option>)}</select>
          <button type="button" className="sf-sales-button" disabled={resource.busy || orgs.busy} onClick={() => setVersion(value => value + 1)}><RefreshCw size={14} /> Refresh</button>
        </div>
      </header>
      {orgs.error && <p className="sf-sales-error" role="alert">{orgs.error}</p>}
      {resource.error ? <p className="sf-sales-error" role="alert">{resource.error}</p> : !orgId || resource.busy ?
        <p className="sf-sales-empty" role="status">{resource.busy || orgs.busy ? 'Loading Salesforce…' : 'Choose a connected Salesforce org.'}</p>
        : <section className="sf-sales-card sf-sales-list">
          <div className="sf-sales-toolbar">
            <label className="sf-sales-search"><Search size={15} /><input aria-label={knowledge ? 'Search articles' : 'Search cases'} placeholder={knowledge ? 'Search articles' : 'Search cases'} value={search} onChange={event => setSearch(event.target.value)} /></label>
            {route.page === 'queue' && <select aria-label="Case queue" value={route.filter} onChange={event => openPage(queuePath(orgId, event.target.value))}>
              <option value="mine">Assigned to me</option><option value="all">All open cases</option><option value="queued">Queue-owned cases</option>
              {groups.value?.queues.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>}
          </div>
          {articles.value && <Knowledge data={articles.value} term={term} />}
          {cases.value && <>
            <p className="sf-sales-count">{visible.length} {visible.length === 1 ? 'case' : 'cases'}{cases.value.more ? ' · Most recent 150' : ''}</p>
            {visible.length ? <div className="sf-sales-table-wrap"><table><thead><tr><th>Case</th><th>Priority</th><th>Status</th><th>Customer</th></tr></thead><tbody>
              {visible.map(row => <tr key={row.id}><td><button type="button" className="sf-sales-link" onClick={() => openPage(casePath(orgId, row.id))}>{row.subject}</button><small>Case {row.number}</small></td>
                <td>{row.priority || '—'}</td><td><span className="sf-sales-stage">{row.status || '—'}</span></td><td>{row.account || '—'}</td></tr>)}
            </tbody></table></div> : <p className="sf-sales-empty">{term ? 'No cases match your search.' : route.page === 'escalations' ? 'No open escalations.' : 'No open cases in this queue.'}</p>}
          </>}
        </section>}
    </>}
  </div></div>;
}
