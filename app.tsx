import { registerSalesforcePanels } from './panels.js';
import { registerStudioDirectives } from './src/app/directives/index.js';
import { definePluginApp, useComposerView } from '@zana-ai/zcc-plugin-sdk/app';
import { AgentFileOpener } from './src/app/AgentFileOpener.js';
import { AgentThreadPanel } from './src/app/AgentThreadPanel.js';
import { AgentforcePreviewPanel } from './src/app/AgentforcePreviewPanel.js';
import { CreateSalesforceProjectDialog } from './src/app/CreateSalesforceProjectDialog.js';
import { GuardrailReview } from './src/app/GuardrailReview.js';
import { OrgPicker } from './src/app/OrgPicker.js';
import { fdeDestinations, SalesforceFdePanel, SalesforceOrgsPanel } from './src/app/SalesforceOrgsPanel.js';
import { SupportWorkMode, SupportWorkModeSidebar } from './src/app/SupportWorkMode.js';
import { salesDestinationForPath, salesDestinationPath } from './src/app/sales-mode-model.js';
import { supportDestinationForPath, supportDestinationPath } from './src/app/support-mode-model.js';
import { listProfileConnections } from './src/app/profile-data.js';
import { SalesWorkMode, SalesWorkModeSidebar } from './src/app/SalesWorkMode.js';
import { SalesforceProjectTab } from './src/app/SalesforceProjectTab.js';
import { SalesforceStudioDetachedCard } from './src/app/SalesforceStudioDetachedCard.js';
import { openAgentforcePreview } from './src/app/agentforce-panel-params.js';
import { AGENT_SCRIPT_TOOLS } from './src/app/AgentScriptTools.js';
import { studioPanelTool } from './src/app/studio/StudioPanelTool.js';
import { STUDIO_TAB_ID } from './src/app/studio-window-route.js';
import { isPanelTool, panelToolActionId } from './src/app/studio/studio-tool-bridge.js';
import { isBuilderTool } from './lib/studio-builder-contract.js';
import { CONTEXT_CHANGED_EVENT, useContextChangeRelay } from './src/app/context-sync.js';

const STUDIO_TOOL_ICONS: Record<string, string> = { actions: 'Zap', comments: 'MessageSquare' };

function hostReact() {
  return (globalThis as { __ZCC_HOST_REACT__?: typeof import('react') }).__ZCC_HOST_REACT__;
}

function pluginHost() {
  return (globalThis as { __ZCC_PLUGIN_HOST__?: { callRpc(pluginId: string, method: string, args?: unknown): Promise<unknown> } })
    .__ZCC_PLUGIN_HOST__;
}

function SalesforceComposerBanner(props: { pluginId?: string }) {
  const { scope } = useComposerView();
  useContextChangeRelay();
  const projectId = 'projectId' in scope ? scope.projectId : undefined;
  const threadId = 'threadId' in scope ? scope.threadId : undefined;
  const React = hostReact();
  if (!React) return null;
  const [status, setStatus] = React.useState<null | Record<string, unknown>>(null);
  React.useEffect(() => {
    let cancelled = false;
    let latestRead = 0;
    setStatus(null);
    const refresh = () => {
      const read = ++latestRead;
      pluginHost()
        ?.callRpc(props.pluginId || 'salesforce', 'status', { projectId, threadId })
        .then((next) => {
          if (!cancelled && read === latestRead) setStatus(next as Record<string, unknown>);
        })
        .catch(() => {
          if (!cancelled && read === latestRead) setStatus(null);
        });
    };
    const changed = (event: Event) => {
      const changedProject = (event as CustomEvent<{ projectId?: string | null }>).detail?.projectId;
      if (changedProject && projectId && changedProject !== projectId) return;
      refresh();
    };
    refresh();
    window.addEventListener(CONTEXT_CHANGED_EVENT, changed);
    return () => {
      cancelled = true;
      window.removeEventListener(CONTEXT_CHANGED_EVENT, changed);
    };
  }, [props.pluginId, projectId, threadId]);
  if (!status) return null;
  const last = status.lastDoctor as { org?: { kind?: string }; agentBundleCount?: number } | undefined;
  const kind = last?.org?.kind;
  const target = (typeof status.selectedAlias === 'string' && status.selectedAlias) || (typeof status.defaultOrg === 'string' && status.defaultOrg) || '';
  const orgs = Array.isArray(status.orgs) ? status.orgs : [];
  if (!target && status.dxProject) {
    return React.createElement(
      'p',
      { style: { margin: 0 } },
      orgs.length > 0
        ? 'Salesforce: pick a CLI-connected org under Plugins → Salesforce, or on the Salesforce tab. Family tools share that target.'
        : 'Salesforce: pick a CLI-connected org under Plugins → Salesforce, then run zcc sf doctor.'
    );
  }
  if (kind === 'production') {
    return React.createElement(
      'p',
      { style: { margin: 0 } },
      `Salesforce: target org ${target} is production. Org reads, anonymous Apex, and Agentforce publish/activate require confirmation.`
    );
  }
  if (kind === 'unknown') {
    return React.createElement(
      'p',
      { style: { margin: 0 } },
      `Salesforce: target org ${target} kind is unknown. Access and Agentforce publish/activate require confirmation.`
    );
  }
  if ((last?.agentBundleCount ?? 0) > 0) {
    return React.createElement(
      'p',
      { style: { margin: 0 } },
      'Salesforce: Agentforce publish/activate requires confirmation.'
    );
  }
  return null;
}

export default definePluginApp((app) => {
  registerSalesforcePanels(app);
  registerStudioDirectives(app);
  app.slots.settingsSection({
    id: 'orgs',
    title: 'Connected orgs',
    description: 'Salesforce CLI orgs. Selecting one sets the shared default org.',
    component: OrgPicker
  });
  app.slots.navPanel({
    id: 'orgs',
    title: 'Salesforce',
    icon: 'Cloud',
    placement: 'sidebar',
    component: SalesforceOrgsPanel
  });
  // Extra registration metadata is consumed by hosts that support work modes.
  const sales = {
    id: 'sales',
    title: 'Sales',
    icon: 'BriefcaseBusiness',
    placement: 'unlisted' as const,
    component: SalesWorkMode,
    experimental_workMode: {
      sidebar: SalesWorkModeSidebar, sidebarLabel: 'Accounts and opportunities', listConnections: listProfileConnections, destinationPath: salesDestinationPath,
      destinationForPath: salesDestinationForPath,
      destinations: [
        { id: 'today', label: 'Today', icon: 'LayoutDashboard' },
        { id: 'pipeline', label: 'Pipeline', icon: 'BriefcaseBusiness' },
        { id: 'accounts', label: 'Accounts', icon: 'Building2' },
        { id: 'missing-next-step', label: 'Missing next step', icon: 'CircleAlert', visible: false },
        { id: 'past-close', label: 'Past close date', icon: 'CalendarDays', visible: false },
      ],
    }
  };
  app.slots.navPanel(sales);
  const support = {
    id: 'support', title: 'Support', icon: 'Headset', placement: 'unlisted' as const, component: SupportWorkMode,
    experimental_workMode: {
      sidebar: SupportWorkModeSidebar, sidebarLabel: 'Case queues', listConnections: listProfileConnections, destinationPath: supportDestinationPath,
      destinationForPath: supportDestinationForPath,
      destinations: [
        { id: 'queue', label: 'My queue', icon: 'Headset' },
        { id: 'escalations', label: 'Escalations', icon: 'CircleAlert' },
        { id: 'knowledge', label: 'Knowledge', icon: 'BookOpen' },
        { id: 'all-open', label: 'All open cases', icon: 'Layers', visible: false },
        { id: 'queued', label: 'Queue-owned cases', icon: 'Users', visible: false },
      ],
    },
  };
  app.slots.navPanel(support);
  const fde = {
    id: 'fde', title: 'Salesforce FDE', icon: 'Wrench', placement: 'unlisted' as const, component: SalesforceFdePanel,
    experimental_workMode: {
      destinations: fdeDestinations, supportsRecordContext: false,
      // The host renders the destinations. The project picker stays with the workbench.
      sidebar: () => null,
    },
  };
  app.slots.navPanel(fde);
  app.slots.sidebarFooterAction({
    id: 'orgs',
    title: 'Salesforce',
    icon: 'Cloud',
    run: ({ toPluginPanel }) => {
      toPluginPanel('orgs');
    }
  });
  app.slots.fileOpener({
    id: 'agent',
    title: 'Agentforce',
    extensions: ['agent', 'afscript'],
    component: AgentFileOpener
  });
  // The Studio can run in its own window; the main-window tab then shows its status.
  app.slots.projectTab({
    id: 'salesforce',
    label: 'Salesforce',
    icon: 'Cloud',
    order: 80,
    global: false,
    header: 'custom',
    statusbar: 'hidden',
    component: SalesforceProjectTab,
    detachable: true,
    detachedPlaceholder: SalesforceStudioDetachedCard
  });
  app.slots.threadPanelAction({
    id: 'agent',
    title: 'Agent',
    icon: 'Bot',
    layout: 'flush',
    scopes: ['thread', 'agent-session'],
    component: AgentThreadPanel
  });
  app.slots.threadPanelAction({
    id: 'preview',
    title: 'Preview',
    icon: 'MessageSquare',
    layout: 'flush',
    scopes: ['thread', 'agent-session'],
    component: AgentforcePreviewPanel
  });
  // Studio tools share the page's host panel; Studio retains their agent-owned state through portals.
  for (const tool of AGENT_SCRIPT_TOOLS) {
    if (!isPanelTool(tool.id)) continue;
    app.slots.threadPanelAction({
      id: panelToolActionId(tool.id),
      title: tool.title,
      category: 'Agent Script Studio',
      icon: STUDIO_TOOL_ICONS[tool.id],
      layout: 'flush',
      scopes: isBuilderTool(tool.id) ? ['plugin-page', 'thread', 'agent-session'] : ['plugin-page'],
      pages: ['salesforce', 'orgs', 'fde'],
      component: studioPanelTool(tool.id, tool.title)
    });
  }
  app.slots.experimental_createProjectAction({
    id: 'dx-project',
    title: 'Salesforce project',
    icon: 'Cloud',
    component: CreateSalesforceProjectDialog,
    run: (ctx) => {
      ctx.openDialog({ title: 'Create Salesforce project' });
    }
  });
  app.slots.pendingInteraction({
    id: 'salesforce-guardrail',
    component: GuardrailReview
  });
  app.composer.customize({
    id: 'salesforce-banner',
    scopes: ['thread', 'new-thread'],
    banners: [{ id: 'org-status', chrome: 'card', component: SalesforceComposerBanner }]
  });
  app.slots.commandPaletteAction({
    id: 'open-orgs',
    title: 'Open Salesforce orgs',
    run: (ctx) => {
      ctx.toPluginPanel('orgs');
    }
  });
  app.slots.commandPaletteAction({
    id: 'open-playground',
    title: 'Open Agentforce Studio',
    isAvailable: (ctx) => Boolean(ctx.projectId),
    run: (ctx) => {
      if (ctx.projectId) ctx.toProject(ctx.projectId, { tabId: STUDIO_TAB_ID });
    }
  });
  app.slots.commandPaletteAction({
    id: 'open-preview',
    title: 'Open Agentforce Preview',
    isAvailable: (ctx) => Boolean(ctx.threadId),
    run: (ctx) => {
      openAgentforcePreview({
        openThreadPanel: (options) => ctx.openPanel({ actionId: options.actionId, title: options.title, params: options.params })
      });
    }
  });
});
