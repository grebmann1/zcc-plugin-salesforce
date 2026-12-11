import { ArrowUpRight, ChevronRight, Settings2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CockpitStencil } from '@zana-ai/zcc-ui/cockpit-canvas';
import type { SalesforceOperation } from '../../lib/workbench-contract.js';
import { FdeCockpit } from './FdeCockpit.js';
import { useSalesforceCall } from './components/client.js';
import { RunSummary } from './components/ui.js';
import { useResource } from './components/use-resource.js';
import { OPERATION_LABELS, displayTime } from './panels/workbench-presentation.js';
import { readRecentAgents } from './recent-agents.js';

type ProjectHomeProps = {
  layoutKey: string;
  pluginId: string;
  projectId: string;
  projectName: string;
  projectPicker?: ReactNode;
  orgAlias?: string;
  orgType?: string;
  threadId?: string;
  onOpenStudio(path?: string): void;
  onOpenDeployments(): void;
  onProjectSetup(): void;
  onAddToPrompt(text: string): void;
};

const agentName = (path: string) => (path.split('/').pop() ?? path).replace(/\.agent$/i, '');
const stateLabels: Record<SalesforceOperation['state'], string> = {
  running: 'Running',
  submitted: 'Submitted',
  succeeded: 'Succeeded',
  failed: 'Failed',
  interrupted: 'Interrupted',
};

export function FdeProjectHome(props: ProjectHomeProps) {
  const { layoutKey, projectId, projectName, projectPicker, orgAlias, orgType, onProjectSetup } = props;
  const call = useSalesforceCall(props.pluginId, { projectId, orgAlias }, props.threadId);
  const activity = useResource<{ operations: SalesforceOperation[] }>(call, 'operations.list');
  const recent = readRecentAgents().filter(agent => agent.projectId === projectId).slice(0, 4);
  const operations = (activity.data?.operations ?? []).filter(row => row.projectId === projectId);
  const visible = operations.slice(0, 5);
  const hasRunning = operations.some(row => row.state === 'running');
  const [selected, setSelected] = useState<SalesforceOperation>();
  const result = operations.find(row => row.id === selected?.id) ?? selected;
  const resultDialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();

  useEffect(() => {
    if (!hasRunning) return;
    const timer = window.setInterval(() => void activity.refresh(), 2_000);
    return () => window.clearInterval(timer);
  }, [hasRunning, activity.refresh]);

  const resume = recent[0];
  const summary = (
    <div className="sf-sales-hero sf-fde-delivery-hero">
      <div className="sf-sales-hero-art" aria-hidden="true"><span className="sf-sales-hero-trace" /></div>
      <div className="sf-sales-hero-main">
        <p>Salesforce FDE</p>
        <h1>{projectName}</h1>
        <button className="sf-sales-hero-primary" type="button" onClick={() => props.onOpenStudio(resume?.path)}>
          {resume ? `Resume ${agentName(resume.path)}` : 'Open Agentforce Studio'} <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="sf-fde-project-meta">
        {projectPicker}
        <div className="sf-fde-target">
          <div><small>Target org</small><strong>{orgAlias || 'No org selected'}</strong>{orgAlias && orgType && <span> · {orgType}</span>}</div>
          <button className="sf-sales-button" type="button" onClick={onProjectSetup}><Settings2 size={14} aria-hidden="true" />Project setup</button>
        </div>
      </div>
    </div>
  );

  const agents = <>
    <header className="sf-cockpit-head"><h2>Recently opened agents</h2>
      {recent.length > 0 && <button className="sf-sales-link" type="button" onClick={() => props.onOpenStudio()}>Open Studio <ArrowUpRight size={14} /></button>}
    </header>
    {recent.length ? <ul className="sf-fde-feed zcc-cockpit-scroll" aria-label="Recently opened agent items" tabIndex={0}>
      {recent.map(agent => <li key={agent.path}>
        <button className="sf-fde-feed-row" type="button" title={agent.path} onClick={() => props.onOpenStudio(agent.path)}>
          <span><strong>{agentName(agent.path)}</strong><small>Opened {displayTime(agent.openedAt)}</small></span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </li>)}
    </ul> : <p className="sf-sales-empty">Agents you open in Studio will appear here.</p>}
  </>;

  const delivery = <>
    <header className="sf-cockpit-head"><h2>Delivery activity</h2>
      <button className="sf-sales-link" type="button" onClick={props.onOpenDeployments}>Open deployments <ArrowUpRight size={14} /></button>
    </header>
    {visible.length > 0 && <ul className="sf-fde-feed zcc-cockpit-scroll" aria-label="Delivery activity items" tabIndex={0}>
      {visible.map(operation => <li key={operation.id}>
        <button className="sf-fde-feed-row" type="button" onClick={() => {
          setSelected(operation);
          resultDialog.current?.showModal();
        }}>
          <span><strong>{operation.title}</strong>
            <small>{OPERATION_LABELS[operation.kind]} · {operation.org.alias} · {displayTime(operation.at)}</small>
          </span>
          <span className="sf-fde-result-state" data-state={operation.state}>{stateLabels[operation.state]}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </li>)}
    </ul>}
    {!activity.data && (activity.error ? <p className="sf-sales-error" role="alert">
      Delivery activity couldn’t be loaded. <button type="button" className="sf-sales-link" onClick={() => void activity.refresh()}>Retry</button>
    </p> : <CockpitStencil label="Loading delivery activity…" className="sf-cockpit-loading" />)}
    {activity.data && !visible.length && <p className="sf-sales-empty">No operations for this project yet.</p>}
  </>;

  return <>
    <FdeCockpit layoutKey={layoutKey} summary={summary} tools={agents} toolsTitle="Recently opened agents"
      activity={delivery} activityTitle="Delivery activity" />
    <dialog ref={resultDialog} className="sf-fde-dialog" aria-labelledby={dialogTitle} onClose={() => setSelected(undefined)}>
      <header><h2 id={dialogTitle}>Delivery result</h2>
        <button type="button" className="sf-btn quiet" onClick={() => resultDialog.current?.close()}>Close</button>
      </header>
      {result && <RunSummary operation={result} onAddToPrompt={text => {
        resultDialog.current?.close();
        props.onAddToPrompt(text);
      }} />}
    </dialog>
  </>;
}
