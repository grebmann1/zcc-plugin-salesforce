import type { EnvelopeKind, GuardrailDecision, OrgKind, SafetyEnvelope } from './types.js';
import { isConfirmingOrg } from './org-resolution.js';

export const approvalModes = ['inherit', 'standard', 'strict', 'block', 'yolo'] as const;
export type ApprovalMode = (typeof approvalModes)[number];
export type RunMode = 'full' | 'auto' | 'accept-edits';
export const threadApprovalModes = { full: 'yolo', auto: 'standard', 'accept-edits': 'strict' } as const;
export function isApprovalMode(value: unknown): value is ApprovalMode {
  return approvalModes.some((mode) => mode === value);
}

// Salesforce IDs are case-sensitive in 15-character form. Never key grants by alias.
export function orgKey(id?: string) {
  return id && /^00D[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/.test(id) ? id.slice(0, 15) : undefined;
}

export interface GuardrailRequest extends Omit<SafetyEnvelope, 'kind' | 'reuse'> {
  threadId: string;
  kind?: EnvelopeKind;
}

type ConfirmFn = (envelope: SafetyEnvelope, threadId: string) => Promise<GuardrailDecision>;
type ModeReader = (org: string) => Promise<unknown>;
type DecisionRecord = { time: number; kind: EnvelopeKind; outcome: string };
type Grant = { org: string; thread: string };
const refused = (reason: GuardrailDecision['reason']): GuardrailDecision => ({ approved: false, reason });
const accepted = (): GuardrailDecision => ({ approved: true, reason: 'submitted' });

export class Guardrail {
  private readonly session = new Map<string, Grant>();
  private readonly recent = new Map<string, DecisionRecord[]>();
  private readonly pending = new Set<Grant>();

  // Only share a pending review when its result can explicitly cover both requests.
  private readonly reviews = new Map<string, { ticket: Grant; result: Promise<GuardrailDecision> }>();

  constructor(
    private readonly confirm: ConfirmFn,
    private readonly readMode: ModeReader = async () => 'inherit',
    private readonly readRunMode: (threadId: string) => Promise<RunMode | null> = async () => null
  ) {}

  private clear(matches: (grant: Grant) => boolean): void {
    for (const [key, grant] of this.session) if (matches(grant)) this.session.delete(key);
    for (const [key, review] of this.reviews) if (matches(review.ticket)) this.reviews.delete(key);
    for (const grant of this.pending) if (matches(grant)) this.pending.delete(grant);
  }

  clearThread(threadId: string): void {
    this.clear((grant) => grant.thread === threadId);
  }

  clearOrg(org: string): void {
    this.clear((grant) => grant.org === org);
  }

  private async policy(org: string, threadId?: string) {
    const mode = await this.readMode(org);
    if (!isApprovalMode(mode)) throw new Error('Invalid approval settings.');
    if (mode !== 'inherit') return { mode, effectiveMode: mode, source: 'manual', runMode: null } as const;
    const runMode = threadId?.trim() ? await this.readRunMode(threadId) : null;
    return {
      mode,
      effectiveMode: runMode ? threadApprovalModes[runMode] : 'standard',
      source: runMode ? 'thread' : 'fallback',
      runMode
    } as const;
  }

  async status(org: string, threadId?: string) {
    return {
      ...(await this.policy(org, threadId)),
      remembered: [...this.session.values()].filter((grant) => grant.org === org).length,
      recent: this.recent.get(org) ?? []
    };
  }

  async mediate(request: GuardrailRequest): Promise<GuardrailDecision> {
    const { kind, threadId, orgKind } = request;
    if (!kind || !confirms(kind)) return accepted();
    if (kind === 'org.compute' && !isConfirmingOrg(orgKind)) return accepted();
    const org = orgKey(request.orgId);
    const record = (decision: GuardrailDecision, outcome: string = decision.reason) => {
      if (org) {
        const history = this.recent.get(org) ?? [];
        this.recent.set(org, [{ time: Date.now(), kind, outcome }, ...history].slice(0, 10));
      }
      return decision;
    };
    if (!threadId?.trim()) return record(refused('headless'));
    // An invalidated in-flight approval must never put a revoked grant back.
    const ticket = { org: org ?? '', thread: threadId };
    this.pending.add(ticket);
    try {
      const { effectiveMode: mode, source } = org
        ? await this.policy(org, threadId)
        : { effectiveMode: 'strict', source: 'unverified' };
      if (!this.pending.has(ticket)) return record(refused('changed'));
      if (mode === 'block' && kind !== 'org.compute') return record(refused('blocked'));

      const reuse =
        mode !== 'strict' && org && reusesSession(kind) && (kind === 'org.compute' || !!request.fingerprint);
      const key = mode + ':' + sessionKey(threadId, { ...request, kind });
      const share = mode === 'yolo' && reuse;
      // A single-use answer belongs only to its requester. Recheck the queue
      // in case another waiter has already opened the next review.
      while (share) {
        const prior = this.reviews.get(key);
        if (!prior) break;
        const result = await prior.result;
        if (!this.pending.has(ticket)) return record(refused('changed'));
        if (!result.approved) return record(result);
      }
      if (reuse && this.session.has(key)) return record(accepted(), 'reused');

      const { threadId: _thread, ...envelope } = request;
      const review = this.confirm(
        {
          ...envelope,
          policy: mode + ' · ' + source,
          kind,
          reuse: reuse ? (kind === 'org.compute' ? 'thread' : 'optional') : 'once'
        },
        threadId
      ).then(async (decision) => {
        if (
          decision.approved &&
          share &&
          source === 'thread' &&
          (await this.readRunMode(threadId)) !== 'full'
        )
          return refused('changed');
        return decision;
      });
      if (share) this.reviews.set(key, { ticket, result: review });
      let decision: GuardrailDecision;
      try {
        decision = await review;
      } finally {
        if (share && this.reviews.get(key)?.ticket === ticket) this.reviews.delete(key);
      }
      if (!decision.approved) return record(decision);
      if (!this.pending.has(ticket)) return record(refused('changed'));
      if (reuse && (kind === 'org.compute' || decision.remember === true)) {
        if (this.session.size >= 512) this.session.delete(this.session.keys().next().value!);
        this.session.set(key, ticket);
        return record(accepted(), 'remembered');
      }
      return record(accepted(), 'once');
    } catch {
      return record(refused('settings'));
    } finally {
      this.pending.delete(ticket);
    }
  }
}

export function refusalMessage(reason: GuardrailDecision['reason'], action: string) {
  if (reason === 'headless')
    return 'No interactive thread for ' + action + '. Open the Salesforce tool beside a thread and retry.';
  if (reason === 'settings') return 'Cannot load Salesforce approval settings. Check the plugin and retry.';
  if (reason === 'unavailable')
    return 'The approval dialog could not open for ' + action + '. Reopen the thread and retry.';
  if (reason === 'timeout') return 'Approval expired for ' + action + '. Review the request again.';
  if (reason === 'changed')
    return 'Approvals changed while reviewing ' + action + '. Review the request again.';
  if (reason === 'blocked')
    return 'Blocked by this org’s policy for ' + action + '. Review Agent approvals in Salesforce settings.';
  return 'Operator ' + reason + ' ' + action + '.';
}

export function confirms(kind: EnvelopeKind): boolean {
  return kind !== 'org.production.read' && kind !== 'org.unknown.read' && kind !== 'soql.unbounded';
}

export function reusesSession(kind: EnvelopeKind): boolean {
  return kind === 'org.compute' || kind === 'soql.export';
}

export function sessionKey(threadId: string, envelope: SafetyEnvelope): string {
  return JSON.stringify([
    threadId,
    orgKey(envelope.orgId),
    envelope.orgKind,
    envelope.kind,
    envelope.fingerprint
  ]);
}

export function orgReadEnvelope(kind: OrgKind): EnvelopeKind | undefined {
  if (kind === 'production') return 'org.production.read';
  if (kind === 'unknown') return 'org.unknown.read';
  return undefined;
}

export function envelopeTitle(kind: EnvelopeKind): string {
  switch (kind) {
    case 'org.production.read':
      return 'Confirm production org access';
    case 'org.unknown.read':
      return 'Confirm unknown org access';
    case 'org.write':
      return 'Confirm Salesforce write';
    case 'apex.anonymous':
      return 'Confirm anonymous Apex';
    case 'org.compute':
      return 'Confirm Agentforce run';
    case 'soql.unbounded':
      return 'Confirm unbounded SOQL';
    case 'soql.export':
      return 'Confirm SOQL export';
    case 'agent.publish':
      return 'Confirm Agentforce publish';
    case 'agent.activate':
      return 'Confirm Agentforce activate';
    case 'agent.deactivate':
      return 'Confirm Agentforce deactivate';
    case 'agent.preview.live':
      return 'Confirm Agentforce live preview';
    default:
      return 'Confirm Salesforce action';
  }
}

export { isConfirmingOrg };
