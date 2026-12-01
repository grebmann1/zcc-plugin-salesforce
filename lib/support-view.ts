import type { SalesforceQueryResult } from './sdk-contract.js';
import {
  confirmResult, errorMessage, fields, isSalesId, resolveProfileOrg, sameSalesId, shortText,
  type ProfileOrg, type ProfileReader, type ProfileReply,
} from './profile-records.js';

const LIMIT = 150;
const CASE_FIELDS = 'Id, CaseNumber, Subject, Status, Priority, Origin, IsEscalated, Account.Name, Owner.Name, LastModifiedDate';
export type SupportCase = {
  id: string; number: string; subject: string; status: string; priority: string;
  origin: string; account: string; owner: string; escalated: boolean; updated: string;
};
export type CaseDetail = {
  org: ProfileOrg; record: SupportCase | null; description: string; milestone: { label: string; due: string } | null;
};
export type QueueList = { queues: { id: string; name: string }[]; available: boolean };
export type CaseList = { org: ProfileOrg; cases: SupportCase[]; more: boolean };
export type KnowledgeList = {
  org: ProfileOrg; available: boolean; more: boolean; articles: { id: string; title: string; summary: string }[];
};

function asCase(row: Record<string, unknown>): SupportCase[] {
  if (!isSalesId(row.Id)) return [];
  return [{
    id: row.Id, number: shortText(row.CaseNumber), subject: shortText(row.Subject) || 'Untitled case',
    status: shortText(row.Status), priority: shortText(row.Priority), origin: shortText(row.Origin),
    account: shortText(fields(row.Account).Name), owner: shortText(fields(row.Owner).Name),
    escalated: row.IsEscalated === true || row.Status === 'Escalated', updated: shortText(row.LastModifiedDate),
  }];
}

type Read = (soql: string) => Promise<SalesforceQueryResult>;
function records(result: SalesforceQueryResult) {
  if (result.response.status !== 200 || !result.records) throw new Error('query failed');
  return result.records;
}
function unsupported(result: SalesforceQueryResult) {
  const errors = result.response.json;
  return result.response.status === 403 || (Array.isArray(errors) && errors.some(error =>
    ['INVALID_TYPE', 'INVALID_FIELD', 'INSUFFICIENT_ACCESS', 'INSUFFICIENT_ACCESS_OR_READONLY'].includes(fields(error).errorCode as string)));
}

export function registerSupportView(
  registerRpc: (method: string, handler: (input: unknown) => unknown) => void, sdk: ProfileReader,
) {
  function register<T>(method: string, failure: string, handler: (args: Record<string, unknown>, org: ProfileOrg, read: Read) => Promise<T>) {
    async function run(input: unknown): Promise<ProfileReply<T>> {
      try {
        const args = fields(input);
        const { org, alias } = await resolveProfileOrg(sdk, args.orgId);
        const signal = AbortSignal.timeout(12_000);
        const read: Read = async soql => {
          const result = await sdk.query(soql, { alias, signal });
          confirmResult(result, org.id, alias);
          return result;
        };
        return { ok: true, value: await handler(args, org, read) };
      } catch (error) { return { ok: false, error: errorMessage(error, failure) }; }
    }
    registerRpc(method, run);
    return run;
  }

  register<QueueList>('support.queues', 'Could not read case queues.', async (_args, _org, read) => {
    const result = await read("SELECT Id, Name FROM Group WHERE Type = 'Queue' AND Id IN (SELECT QueueId FROM QueueSobject WHERE SobjectType = 'Case') ORDER BY Name, Id LIMIT 150");
    if (unsupported(result)) return { available: false, queues: [] };
    return { available: true, queues: records(result).slice(0, LIMIT).flatMap(row =>
      isSalesId(row.Id) ? [{ id: row.Id, name: shortText(row.Name) }] : []) };
  });

  register<CaseList>('support.cases', 'Could not read this case queue.', async (args, org, read) => {
    const filter = args.filter ?? 'mine';
    let scope = '';
    let condition = '';
    if (filter === 'mine') scope = ' USING SCOPE mine';
    else if (filter === 'escalated') condition = " AND (IsEscalated = true OR Status = 'Escalated')";
    else if (filter === 'queued') condition = " AND OwnerId IN (SELECT Id FROM Group WHERE Type = 'Queue')";
    else if (isSalesId(filter) && filter.startsWith('00G')) condition = ` AND OwnerId = '${filter}'`;
    else if (filter !== 'all') throw new Error('invalid case filter');
    const result = await read(`SELECT ${CASE_FIELDS} FROM Case${scope} WHERE IsClosed = false${condition} ORDER BY LastModifiedDate DESC, Id LIMIT ${LIMIT + 1}`);
    const rows = records(result);
    return { org, cases: rows.slice(0, LIMIT).flatMap(asCase), more: rows.length > LIMIT || !result.done };
  });

  const caseFor = register<CaseDetail>('support.case', 'Could not read this Salesforce case.', async (args, org, read) => {
    const id = args.recordId;
    if (!isSalesId(id) || !id.startsWith('500')) throw new Error('invalid case id');
    const result = await read(`SELECT ${CASE_FIELDS}, Description FROM Case WHERE Id = '${id}' LIMIT 1`);
    const row = records(result).find(entry => sameSalesId(entry.Id, id));
    const record = row && asCase(row)[0];
    if (!record) return { org, record: null, description: '', milestone: null };
    const milestones = await read(`SELECT TargetDate, MilestoneType.Name FROM CaseMilestone WHERE CaseId = '${id}' AND IsCompleted = false ORDER BY TargetDate ASC LIMIT 1`).catch(() => null);
    // A missing or temporarily unavailable entitlement service cannot hide the case itself.
    const next = milestones?.response.status === 200 ? milestones.records?.[0] : undefined;
    const due = shortText(next?.TargetDate);
    return {
      org, record, description: shortText(row.Description, 6000),
      milestone: due && Number.isFinite(Date.parse(due)) ? { label: shortText(fields(next?.MilestoneType).Name) || 'Next milestone', due } : null,
    };
  });

  register<KnowledgeList>('support.knowledge', 'Could not read published knowledge articles.', async (_args, org, read) => {
    const result = await read("SELECT Id, Title, Summary FROM KnowledgeArticleVersion WHERE PublishStatus = 'Online' ORDER BY LastPublishedDate DESC, Id LIMIT 151");
    if (unsupported(result)) return { org, available: false, more: false, articles: [] };
    const rows = records(result);
    return { org, available: true, more: rows.length > LIMIT || !result.done, articles: rows.slice(0, LIMIT).flatMap(row =>
      isSalesId(row.Id) ? [{ id: row.Id, title: shortText(row.Title), summary: shortText(row.Summary, 1000) }] : []) };
  });
  return caseFor;
}
