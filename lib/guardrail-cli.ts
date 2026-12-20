import { approvalModes, isApprovalMode, orgKey, type ApprovalMode, type Guardrail } from './guardrail.js';
import type { PublicListedOrg } from './types.js';

export const guardrailUsage =
  'zcc sf guardrails [status | list | set <' +
  approvalModes.join('|') +
  '> | reset | forget] [--org <alias-or-id>] [--json]';

type Actions = {
  roster: () => Promise<PublicListedOrg[]>;
  selected: () => Promise<string | null>;
  status: (id: string) => ReturnType<Guardrail['status']>;
  update: (org: PublicListedOrg, mode?: ApprovalMode) => Promise<void>;
};

export async function guardrailCli(args: string[], actions: Actions) {
  const usage = { exitCode: 2, stderr: guardrailUsage + '\n' };
  let target: string | undefined;
  let json = false;
  const words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') json = true;
    else if (arg === '--org' && !target) {
      target = args[++i]?.trim();
      if (!target || target.startsWith('-')) return usage;
    } else words.push(arg);
  }
  const [command = 'status', value] = words;
  if (words.length > (command === 'set' ? 2 : 1)) return usage;
  if (command === '--help' || command === '-h')
    return {
      exitCode: 0,
      stdout:
        guardrailUsage +
        '\nSet and reset require human review in a Zana thread. Reset restores Follow Zana. Forget clears approvals only.\n'
    };
  if (
    !['list', 'status', 'set', 'forget', 'reset'].includes(command) ||
    (command === 'set' && !isApprovalMode(value)) ||
    (command === 'list' && target)
  )
    return usage;
  const roster = await actions.roster();
  let rows = roster;
  if (command !== 'list') {
    const selector = target ?? (await actions.selected());
    if (!selector) return { exitCode: 1, stderr: 'Choose an org with --org.\n' };
    rows = roster.filter(
      (o) =>
        o.alias === selector ||
        o.username === selector ||
        o.orgId === selector ||
        (selector.length === 15 && orgKey(o.orgId) === selector)
    );
    if (
      !rows.length ||
      rows.some((o) => !orgKey(o.orgId)) ||
      new Set(rows.map((o) => orgKey(o.orgId))).size !== 1
    )
      return { exitCode: 1, stderr: 'Choose a unique connected Salesforce org with --org.\n' };
    if (command === 'set' || command === 'reset' || command === 'forget')
      await actions.update(
        rows[0],
        command === 'reset' ? 'inherit' : command === 'forget' ? undefined : (value as ApprovalMode)
      );
  }
  const results = [];
  for (const [id, org] of new Map(rows.map((o) => [orgKey(o.orgId), o]))) {
    if (!id) continue;
    const { mode, effectiveMode, source, runMode, remembered } = await actions.status(id);
    results.push({ orgId: id, alias: org.alias, mode, effectiveMode, source, runMode, remembered });
  }
  const lines = results.map((row) =>
    [
      row.alias || row.orgId,
      row.orgId,
      'configured=' + row.mode,
      'effective=' + row.effectiveMode,
      'source=' + row.source,
      ...(row.runMode ? ['thread=' + row.runMode] : []),
      'remembered=' + row.remembered
    ].join('  ')
  );
  return {
    exitCode: 0,
    stdout:
      (json
        ? JSON.stringify(command === 'list' ? results : results[0])
        : lines.join('\n') || 'No connected orgs with Salesforce IDs.') + '\n'
  };
}
