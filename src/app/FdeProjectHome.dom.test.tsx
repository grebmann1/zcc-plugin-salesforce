// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SalesforceOperation } from '../../lib/workbench-contract.js';
import { FdeProjectHome } from './FdeProjectHome.js';
import { SalesforceUiProvider } from './components/client.js';
import { recordRecentAgent } from './recent-agents.js';

const at = Date.parse('2026-12-09T10:00:00Z');
const operation: SalesforceOperation = {
  id: 'validation', projectId: 'redwood', kind: 'deploy.validate', title: 'Validate pilot metadata',
  state: 'failed', org: {
    alias: 'redwood-uat', kind: 'sandbox', username: 'test@example.test', isDefault: true,
    orgId: '00D000000000001AAA', instanceUrl: 'https://example.test', apiVersion: '62.0',
  }, at, summary: 'Approval flow has an invalid reference.',
};

const call = vi.fn();
const actions = {
  onOpenStudio: vi.fn(), onOpenDeployments: vi.fn(), onProjectSetup: vi.fn(), onAddToPrompt: vi.fn(),
};

function home(projectId = 'redwood', orgAlias?: string) {
  return <SalesforceUiProvider client={{ call }}>
    <FdeProjectHome key={projectId} layoutKey="fde:test" pluginId="salesforce" projectId={projectId}
      projectName={projectId === 'redwood' ? 'Redwood Support Pilot' : 'Summit Services'}
      orgAlias={orgAlias} orgType="Sandbox" projectPicker={<button type="button">Project</button>} {...actions} />
  </SalesforceUiProvider>;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  call.mockResolvedValue({ ok: true, operations: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows the selected project, latest agent and delivery results for that project', async () => {
  recordRecentAgent('redwood', 'agents/Intake.agent', at);
  recordRecentAgent('summit', 'agents/Renewal.agent', at + 60);
  call.mockResolvedValue({ ok: true, operations: [operation, {
    ...operation, id: 'summit', projectId: 'summit', title: 'Summit test', state: 'succeeded',
  }] });
  const ui = render(home('redwood', 'redwood-uat'));
  expect(screen.getByRole('heading', { name: 'Redwood Support Pilot' })).toBeTruthy();
  expect(screen.getByText('redwood-uat', { exact: true })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Resume Intake' }));
  expect(actions.onOpenStudio).toHaveBeenLastCalledWith('agents/Intake.agent');
  fireEvent.click(screen.getByRole('button', { name: /Intake Opened/ }));
  expect(actions.onOpenStudio).toHaveBeenLastCalledWith('agents/Intake.agent');
  fireEvent.click(screen.getByRole('button', { name: /^Open Studio/ }));
  expect(actions.onOpenStudio).toHaveBeenLastCalledWith();
  expect(screen.queryByText('Renewal', { exact: true })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /Validate pilot metadata/ }));
  const detail = screen.getByRole('dialog', { name: 'Delivery result' });
  expect(within(detail).getByText('Approval flow has an invalid reference.')).toBeTruthy();
  fireEvent.click(within(detail).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Validate pilot metadata/ }));
  fireEvent.click(within(detail).getByRole('button', { name: 'Add result to prompt' }));
  expect(actions.onAddToPrompt).toHaveBeenCalledWith(expect.stringContaining('invalid reference'));
  expect(call).toHaveBeenCalledWith('operations.list', { projectId: 'redwood', orgAlias: 'redwood-uat' });
  expect(screen.queryByText('Summit test')).toBeNull();
  ui.rerender(home('summit'));
  expect(await screen.findByText('Summit test')).toBeTruthy();
  expect(screen.queryByText('Validate pilot metadata')).toBeNull();
  expect(screen.getByRole('button', { name: 'Resume Renewal' })).toBeTruthy();
});

it('opens Studio, project setup and deployments from the empty home and retries activity', async () => {
  call.mockRejectedValueOnce(new Error('Offline'));
  render(home());
  expect(screen.getByText('No org selected')).toBeTruthy();
  expect(screen.getByText('Agents you open in Studio will appear here.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open Agentforce Studio' }));
  fireEvent.click(screen.getByRole('button', { name: 'Project setup' }));
  fireEvent.click(screen.getByRole('button', { name: /Open deployments/ }));
  expect(actions.onOpenStudio).toHaveBeenCalledWith(undefined);
  expect(actions.onProjectSetup).toHaveBeenCalledOnce();
  expect(actions.onOpenDeployments).toHaveBeenCalledOnce();
  expect((await screen.findByRole('alert')).textContent).toContain('Delivery activity couldn’t be loaded.');
  fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No operations for this project yet.')).toBeTruthy();
});

it('refreshes running operations and stops polling when they finish', async () => {
  vi.useFakeTimers();
  call.mockResolvedValueOnce({ ok: true, operations: [{ ...operation, state: 'running' }] })
    .mockResolvedValue({ ok: true, operations: [{ ...operation, state: 'succeeded' }] });
  await act(async () => { render(home()); });
  expect(screen.getByText('Running')).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(screen.getByText('Succeeded')).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
  expect(call).toHaveBeenCalledTimes(2);
});
