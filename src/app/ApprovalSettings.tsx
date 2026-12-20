import { useEffect, useState } from 'react';
import type { ApprovalMode, Guardrail } from '../../lib/guardrail.js';
import type { PublicListedOrg } from '../../lib/types.js';
import { requireResult, useSalesforceCall } from './components/client.js';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';

type Status = Awaited<ReturnType<Guardrail['status']>>;
const modes = [
  { value: 'inherit', label: 'Follow Zana (default)' },
  { value: 'yolo', label: 'YOLO' },
  { value: 'standard', label: 'Standard' },
  { value: 'strict', label: 'Ask every time' },
  { value: 'block', label: 'Block changes and exports' }
] as const;

const descriptions: Record<ApprovalMode, string> = {
  inherit:
    'Full Access uses YOLO. Approve for me uses Standard. Accept Edits asks every time. Without a recorded mode, Standard applies. Choosing another policy overrides Zana for this org.',
  yolo:
    'Use Standard approvals and group simultaneous requests covered by the same thread approval. Writes still require individual confirmation.',
  standard:
    'You can remember exact SOQL exports for one thread. Agentforce runs on production and unknown orgs ask once per thread.',
  strict: 'Ask again for each action that requires approval, including repeat exports and Agentforce runs.',
  block:
    'Deny guarded writes, exports, anonymous Apex, live previews and lifecycle changes. Existing Agentforce compute rules still apply.'
};

export function ApprovalSettings({ pluginId }: { pluginId: string }) {
  const call = useSalesforceCall(pluginId);
  const [orgs, setOrgs] = useState<PublicListedOrg[]>([]);
  const [id, select] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    call('orgs', { refresh: revision > 0 })
      .then((result) => {
        const { orgs, selectedAlias } = requireResult<{ orgs: PublicListedOrg[]; selectedAlias?: string }>(
          result
        );
        if (!active) return;
        const rows = [
          ...new Map(
            orgs
              .filter((o) => /^00D[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(o.orgId))
              .map((o) => [o.orgId.slice(0, 15), o])
          ).values()
        ];
        setOrgs(rows);
        select(
          (previous) =>
            rows.find((o) => o.orgId === previous)?.orgId ??
            rows.find((o) => o.alias === selectedAlias || o.username === selectedAlias)?.orgId ??
            rows[0]?.orgId ??
            ''
        );
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [call, revision]);
  return (
    <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
      {loading ? (
        <span role="status">Loading orgs…</span>
      ) : error ? (
        <span role="alert">Could not load orgs.</span>
      ) : !id ? (
        <span>Connect a Salesforce org to set an approval policy.</span>
      ) : (
        <>
          <SalesforcePicklist
            ariaLabel="Approval org"
            value={id}
            onChange={select}
            searchable
            options={orgs.map((o) => ({
              value: o.orgId,
              label: (o.alias || o.username) + ' · ' + o.kind + ' · ' + o.orgId.slice(9, 15)
            }))}
          />
          <Policy key={id} orgId={id} pluginId={pluginId} />
        </>
      )}
      <button
        className="btn"
        type="button"
        disabled={loading}
        style={{ justifySelf: 'start' }}
        onClick={() => reload((n) => n + 1)}
      >
        Refresh approvals
      </button>
    </div>
  );
}

function Policy({ pluginId, orgId }: { pluginId: string; orgId: string }) {
  const call = useSalesforceCall(pluginId);
  const [status, set] = useState<Status>();
  const [busy, pending] = useState(false);
  const [notice, notify] = useState('');
  const [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    call('approvals.status', { orgId })
      .then((result) => {
        if (active) set(requireResult<Status>(result));
      })
      .catch(() => {
        if (active) fail('Could not load the policy. Refresh approvals to try again.');
      });
    return () => {
      active = false;
    };
  }, [call, orgId]);
  async function update(mode?: ApprovalMode) {
    pending(true);
    notify('');
    try {
      const result = await call('approvals.update', {
        orgId,
        ...(mode ? { action: 'save', mode } : { action: 'forget' })
      });
      set(requireResult<Status>(result));
      notify(mode ? 'Policy saved. Previous approvals cleared.' : 'Approvals cleared for this org.');
    } catch {
      fail('Could not confirm this change. Refresh approvals before retrying.');
    } finally {
      pending(false);
    }
  }
  if (error) return <span role="alert">{error}</span>;
  if (!status) return <span role="status">Checking policy…</span>;
  return (
    <>
      <SalesforcePicklist<ApprovalMode>
        ariaLabel="Approval policy"
        value={status.mode}
        options={[...modes]}
        searchable={false}
        disabled={busy}
        onChange={(mode) => void update(mode)}
      />
      <span>{descriptions[status.mode]}</span>
      <span style={{ color: 'var(--text-muted)' }}>
        Applies across projects to Salesforce plugin approval requests for this org. No policy grants
        unattended deployment. Changing policy clears saved approvals and invalidates pending reviews.
      </span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn" disabled={busy} onClick={() => void update()}>
          Forget approvals for this org
        </button>
        <span>{status.remembered} remembered</span>
      </div>
      {notice && <span role="status">{notice}</span>}
      <details>
        <summary style={{ cursor: 'pointer' }}>Recent decisions · {status.recent.length}</summary>
        {!status.recent.length && <p>No approval requests since the plugin started.</p>}
        {status.recent.map(({ time, kind, outcome }, index) => (
          <div key={index} style={{ padding: '5px 0', overflowWrap: 'anywhere' }}>
            {new Date(time).toLocaleString()} · {kind} · {outcome}
          </div>
        ))}
      </details>
    </>
  );
}
