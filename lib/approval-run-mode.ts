import type { RunMode } from './guardrail.js';

function mode(value: unknown): RunMode | null {
  return value === 'full' || value === 'auto' || value === 'accept-edits' ? value : null;
}

// The SDK's defaultExecutionOptions describes a launch default. Inspect only
// structured execution fields and acknowledged mode changes for this thread.
export async function approvalRunMode(
  list: () => Promise<readonly { type: string; payload: unknown }[]>
): Promise<RunMode | null> {
  try {
    const events = await list();
    for (const event of events) {
      const payload = event.payload as {
        execution?: { permissionMode?: unknown };
        operation?: unknown;
        status?: unknown;
        metadata?: { to?: unknown };
      } | null;
      if (
        event.type === 'system/operation' &&
        payload?.operation === 'permission_policy_change' &&
        payload.status === 'applied'
      )
        return mode(payload.metadata?.to);
      if (event.type === 'client/turn/requested' || event.type === 'thread/prepared')
        return mode(payload?.execution?.permissionMode);
    }
  } catch {
    // Older hosts may have no event access. Never infer Full Access from a provider name.
  }
  return null;
}
