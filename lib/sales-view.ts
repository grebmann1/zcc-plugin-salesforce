import {
  confirmResult, errorMessage, fields, isSalesId, listProfileConnections, resolveProfileOrg, shortText as text, type ProfileReader, type ProfileOrg,
} from './profile-records.js';
export { isSalesId } from './profile-records.js';

import { readSalesAgenda } from './sales-agenda.js';

const LIMIT = 150;
const ACCOUNT_FIELDS = 'Id, Name, Industry, Type';
const OPPORTUNITY_FIELDS = 'Id, Name, AccountId, Account.Name, StageName, Amount, FORMAT(Amount) displayAmount, CloseDate, NextStep, Probability, LastActivityDate, Owner.Name';

export type SalesAccount = { id: string; name: string; industry: string; type: string };
export type SalesOpportunity = {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  stage: string;
  amount: string;
  closeDate: string;
  nextStep: string;
  probability: number | null;
  lastActivity: string;
  owner: string;
};
export type SalesSnapshot = {
  org: ProfileOrg;
  accounts: SalesAccount[];
  opportunities: SalesOpportunity[];
  fetchedAt: number;
  truncated: boolean;
};
export type SalesOrg = { id: string; label: string };

const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';

export function registerSalesView(
  registerRpc: (method: string, handler: (input: unknown) => unknown) => void,
  sdk: ProfileReader,
  now: () => number = Date.now
) {
  registerRpc('sales.orgs', async () => {
    const orgs = await sdk.listOrgs();
    return listProfileConnections(orgs);
  });

  async function snapshotFor(input: unknown): Promise<{ok: true; snapshot: SalesSnapshot} | {ok: false; error: string}> {
    const args = fields(input);
    try {
      const resolved = await resolveProfileOrg(sdk, args.orgId);
      const orgId = resolved.org.id;
      const options = { alias: resolved.alias, signal: AbortSignal.timeout(12_000) };
      const record = fields(args.record);
      if (args.record !== undefined && (!isSalesId(record.id) ||
          (record.object !== 'Account' && record.object !== 'Opportunity'))) {
        return { ok: false, error: 'Invalid Salesforce record.' };
      }
      if (args.scope !== undefined && args.scope !== 'mine' && args.scope !== 'all') {
        return { ok: false, error: 'Choose a Sales record scope.' };
      }
      // Salesforce evaluates this against the verified credential before sorting and limiting.
      const scope = args.scope === 'all' ? '' : ' USING SCOPE mine';
      const accountQuery = `SELECT ${ACCOUNT_FIELDS} FROM Account${scope} ORDER BY Name, Id LIMIT ${LIMIT}`;
      const opportunityQuery = `SELECT ${OPPORTUNITY_FIELDS} FROM Opportunity${scope} WHERE IsClosed = false ORDER BY CloseDate ASC NULLS LAST, Id LIMIT ${LIMIT}`;
      const accountDetail = record.object === 'Account';
      const opportunityDetail = record.object === 'Opportunity';
      const [accounts, opportunities] = await Promise.all([
        sdk.query(accountDetail ? `SELECT ${ACCOUNT_FIELDS} FROM Account WHERE Id = '${record.id}' LIMIT 1` : accountQuery, options),
        sdk.query(opportunityDetail ? `SELECT ${OPPORTUNITY_FIELDS} FROM Opportunity WHERE Id = '${record.id}' LIMIT 1`
          : accountDetail ? `SELECT ${OPPORTUNITY_FIELDS} FROM Opportunity WHERE IsClosed = false AND AccountId = '${record.id}' ORDER BY CloseDate, Id LIMIT ${LIMIT}` : opportunityQuery, options),
      ]);
      confirmResult(accounts, orgId, resolved.alias);
      confirmResult(opportunities, orgId, resolved.alias);
      if (accounts.response.status !== 200 || opportunities.response.status !== 200 || !accounts.records || !opportunities.records) {
        return { ok: false, error: 'Could not read Salesforce accounts and opportunities.' };
      }
      const snapshot: SalesSnapshot = {
        org: resolved.org,
        accounts: accounts.records.slice(0, LIMIT).flatMap(row => isSalesId(row.Id) ? [{
          id: row.Id, name: text(row.Name), industry: text(row.Industry), type: text(row.Type),
        }] : []),
        opportunities: opportunities.records.slice(0, LIMIT).flatMap(row => isSalesId(row.Id) ? [{
          id: row.Id,
          name: text(row.Name),
          accountId: isSalesId(row.AccountId) ? row.AccountId : '',
          accountName: text(fields(row.Account).Name),
          stage: text(row.StageName),
          amount: text(row.displayAmount) || (typeof row.Amount === 'number' ? String(row.Amount) : ''),
          closeDate: date(row.CloseDate),
          nextStep: text(row.NextStep, 500),
          probability: typeof row.Probability === 'number' ? row.Probability : null,
          lastActivity: date(row.LastActivityDate),
          owner: text(fields(row.Owner).Name),
        }] : []),
        fetchedAt: now(),
        truncated: (accounts.totalSize ?? 0) >= LIMIT || (opportunities.totalSize ?? 0) >= LIMIT ||
          accounts.done === false || opportunities.done === false,
      };
      return { ok: true, snapshot };
    } catch (error) { return { ok: false, error: errorMessage(error, 'Could not read Salesforce accounts and opportunities.') }; }
  }
  registerRpc('sales.agenda', args => readSalesAgenda(args, sdk));
  registerRpc('sales.snapshot', snapshotFor);
  return snapshotFor;
}
