/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApprovalSettings } from './ApprovalSettings.js';
import { SalesforceUiProvider } from './components/client.js';
import { choosePicklistValue } from '../test/picklist.js';

afterEach(cleanup);
const id = '00Dxx0000000001';
const second = '00Dxx0000000002';
const roster = {
  ok: true,
  orgs: [id, second].map((orgId, i) => ({ orgId, alias: 'dev' + i, kind: 'sandbox' })),
  selectedAlias: 'dev0'
};
const state = {
  mode: 'standard',
  remembered: 1,
  recent: [{ kind: 'soql.export', time: 500, outcome: 'remembered' }]
};
function show(call: (name: string, args?: any) => Promise<unknown>) {
  render(
    <SalesforceUiProvider client={{ call }}>
      <ApprovalSettings pluginId="salesforce" />
    </SalesforceUiProvider>
  );
}
describe('Agent approvals settings', () => {
  it('uses an independent org picker, changes policy and forgets previous decisions', async () => {
    const call = vi.fn(async (name: string, args: any) => {
      if (name === 'orgs') return roster;
      return { ...state, mode: args.mode ?? 'standard', remembered: name === 'approvals.update' ? 0 : 1 };
    });
    show(call);
    expect(await screen.findByText('1 remembered')).toBeTruthy();
    expect(screen.getByText('SOQL export')).toBeTruthy();
    choosePicklistValue(screen.getByLabelText('Approval org'), second);
    await waitFor(() => expect(call).toHaveBeenCalledWith('approvals.status', { orgId: second }));
    choosePicklistValue(await screen.findByLabelText('Approval policy'), 'strict');
    expect(await screen.findByText(/Policy saved/)).toBeTruthy();
    expect(call).toHaveBeenCalledWith('approvals.update', { orgId: second, action: 'save', mode: 'strict' });
    fireEvent.click(screen.getByText('Forget approvals for this org'));
    expect(await screen.findByText(/Approvals cleared/)).toBeTruthy();
    expect(call.mock.calls.some(([method]) => method === 'context.select')).toBe(false);
  });
  it('shows thread mappings, distinguishes an explicit Standard policy and restores inheritance', async () => {
    const call = vi.fn(async (name: string, args: any) => {
      if (name === 'orgs') return roster;
      return { mode: args.mode ?? 'inherit', remembered: 0, recent: [] };
    });
    show(call);
    const policy = await screen.findByLabelText('Approval policy');
    expect(screen.getByText('Full Access').parentElement?.textContent).toContain('YOLO');
    expect(screen.getByText('Approve for me').parentElement?.textContent).toContain('Standard');
    expect(screen.getByText('Accept Edits').parentElement?.textContent).toContain('Ask every time');
    expect(screen.getByText(/No approval requests/)).toBeTruthy();
    expect(screen.queryByText('Restore Follow Zana')).toBeNull();
    choosePicklistValue(policy, 'standard');
    expect(await screen.findByText('Manual override')).toBeTruthy();
    expect(screen.getByText('SOQL exports').parentElement?.textContent).toContain('Optional reuse');
    choosePicklistValue(policy, 'yolo');
    expect(await screen.findByText(/YOLO groups/)).toBeTruthy();
    choosePicklistValue(policy, 'block');
    expect(await screen.findByText(/The block also covers/)).toBeTruthy();
    expect(screen.getByText('SOQL exports').parentElement?.textContent).toContain('Blocked');
    fireEvent.click(screen.getByText('Restore Follow Zana'));
    expect(await screen.findByText('Automatic')).toBeTruthy();
    expect(call).toHaveBeenLastCalledWith('approvals.update', { orgId: id, action: 'save', mode: 'inherit' });
  });

  it('keeps the selected org stable during saves and shows the approval outcome', async () => {
    let finish!: (result: unknown) => void;
    const delayed = new Promise((resolve) => {
      finish = resolve;
    });
    show(async (name) => {
      if (name === 'orgs') return roster;
      if (name === 'approvals.status') return state;
      return delayed;
    });
    const policy = await screen.findByLabelText('Approval policy');
    expect(screen.getByText('Remembered')).toBeTruthy();
    choosePicklistValue(policy, 'strict');
    await screen.findByText('Saving…');
    for (const el of [policy, screen.getByLabelText('Approval org'), screen.getByText('Refresh approvals')])
      expect(el.hasAttribute('disabled')).toBe(true);
    finish({ mode: 'strict', remembered: 0, recent: [{ kind: 'org.write', time: 500, outcome: 'denied' }] });
    await screen.findByText('Salesforce write');
    expect(screen.getByText('Denied')).toBeTruthy();
    expect(screen.getByLabelText('Approval org').hasAttribute('disabled')).toBe(false);
    expect(screen.getByText('Agentforce runs').parentElement?.textContent).toContain('Ask every time');
    expect(screen.queryByText('Remembered')).toBeNull();
  });

  it('recovers from load failures and prevents changes after an uncertain write', async () => {
    let attempt = 0;
    show(async (name) => {
      if (name === 'orgs') return ++attempt === 1 ? { ok: false } : roster;
      return name === 'approvals.status' ? state : { ok: false };
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByText('Refresh approvals'));
    fireEvent.click(await screen.findByText('Forget approvals for this org'));
    expect(await screen.findByText(/Could not confirm/)).toBeTruthy();
    expect(screen.queryByLabelText('Approval policy')).toBeNull();
  });
  it('shows no policy editor for an org without an ID', async () => {
    show(async () => ({ orgs: [{ alias: 'dev' }] }));
    expect(await screen.findByText(/Connect a Salesforce org/)).toBeTruthy();
  });
});
