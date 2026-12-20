import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Cloud,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal
} from 'lucide-react';
import {
  orgKey,
  threadApprovalModes,
  type ApprovalMode,
  type Guardrail,
  type RunMode
} from '../../lib/guardrail.js';
import type { EnvelopeKind, PublicListedOrg } from '../../lib/types.js';
import { requireResult, useSalesforceCall } from './components/client.js';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';
import { APPROVAL_STYLES } from './approval-styles.js';

type Status = Awaited<ReturnType<Guardrail['status']>>;
const labels: Record<ApprovalMode, string> = {
  inherit: 'Follow Zana (default)',
  yolo: 'YOLO',
  standard: 'Standard',
  strict: 'Ask every time',
  block: 'Block changes and exports'
};
const modes = (
  [
    ['inherit', 'Use the permission mode of each thread'],
    ['yolo', 'Group matching requests when an approval covers them'],
    ['standard', 'Allow optional reuse for matching exports'],
    ['strict', 'Review each guarded request separately'],
    ['block', 'Deny writes, exports and live previews']
  ] as const
).map(([value, description]) => ({ value, label: labels[value], description }));

const threadModes: [RunMode, string][] = [
  ['full', 'Full Access'],
  ['auto', 'Approve for me'],
  ['accept-edits', 'Accept Edits']
];

const actions: Record<EnvelopeKind, string> = {
  'org.production.read': 'Production read',
  'org.unknown.read': 'Unknown org read',
  'org.compute': 'Agentforce run',
  'org.write': 'Salesforce write',
  'apex.anonymous': 'Anonymous Apex',
  'soql.unbounded': 'SOQL query',
  'soql.export': 'SOQL export',
  'agent.publish': 'Publish agent',
  'agent.activate': 'Activate agent',
  'agent.deactivate': 'Deactivate agent',
  'agent.preview.live': 'Live preview'
};
const outcomes: Record<string, string> = {
  remembered: 'Remembered',
  reused: 'Reused',
  once: 'Approved once',
  denied: 'Denied',
  blocked: 'Blocked',
  cancelled: 'Cancelled',
  headless: 'No thread',
  unavailable: 'Review unavailable',
  settings: 'Settings unavailable',
  changed: 'Policy changed',
  timeout: 'Expired'
};

export function ApprovalSettings({ pluginId }: { pluginId: string }) {
  const call = useSalesforceCall(pluginId);
  const [orgs, setOrgs] = useState<PublicListedOrg[]>([]);
  const [id, select] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, pending] = useState(false);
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
          ...new Map(orgs.filter((o) => orgKey(o.orgId)).map((o) => [orgKey(o.orgId), o])).values()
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
  const org = orgs.find((o) => o.orgId === id);
  return (
    <div className="sf-approvals">
      <style>{APPROVAL_STYLES}</style>
      <div className="sfa-line sfa-toolbar">
        {!loading && !error && org && (
          <>
            <span
              className="sfa-tag"
              data-tone={org.kind === 'production' || org.kind === 'unknown' ? 'warning' : 'positive'}
            >
              {org.kind}
            </span>
            <code>{org.orgId}</code>
          </>
        )}
        <button
          className="sfa-link"
          type="button"
          disabled={loading || busy}
          onClick={() => reload((n) => n + 1)}
        >
          <RefreshCw size={14} aria-hidden />
          Refresh approvals
        </button>
      </div>
      {loading ? (
        <span role="status">Loading orgs…</span>
      ) : error ? (
        <span role="alert">Could not load orgs.</span>
      ) : !org ? (
        <span>Connect a Salesforce org to set an approval policy.</span>
      ) : (
        <div className="sfa-fields">
          <div className="sfa-field">
            <span>Salesforce org</span>
            <SalesforcePicklist
              ariaLabel="Approval org"
              value={id}
              onChange={select}
              disabled={busy}
              searchable
              searchPlaceholder="Find an org or ID"
              triggerIcon={<Cloud size={16} aria-hidden />}
              options={orgs.map((o) => ({
                value: o.orgId,
                label: o.alias || o.username,
                description: o.kind + ' · ' + o.orgId
              }))}
            />
          </div>
          <Policy key={id} orgId={id} pluginId={pluginId} busy={busy} pending={pending} />
        </div>
      )}
    </div>
  );
}

function Policy({
  pluginId,
  orgId,
  busy,
  pending
}: {
  pluginId: string;
  orgId: string;
  busy: boolean;
  pending: (value: boolean) => void;
}) {
  const call = useSalesforceCall(pluginId);
  const [status, set] = useState<Status>();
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
    if (busy || mode === status?.mode) return;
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
  return (
    <>
      {error ? (
        <span role="alert">{error}</span>
      ) : !status ? (
        <span role="status">Checking policy…</span>
      ) : (
        <div className="sfa-field">
          <span>Approval policy</span>
          <SalesforcePicklist<ApprovalMode>
            ariaLabel="Approval policy"
            value={status.mode}
            options={modes}
            triggerIcon={<SlidersHorizontal size={15} aria-hidden />}
            searchable={false}
            disabled={busy}
            onChange={(mode) => void update(mode)}
          />
        </div>
      )}
      {status && !error && (
        <>
          <div className="sfa-panel">
            <div className="sfa-line">
              {status.mode === 'inherit' ? (
                <>
                  <strong>Follows each Zana thread</strong>
                  <span className="sfa-tag">Automatic</span>
                </>
              ) : (
                <>
                  <strong>Manual override</strong>
                  <button
                    type="button"
                    className="sfa-link"
                    disabled={busy}
                    onClick={() => void update('inherit')}
                  >
                    <RotateCcw size={14} aria-hidden />
                    Restore Follow Zana
                  </button>
                </>
              )}
            </div>
            <PolicySummary mode={status.mode} />
            <div className="sfa-note">
              <ShieldCheck size={17} aria-hidden />
              <span>
                Deployments always require approval. Policy changes apply across projects, clear remembered
                approvals and invalidate pending reviews for this org.
              </span>
            </div>
          </div>
          {(busy || notice) && <span role="status">{busy ? 'Saving…' : notice}</span>}
          <div className="sfa-panel">
            <div className="sfa-line">
              <strong>{status.remembered} remembered</strong>
              <button className="btn" type="button" disabled={busy} onClick={() => void update()}>
                Forget approvals for this org
              </button>
            </div>
            <DecisionHistory recent={status.recent} />
          </div>
        </>
      )}
    </>
  );
}

function PolicySummary({ mode }: { mode: ApprovalMode }) {
  const blocked = mode === 'block';
  const rows =
    mode === 'inherit'
      ? threadModes.map(([key, name]) => [name, labels[threadApprovalModes[key]]])
      : [
          ['Writes and live previews', blocked ? 'Blocked' : 'Ask every time'],
          ['SOQL exports', blocked ? 'Blocked' : mode === 'strict' ? 'Ask every time' : 'Optional reuse'],
          ['Agentforce runs', mode === 'strict' ? 'Ask every time' : 'Once per thread']
        ];
  return (
    <>
      <dl className="sfa-mapping">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <ArrowRight size={13} aria-hidden />
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="sfa-sub">
        {mode === 'inherit' ? (
          'Standard applies when the thread mode is unavailable.'
        ) : (
          <>
            {mode === 'yolo' && 'YOLO groups simultaneous requests only when one approval covers them. '}
            {blocked && 'The block also covers anonymous Apex and agent lifecycle changes. '}
            {(mode === 'yolo' || mode === 'standard') &&
              'Only matching exports you explicitly approve can repeat in the same thread. '}
            The Agentforce run rule applies to production and unknown orgs.
          </>
        )}
      </div>
    </>
  );
}

function DecisionHistory({ recent }: Pick<Status, 'recent'>) {
  return (
    <details open className="sfa-history">
      <summary>
        <History size={15} aria-hidden />
        Recent decisions <span className="sfa-sub">{recent.length}</span>
        <ChevronDown size={15} aria-hidden />
      </summary>
      {!recent.length && <div className="sfa-sub">No approval requests since the plugin started.</div>}
      {recent.map(({ time, kind, outcome }, index) => {
        const date = new Date(time);
        return (
          <div className="sfa-event" key={index}>
            <time dateTime={date.toISOString()} title={date.toLocaleString()}>
              {date.toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit'
              })}
            </time>
            <span>{actions[kind] ?? kind}</span>
            <span
              className="sfa-tag"
              data-tone={
                ['remembered', 'reused', 'once'].includes(outcome)
                  ? 'positive'
                  : outcome === 'denied' || outcome === 'blocked'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {outcomes[outcome] ?? outcome}
            </span>
          </div>
        );
      })}
    </details>
  );
}
