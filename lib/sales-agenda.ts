import {
  confirmResult, errorMessage, fields, isSalesId, resolveProfileOrg, shortText,
  type ProfileReader, type ProfileReply,
} from './profile-records.js';

export type AgendaItem = { id: string; title: string; when: string; until?: string; kind: 'event' | 'all-day' | 'close'; account: string };
export type AgendaSource = { items: AgendaItem[]; more: boolean; unavailable: boolean };
export type SalesAgendaData = { events: AgendaSource; closes: AgendaSource };
const dayMs = 86_400_000;
const limit = 100;
const skipped: AgendaSource = { items: [], unavailable: false, more: false };

// The date-only range follows the seller's civil calendar. Timed events use the
// two local midnights converted separately to UTC, including across DST changes.
function agendaRange(args: Record<string, unknown>, days: number) {
  if (typeof args.firstDay !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(args.firstDay)) return;
  const first = Date.parse(args.firstDay);
  if (!Number.isFinite(first) || new Date(first).toISOString().slice(0, 10) !== args.firstDay) return;
  const after = first + days * dayMs;
  if (typeof args.start !== 'number' || typeof args.end !== 'number' ||
      !Number.isSafeInteger(args.start) || !Number.isSafeInteger(args.end) ||
      Math.abs(args.end - args.start - days * dayMs) > 2 * 3_600_000 ||
      Math.abs(args.start - first) > 14 * 3_600_000 || Math.abs(args.end - after) > 14 * 3_600_000) return;
  return { first: args.firstDay, after: new Date(after).toISOString().slice(0, 10),
    start: new Date(args.start).toISOString(), end: new Date(args.end).toISOString() };
}

export async function readSalesAgenda(input: unknown, sdk: ProfileReader): Promise<ProfileReply<SalesAgendaData>> {
  const args = fields(input);
  const section = args.section;
  const range = agendaRange(args, section === 'events' ? 1 : 7);
  if (!range || (section !== undefined && section !== 'events' && section !== 'closes') ||
      (args.scope !== 'mine' && args.scope !== 'all')) return { ok: false, error: 'Invalid sales agenda range or scope.' };
  try {
    const { org, alias } = await resolveProfileOrg(sdk, args.orgId);
    const scope = args.scope === 'mine' ? ' USING SCOPE mine' : '';
    const options = { alias, signal: AbortSignal.timeout(12_000) };
    async function read(query: string, source: 'event' | 'close'): Promise<AgendaSource> {
      const result = await sdk.query(query, options).catch(() => null);
      if (result) confirmResult(result, org.id, alias);
      if (!result || result.response.status !== 200 || !result.records) return { items: [], unavailable: true, more: false };
      const items: AgendaItem[] = [];
      for (const row of result.records.slice(0, limit)) {
        if (!isSalesId(row.Id)) continue;
        const kind = source === 'close' ? 'close' : row.IsAllDayEvent === true ? 'all-day' : 'event';
        const when = shortText(kind === 'close' ? row.CloseDate : kind === 'all-day' ? row.ActivityDate : row.StartDateTime);
        if (!when || !Number.isFinite(Date.parse(when))) continue;
        const end = kind === 'event' ? shortText(row.EndDateTime) : '';
        const until = Date.parse(end) > Date.parse(when) ? end : undefined;
        items.push({ id: row.Id, kind, when, title: shortText(source === 'close' ? row.Name : row.Subject) ||
          (source === 'close' ? 'Opportunity' : 'Salesforce event'), account: shortText(fields(row.Account).Name), until });
      }
      return { items, unavailable: false, more: result.records.length > limit || result.done === false };
    }
    const [events, closes] = await Promise.all([
      section === 'closes' ? skipped :
        read(`SELECT Id, Subject, StartDateTime, EndDateTime, ActivityDate, IsAllDayEvent FROM Event${scope} WHERE ((IsAllDayEvent = false AND StartDateTime < ${range.end} AND (EndDateTime > ${range.start} OR (EndDateTime = null AND StartDateTime >= ${range.start}))) OR (IsAllDayEvent = true AND ActivityDate >= ${range.first} AND ActivityDate < ${range.after})) ORDER BY StartDateTime, Id LIMIT ${limit + 1}`, 'event'),
      section === 'events' ? skipped :
        read(`SELECT Id, Name, Account.Name, CloseDate FROM Opportunity${scope} WHERE IsClosed = false AND CloseDate >= ${range.first} AND CloseDate < ${range.after} ORDER BY CloseDate, Id LIMIT ${limit + 1}`, 'close'),
    ]);
    return { ok: true, value: { events, closes } };
  } catch (error) { return { ok: false, error: errorMessage(error, 'Could not read the Salesforce agenda.') }; }
}
