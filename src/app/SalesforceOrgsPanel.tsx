import { FdeCockpit } from './FdeCockpit.js';
import { CockpitStencil } from '@zana-ai/zcc-ui/cockpit-canvas';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, ArrowLeft, Bot, Database, FileCode, FlaskConical, Home, Package } from 'lucide-react';
import { useZccNavigate } from '@zana-ai/zcc-plugin-sdk/app';
import type { HubProject } from '../../lib/hub-projects.js';
import type { WorkbenchView } from '../../lib/workbench-contract.js';
import { SalesforceProjectTab } from './SalesforceProjectTab.js';
import { OrgPicker } from './OrgPicker.js';
import { rememberProjectView } from './project-view.js';
import { queueAgentScriptOpen } from './agent-script-open.js';
import { useSalesforceCall } from './components/client.js';
import { HUB_STYLES } from './components/hub-styles.js';
import { SalesforcePanelFrame } from './components/ui.js';
import { useResource } from './components/use-resource.js';
import { readRecentAgents, type RecentAgent } from './recent-agents.js';
import { registerHubStudioProject } from './studio/studio-hub-context.js';
import type { ProfilePageProps } from './profile-data.js';

const PROJECT_KEY = 'salesforce:hub:project';
const TAB_ID = 'salesforce';

const ICONS = { Home, Bot, Database, FlaskConical, Package };
const TOOLS = {
  overview: { label: 'Project home', description: 'Target org, checks and recent activity.', icon: 'Home' },
  agentforce: { label: 'Agentforce Studio', description: 'Edit, preview, test and publish agents.', icon: 'Bot' },
  data: { label: 'Data', description: 'Objects, fields, SOQL and records.', icon: 'Database' },
  apex: { label: 'Apex & logs', description: 'Apex tests, debug logs and LWC.', icon: 'FlaskConical' },
  deployments: { label: 'Deployments', description: 'Deploy, retrieve and operation history.', icon: 'Package' },
} satisfies Record<WorkbenchView, { label: string; description: string; icon: keyof typeof ICONS }>;
const HUB_TOOL_ORDER = ['agentforce', 'data', 'apex', 'deployments', 'overview'] as const;
export const fdeDestinations = Object.entries(TOOLS).map(([id, { label, icon }]) => ({ id, label, icon }));

function readStoredProject(key: string): string {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function storeProject(key: string, projectId: string): void {
  try { localStorage.setItem(key, projectId); } catch { /* optional */ }
}

/** The id ends with the project name, which the host shows as "Ask about <name>." */
export function hubPanelScope(project: Pick<HubProject, 'id' | 'name'>): { id: string; projectId: string } {
  return { id: `${project.id}/${project.name.replace(/[\\/\u0000-\u001f\u007f]/g, ' ').trim() || 'project'}`, projectId: project.id };
}

const fileName = (path: string) => (path.split('/').pop() || path).replace(/\.agent$/i, '');

function ago(openedAt: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - openedAt) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

type HubProps = { pluginId: string; subPath?: string };

export function SalesforceOrgsPanel(props: HubProps) {
  return <ProjectHub {...props} panelId="orgs" projectKey={PROJECT_KEY} />;
}

export function SalesforceFdePanel({ pluginId, subPath, viewProfile }: ProfilePageProps) {
  const viewId = viewProfile?.id ?? 'salesforce/fde';
  const projectKey = 'salesforce:fde:project:' + viewId;
  return <ProjectHub key={projectKey} pluginId={pluginId} subPath={subPath} panelId="fde" projectKey={projectKey}
    cockpitLayoutKey={`salesforce:fde-canvas:v1:${viewId}`} />;
}

function ProjectHub({ pluginId, subPath, panelId, projectKey, cockpitLayoutKey }: HubProps & {
  panelId: 'orgs' | 'fde'; projectKey: string; cockpitLayoutKey?: string;
}) {
  const navigate = useZccNavigate();
  const title = panelId === 'fde' ? 'Salesforce FDE' : 'Salesforce';
  const activeView = HUB_TOOL_ORDER.find(id => id === subPath);
  const call = useSalesforceCall(pluginId);
  const listed = useResource<{ projects?: HubProject[] }>(call, 'hub.projects');
  const projects = useMemo(() => listed.data?.projects ?? [], [listed.data]);
  const [chosen, setChosen] = useState(() => readStoredProject(projectKey));
  const [recent, setRecent] = useState<RecentAgent[]>(readRecentAgents);
  useEffect(() => { if (!activeView) setRecent(readRecentAgents()); }, [activeView]);
  const [windowError, setWindowError] = useState<string | null>(null);

  // A remembered project that is gone falls back to the first Salesforce project.
  const project = projects.find(row => row.id === chosen) ?? projects[0] ?? null;
  useEffect(() => activeView === 'agentforce' && project ? registerHubStudioProject(project.id) : undefined, [activeView, project?.id]);
  useEffect(() => { setWindowError(null); }, [project?.id]);
  // The hub is a global page: name the chosen project so its side-panel
  // conversations run there, not in the default project. The embedded Studio
  // names its own open file instead. Layout effects order this cleanup before
  // the Studio's scope is set (hosts without project scopes ignore it).
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const hubScope = activeView !== 'agentforce' && project ? hubPanelScope(project) : null;
  useLayoutEffect(() => {
    if (!hubScope) return;
    navigateRef.current.setPanelScope?.(hubScope);
    return () => { navigateRef.current.setPanelScope?.(null); };
  }, [hubScope?.id, hubScope?.projectId]);
  const names = useMemo(() => new Map(projects.map(row => [row.id, row.name])), [projects]);
  const recentRows = recent.filter(row => names.has(row.projectId));
  const salesforceProjects = projects.filter(row => row.salesforce);
  const otherProjects = projects.filter(row => !row.salesforce);
  const canOpenWindow = typeof navigate.openInWindow === 'function';

  const choose = (projectId: string) => {
    setChosen(projectId);
    storeProject(projectKey, projectId);
  };
  const open = (view: WorkbenchView, projectId = project?.id) => {
    if (!projectId) return;
    choose(projectId);
    rememberProjectView(projectId, view);
    navigate.toPluginPanel(panelId, { subPath: view });
  };
  const openWindow = async () => {
    if (!project || !navigate.openInWindow) return;
    setWindowError(null);
    rememberProjectView(project.id, 'agentforce', true);
    const opened = await navigate.openInWindow(project.id, { tabId: TAB_ID }).catch(() => false);
    if (!opened) setWindowError('The Studio window is only available in the desktop app.');
  };
  const openRecent = (row: RecentAgent) => {
    queueAgentScriptOpen(row.projectId, row.path);
    open('agentforce', row.projectId);
  };

  const target = project?.targetAlias;
  const projectPicker = project && (
    <label className="sf-hub-project">
      <span className="sf-muted">Project</span>
      <SalesforcePicklist ariaLabel="Project" value={project.id} onChange={choose} searchable={projects.length > 6} searchPlaceholder="Search projects…" options={salesforceProjects.length > 0 && otherProjects.length > 0 ? [...salesforceProjects.map(row => ({ value: row.id, label: row.name, group: 'Salesforce projects' })), ...otherProjects.map(row => ({ value: row.id, label: row.name, group: 'Other projects' }))] : projects.map(row => ({ value: row.id, label: row.name }))} />
    </label>
  );
  if (activeView && project) {
    const fdeHome = cockpitLayoutKey && activeView === 'overview'
      ? { layoutKey: cockpitLayoutKey, projectName: project.name, projectPicker }
      : undefined;
    return (
      <SalesforcePanelFrame actions={<>
        <button className="sf-btn quiet" type="button" onClick={() => navigate.toPluginPanel(panelId)}><ArrowLeft aria-hidden="true" />{panelId === 'fde' ? 'All tools' : 'Salesforce home'}</button>
        {!fdeHome && projectPicker}
      </>} title={title}>
        <style>{HUB_STYLES}</style>
        <div className="sf-hub-workbench" data-testid="salesforce-hub-workbench">
          <SalesforceProjectTab key={project.id} pluginId={pluginId} projectId={project.id} view={activeView} fdeHome={fdeHome} onViewChange={view => open(view)} />
        </div>
      </SalesforcePanelFrame>
    );
  }
  const studioCard = (
      <section className="sf-hub-studio" aria-labelledby="sf-hub-studio-title">
        <div className="sf-hub-studio-head">
          <span className="sf-hub-studio-icon"><Bot aria-hidden="true" /></span>
          <div>
            <h3 id="sf-hub-studio-title">Agentforce Studio</h3>
            <div className="sf-muted sf-small">Author Agent Script, preview conversations, run tests and publish.</div>
          </div>
        </div>
        {listed.error ? (
          <div className="sf-hub-note" role="alert">
            {listed.error} <button className="sf-btn quiet" type="button" onClick={() => void listed.refresh()}>Retry</button>
          </div>
        ) : !listed.data ? (
          <CockpitStencil label="Loading projects…" rows={2} />
        ) : !project ? (
          <div className="sf-hub-note">
            {panelId === 'fde' ? <>Under Machines in the sidebar, use the + next to your computer to add a project folder. <button className="sf-btn quiet" type="button" disabled={listed.busy} onClick={() => void listed.refresh()}>Refresh projects</button></> : 'Add a local project folder from the sidebar to open the Studio in it.'}
          </div>
        ) : (
          <>
            <div className="sf-hub-project">
              {projectPicker}
              <span className="sf-muted sf-small" data-testid="salesforce-hub-target">
                {target ? <>Target <strong>{target}</strong></> : 'Uses the shared default org'}
                {!project.dxProject && ' · drafts only, no DX project'}
              </span>
            </div>
            <div className="sf-hub-actions">
              <button className="sf-btn primary" type="button" onClick={() => open('agentforce')}><Bot aria-hidden="true" />Open Studio</button>
              {canOpenWindow && (
                <button className="sf-btn" type="button" onClick={() => void openWindow()}><AppWindow aria-hidden="true" />Open in own window</button>
              )}
            </div>
            {windowError && <div className="sf-hub-note" role="status">{windowError}</div>}
          </>
        )}
      </section>
  );
  const tools = <>
      <h3>Tools</h3>
      <div className="sf-hub-tiles">
        {HUB_TOOL_ORDER.map(view => {
          const { label, description, icon } = TOOLS[view];
          const Icon = ICONS[icon];
          return (
            <button className="sf-hub-tile" type="button" key={view} disabled={!project} onClick={() => open(view)}>
              <span className="sf-hub-tile-icon"><Icon aria-hidden="true" /></span>
              <strong>{label}</strong>
              <span className="sf-muted sf-small">{description}</span>
            </button>
          );
        })}
      </div>
  </>;
  const recentAgents = recentRows.length > 0 && (
    <>
      <h3>Recent agents</h3>
      <ul className="sf-hub-recent" aria-label="Recent agents">
        {recentRows.map(row => (
          <li key={`${row.projectId}:${row.path}`}>
            <button type="button" title={row.path} onClick={() => openRecent(row)}>
              <FileCode aria-hidden="true" />
              <span className="sf-grow">
                <strong>{fileName(row.path)}</strong>
                <span className="sf-muted sf-small"> · {names.get(row.projectId)} · {ago(row.openedAt, Date.now())}</span>
              </span>
              <span className="sf-muted sf-small">Open</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
  if (cockpitLayoutKey) {
    return <SalesforcePanelFrame title={title}>
      <style>{HUB_STYLES}</style>
      <FdeCockpit layoutKey={cockpitLayoutKey + ':projects'} summary={studioCard}
        tools={tools} activity={recentAgents && <div className="sf-content">{recentAgents}</div>} activityTitle="Recent agents" />
    </SalesforcePanelFrame>;
  }
  return (
    <SalesforcePanelFrame title={title}>
      <style>{HUB_STYLES}</style>
      <div className="sf-scroll sf-content sf-hub" data-testid="salesforce-orgs-panel">
        <h2>{title}</h2>
        <p className="sf-muted">{panelId === 'fde' ? 'Choose a project to build agents, investigate issues and deliver changes.' : 'Build agents, explore data and ship changes in your Salesforce projects.'}</p>

        {studioCard}
        {tools}
        {recentAgents}
        {panelId === 'orgs' && <>
          <h3>Connected orgs</h3>
          <p className="sf-muted sf-small">The shared default applies to projects without their own target.</p>
          <OrgPicker pluginId={pluginId} />
        </>}
      </div>
    </SalesforcePanelFrame>
  );
}
