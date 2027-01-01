/** @vitest-environment happy-dom */
import { useState, type ReactNode } from 'react';
import { openPicklist, selectPicklistOption } from '../test/picklist.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SalesforceUiProvider } from './components/client.js';
import { SalesforceFdePanel, SalesforceOrgsPanel, fdeDestinations, hubPanelScope } from './SalesforceOrgsPanel.js';
import { takeQueuedAgentScriptOpen } from './agent-script-open.js';
import { readProjectView } from './project-view.js';
import { recordRecentAgent } from './recent-agents.js';
import { useHubStudioProject } from './studio/studio-hub-context.js';

vi.mock('./SalesforceProjectTab.js', () => ({ SalesforceProjectTab: (props: { projectId: string; view: string; fdeHome?: { projectPicker?: ReactNode }; onViewChange(view: string): void }) => <div data-testid="workbench" data-project={props.projectId} data-view={props.view}>{props.fdeHome?.projectPicker}<button onClick={() => props.onViewChange('deployments')}>Switch to Deployments</button><button onClick={() => recordRecentAgent(props.projectId, 'force-app/Support.agent')}>Open agent</button></div> }));

vi.mock('./OrgPicker.js', () => ({ OrgPicker: () => <div data-testid="org-picker" /> }));

const projects = [
  { id: 'sf', name: 'Agents', salesforce: true, dxProject: true, targetAlias: 'dev' },
  { id: 'draft', name: 'Drafts', salesforce: true, dxProject: false, targetAlias: null },
  { id: 'notes', name: 'Notes', salesforce: false, dxProject: false, targetAlias: null },
];
const call = vi.fn();
const client = { call };
let navigate: { toPluginPanel: ReturnType<typeof vi.fn>; toProject: ReturnType<typeof vi.fn>; openInWindow?: ReturnType<typeof vi.fn>; setPanelScope?: ReturnType<typeof vi.fn> };

beforeEach(() => {
  localStorage.clear();
  call.mockReset();
  call.mockImplementation(async (method: string) => method === 'hub.projects' ? { ok: true, projects } : { ok: true });
  navigate = { toPluginPanel: vi.fn(), toProject: vi.fn(), openInWindow: vi.fn(async () => true) };
  Object.assign(globalThis, { __ZCC_PLUGIN_RUNTIME__: { useZccNavigate: () => navigate } });
});
afterEach(() => {
  cleanup();
  delete (globalThis as any).__ZCC_PLUGIN_RUNTIME__;
});
function Hub({ initialPath = '', fde }: { initialPath?: string; fde?: string }) {
  const [subPath, setSubPath] = useState(initialPath);
  navigate.toPluginPanel.mockImplementation((_path, options) => setSubPath(options?.subPath ?? ''));
  return <SalesforceUiProvider client={client}>
    {fde ? <SalesforceFdePanel pluginId="salesforce" subPath={subPath} viewProfile={{ id: fde, showContext: false, setConnection() {} }} />
      : <SalesforceOrgsPanel pluginId="salesforce" subPath={subPath} />}
  </SalesforceUiProvider>;
}
const mount = (initialPath = '') => render(<Hub initialPath={initialPath} />);
function chooseDraftProject() {
  return selectPicklistOption(screen.getByRole('button', { name: 'Project' }), 'Drafts');
}

function HubProjectProbe() {
  return <output data-testid="hub-studio-project">{useHubStudioProject() ?? 'unbound'}</output>;
}

describe('Salesforce hub', () => {
  it('runs the landing page side panel in the chosen project and hands the scope to the embedded Studio', async () => {
    navigate.setPanelScope = vi.fn();
    const hub = mount();
    await screen.findByRole('button', { name: 'Open Studio', exact: true });
    expect(navigate.setPanelScope).toHaveBeenLastCalledWith({ id: 'sf/Agents', projectId: 'sf' });
    await chooseDraftProject();
    expect(navigate.setPanelScope).toHaveBeenLastCalledWith({ id: expect.stringMatching(/^draft\//), projectId: 'draft' });
    // The Studio names its own file scope; the hub releases its own first.
    fireEvent.click(screen.getByRole('button', { name: 'Open Studio', exact: true }));
    expect(navigate.setPanelScope).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Deployments' }));
    expect(navigate.setPanelScope).toHaveBeenLastCalledWith({ id: expect.stringMatching(/^draft\//), projectId: 'draft' });
    hub.unmount();
    expect(navigate.setPanelScope).toHaveBeenLastCalledWith(null);
  });

  it('keeps hub panel scope ids safe for odd project names', () => {
    expect(hubPanelScope({ id: 'p', name: 'a/b\\c\u0001' })).toEqual({ id: 'p/a b c', projectId: 'p' });
    expect(hubPanelScope({ id: 'p', name: ' / ' })).toEqual({ id: 'p/project', projectId: 'p' });
  });

  it('binds side-panel tools only to the active Studio project and clears the binding on return or unmount', async () => {
    const probe = render(<HubProjectProbe />);
    const hub = mount('agentforce');
    await screen.findByTestId('workbench');
    // The workbench renders before the effect publishes its project to other panels.
    await waitFor(() => expect(screen.getByTestId('hub-studio-project').textContent).toBe('sf'));
    await chooseDraftProject();
    expect(screen.getByTestId('hub-studio-project').textContent).toBe('draft');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Deployments' }));
    expect(screen.getByTestId('hub-studio-project').textContent).toBe('unbound');
    fireEvent.click(screen.getByRole('button', { name: 'Salesforce home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Studio', exact: true }));
    expect(screen.getByTestId('hub-studio-project').textContent).toBe('draft');
    hub.unmount();
    expect(screen.getByTestId('hub-studio-project').textContent).toBe('unbound');
    probe.unmount();
  });

  it('opens tools within Salesforce and keeps their project context explicit', async () => {
    mount();
    const select = await screen.findByRole('button', { name: 'Project' });
    expect(select.textContent).toBe(projects[0].name);
    const menu = await openPicklist(select);
    expect(menu.textContent).toContain('Salesforce projects');
    expect(menu.textContent).toContain('Other projects');
    fireEvent.click(select);
    expect(screen.getByTestId('salesforce-hub-target').textContent).toBe('Target dev');
    expect(screen.getByTestId('org-picker')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Open Studio' }));
    expect(readProjectView('sf')).toBe('agentforce');
    expect(navigate.toPluginPanel).toHaveBeenCalledWith('orgs', { subPath: 'agentforce' });
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'sf', view: 'agentforce' });
    expect(navigate.toProject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Salesforce home' }));

    await chooseDraftProject();
    expect(screen.getByTestId('salesforce-hub-target').textContent).toBe('Uses the shared default org · drafts only, no DX project');
    expect(localStorage.getItem('salesforce:hub:project')).toBe('draft');
    fireEvent.click(screen.getByRole('button', { name: /Data/ }));
    expect(readProjectView('draft')).toBe('data');
    expect(navigate.toPluginPanel).toHaveBeenLastCalledWith('orgs', { subPath: 'data' });
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'draft', view: 'data' });
  });

  it.each(['overview', 'data', 'apex', 'deployments', 'agentforce'])('opens the %s route directly and switches projects without leaving Salesforce', async view => {
    mount(view);
    expect((await screen.findByTestId('workbench')).dataset).toMatchObject({ project: 'sf', view });
    await chooseDraftProject();
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'draft', view });
    expect(navigate.toProject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Deployments' }));
    expect(navigate.toPluginPanel).toHaveBeenCalledWith('orgs', { subPath: 'deployments' });
    expect(screen.getByTestId('workbench').dataset.view).toBe('deployments');
    fireEvent.click(screen.getByRole('button', { name: 'Salesforce home' }));
    expect(screen.getByTestId('org-picker')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Project' }).textContent).toBe('Drafts');
  });

  it('keeps the hub available for invalid routes or missing project context', async () => {
    mount('unknown');
    await screen.findByRole('button', { name: 'Open Studio' });
    expect(screen.queryByTestId('workbench')).toBeNull();
    cleanup();
    call.mockImplementation(async () => ({ ok: true, projects: [] }));
    mount('data');
    expect(await screen.findByText(/Add a local project folder/)).toBeTruthy();
    expect(screen.queryByTestId('workbench')).toBeNull();
  });

  it('refreshes recent agents when returning from the embedded Studio', async () => {
    mount('agentforce');
    fireEvent.click(await screen.findByRole('button', { name: 'Open agent' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salesforce home' }));
    expect(await screen.findByTitle('force-app/Support.agent')).toBeTruthy();
  });

  it('restores the remembered project and falls back when it is gone', async () => {
    localStorage.setItem('salesforce:hub:project', 'notes');
    mount();
    expect((await screen.findByRole('button', { name: 'Project' })).textContent).toBe(projects.find(row => row.id === 'notes')!.name);
    cleanup();
    localStorage.setItem('salesforce:hub:project', 'removed');
    mount();
    expect((await screen.findByRole('button', { name: 'Project' })).textContent).toBe(projects.find(row => row.id === 'sf')!.name);
  });

  it('opens the Studio window on Agentforce and explains when it cannot', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Open in own window' }));
    await waitFor(() => expect(navigate.openInWindow).toHaveBeenCalledWith('sf', { tabId: 'salesforce' }));
    expect(readProjectView('sf', true)).toBe('agentforce');
    expect(screen.queryByRole('status')).toBeNull();

    navigate.openInWindow!.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Open in own window' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/desktop app/);
    navigate.openInWindow!.mockRejectedValueOnce(Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Open in own window' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/desktop app/);
  });

  it('hides the window button on hosts without detachable tabs', async () => {
    delete navigate.openInWindow;
    mount();
    await screen.findByRole('button', { name: 'Open Studio' });
    expect(screen.queryByRole('button', { name: 'Open in own window' })).toBeNull();
  });

  it('reopens a recent agent in its project and skips unknown projects', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(10 * 86_400_000);
    recordRecentAgent('gone', 'x/Old.agent', 1);
    recordRecentAgent('draft', 'bots/Week.agent', 3 * 86_400_000);
    recordRecentAgent('draft', 'bots/Day.agent', 9 * 86_400_000);
    recordRecentAgent('sf', 'bots/Hours.agent', 10 * 86_400_000 - 3 * 3_600_000);
    recordRecentAgent('sf', 'bots/Minutes.agent', 10 * 86_400_000 - 5 * 60_000);
    recordRecentAgent('sf', 'force-app/aiAuthoringBundles/Help/Help.agent', 10 * 86_400_000);
    mount();
    const list = await screen.findByRole('list', { name: 'Recent agents' });
    expect([...list.querySelectorAll('li')].map(row => row.textContent)).toEqual([
      'Help · Agents · just nowOpen', 'Minutes · Agents · 5 min agoOpen', 'Hours · Agents · 3 h agoOpen',
      'Day · Drafts · yesterdayOpen', 'Week · Drafts · 7 days agoOpen',
    ]);
    fireEvent.click(screen.getByTitle('bots/Day.agent'));
    expect(takeQueuedAgentScriptOpen('draft')).toBe('bots/Day.agent');
    expect(readProjectView('draft')).toBe('agentforce');
    expect(navigate.toPluginPanel).toHaveBeenCalledWith('orgs', { subPath: 'agentforce' });
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'draft', view: 'agentforce' });
    expect(navigate.toProject).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Project' }).textContent).toBe(projects.find(row => row.id === 'draft')!.name);
    vi.restoreAllMocks();
  });

  it('shows empty, flat and failed project lists', async () => {
    call.mockImplementation(async () => ({ ok: true, projects: [] }));
    mount();
    expect(await screen.findByText(/Add a local project folder/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Agentforce Studio/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Agentforce Studio/ }));
    expect(navigate.toProject).not.toHaveBeenCalled();
    cleanup();

    call.mockImplementation(async () => ({ ok: true, projects: [projects[2]] }));
    mount();
    const select = await screen.findByRole('button', { name: 'Project' });
    const menu = await openPicklist(select);
    expect(menu.querySelectorAll('.launch-model-picker-group-label')).toHaveLength(0);
    fireEvent.click(select);
    cleanup();

    call.mockImplementationOnce(async () => ({ ok: false, error: 'Projects unavailable.' }));
    mount();
    expect((await screen.findByRole('alert')).textContent).toMatch(/Projects unavailable/);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Project' })).toBeTruthy();
  });
});

describe('Salesforce FDE', () => {
  it.each(fdeDestinations)('opens $label in the selected project', async ({ id }) => {
    render(<Hub initialPath={id} fde="salesforce/fde" />);
    const workbench = await screen.findByTestId('workbench');
    expect(workbench.dataset).toMatchObject({ view: id, project: 'sf' });
    expect(screen.getByRole('button', { name: 'Project' }).textContent).toBe('Agents');
  });

  it('keeps its own project, routes and recent-agent navigation across personal views', async () => {
    localStorage.setItem('salesforce:hub:project', 'notes');
    recordRecentAgent('draft', 'force-app/Recent.agent');
    const { rerender } = render(<Hub initialPath="overview" fde="salesforce/fde" />);
    await screen.findByTestId('workbench');
    await chooseDraftProject();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Deployments' }));
    expect(navigate.toPluginPanel).toHaveBeenLastCalledWith('fde', { subPath: 'deployments' });
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'draft', view: 'deployments' });
    rerender(<Hub initialPath="overview" fde="local-delivery" />);
    expect((await screen.findByTestId('workbench')).dataset.project).toBe('sf');
    rerender(<Hub initialPath="overview" fde="salesforce/fde" />);
    expect((await screen.findByTestId('workbench')).dataset.project).toBe('draft');
    fireEvent.click(screen.getByRole('button', { name: 'All tools' }));
    expect(navigate.toPluginPanel).toHaveBeenLastCalledWith('fde');
    expect(screen.queryByTestId('org-picker')).toBeNull();
    fireEvent.click(await screen.findByTitle('force-app/Recent.agent'));
    expect(takeQueuedAgentScriptOpen('draft')).toBe('force-app/Recent.agent');
    expect(navigate.toPluginPanel).toHaveBeenLastCalledWith('fde', { subPath: 'agentforce' });
    expect(screen.getByTestId('workbench').dataset).toMatchObject({ project: 'draft', view: 'agentforce' });
    expect(localStorage.getItem('salesforce:hub:project')).toBe('notes');
  });

  it('shows project setup from an empty FDE destination', async () => {
    call.mockImplementation(async () => ({ ok: true, projects: [] }));
    render(<Hub initialPath="data" fde="salesforce/fde" />);
    expect(await screen.findByText(/Under Machines in the sidebar/)).toBeTruthy();
    expect(screen.queryByTestId('workbench')).toBeNull();
    expect(screen.queryByTestId('org-picker')).toBeNull();
    call.mockResolvedValue({ ok: true, projects });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh projects' }));
    expect((await screen.findByTestId('workbench')).dataset.view).toBe('data');
  });
});
