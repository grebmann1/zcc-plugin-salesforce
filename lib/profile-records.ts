import type { PublicListedOrg, SalesforceQueryResult, SalesforceSdk } from './sdk-contract.js';

export type ProfileReader = Pick<SalesforceSdk, 'listOrgs' | 'query'>;
export type ProfileOrg = { id: string; label: string; origin: string; connectionId?: string };
export type ProfileReply<T> = { ok: true; value: T } | { ok: false; error: string };

export const fields = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {};
export const shortText = (value: unknown, max = 255) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export function isSalesId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/.test(value);
}

export const connectionOf = (org: ProfileOrg) => org.connectionId ?? org.id;

export function sameSalesId(left: unknown, right: unknown): boolean {
  if (!isSalesId(left) || !isSalesId(right)) return false;
  return left.length === 15 || right.length === 15 ? left.slice(0, 15) === right.slice(0, 15) : left.toLowerCase() === right.toLowerCase();
}

export function isProfileConnectionId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const [id, user, extra] = value.split('.');
  return isSalesId(id) && extra === undefined && (user === undefined || /^[0-9a-f]{24}$/.test(user));
}

async function qualifiedKey(org: PublicListedOrg) {
  const bytes = new TextEncoder().encode(org.username.toLowerCase());
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const key = Array.from(digest.slice(0, 12), byte => byte.toString(16).padStart(2, '0')).join('');
  return org.orgId + '.' + key;
}

function connected(orgs: PublicListedOrg[]) {
  return orgs.filter(org => isSalesId(org.orgId) && org.username.trim() && org.connectedStatus === 'Connected');
}

export async function listProfileConnections(orgs: PublicListedOrg[]) {
  const rows = connected(orgs);
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.orgId, (counts.get(row.orgId) ?? 0) + 1);
  return Promise.all(rows.map(async row => {
    const sharedOrg = counts.get(row.orgId)! > 1;
    const label = row.alias || row.username;
    return { id: await qualifiedKey(row),
      label: sharedOrg && label !== row.username ? label + ' · ' + row.username : label };
  }));
}

export async function resolveProfileOrg(sdk: ProfileReader, id: unknown) {
  if (!isProfileConnectionId(id)) throw new Error('Choose a Salesforce org.');
  const [orgId, user] = id.split('.');
  const candidates = connected(await sdk.listOrgs()).filter(entry => sameSalesId(entry.orgId, orgId));
  if (!user && candidates.length > 1) throw new Error('Multiple users are connected to this Salesforce org. Select a connection.');
  const org = user ? (await Promise.all(candidates.map(async row => ({ row, key: await qualifiedKey(row) })))).find(item => item.key.endsWith('.' + user))?.row : candidates[0];
  if (!org) throw new Error('This Salesforce org is unavailable. Reconnect or choose another org.');
  let url: URL;
  try { url = new URL(org.instanceUrl); } catch { throw new Error('Salesforce returned an invalid record URL.'); }
  if (url.protocol !== 'https:') throw new Error('Salesforce returned an invalid record URL.');
  return {
    org: { id: org.orgId, label: org.alias || org.username, origin: url.origin, connectionId: await qualifiedKey(org) },
    alias: org.username,
  };
}

export function confirmResult(result: SalesforceQueryResult, orgId: string, username: string) {
  if (!sameSalesId(result.org.orgId, orgId) || result.org.username.toLowerCase() !== username.toLowerCase()) throw new Error('Salesforce returned a different org. Choose the connection again.');
  let url: URL;
  try { url = new URL(result.org.instanceUrl); } catch { throw new Error('Salesforce returned an invalid record URL.'); }
  if (url.protocol !== 'https:') throw new Error('Salesforce returned an invalid record URL.');
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && [
    'Choose a Salesforce org.', 'Multiple users are connected to this Salesforce org. Select a connection.', 'This Salesforce org is unavailable. Reconnect or choose another org.',
    'Salesforce returned a different org. Choose the connection again.', 'Salesforce returned an invalid record URL.',
  ].includes(error.message)) return error.message;
  return fallback;
}
