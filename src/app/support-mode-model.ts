import { isProfileConnectionId, isSalesId } from '../../lib/profile-records.js';

export type SupportPage = 'queue' | 'escalations' | 'knowledge';
export type SupportRoute = { page: SupportPage; orgId?: string; recordId?: string; filter: string };

export function supportRoute(subPath: string): SupportRoute {
  const [page, orgId, value, extra] = subPath.split('~');
  const fallback: SupportRoute = { page: 'queue', filter: 'mine' };
  if (extra !== undefined || (orgId && !isProfileConnectionId(orgId))) return fallback;
  if (!orgId && (page === 'all-open' || page === 'queued')) return { page: 'queue', filter: page === 'all-open' ? 'all' : 'queued' };
  if (page === 'case' && isProfileConnectionId(orgId) && isSalesId(value) && value.startsWith('500')) {
    return { page: 'queue', orgId, recordId: value, filter: 'mine' };
  }
  if (page === 'knowledge' || page === 'escalations') return { page, orgId, filter: page === 'escalations' ? 'escalated' : 'mine' };
  if (page === 'queue') return {
    page, orgId, filter: value === 'all' || value === 'queued' || (isSalesId(value) && value.startsWith('00G')) ? value : 'mine',
  };
  return fallback;
}

export function queuePath(orgId: string, filter: string) {
  return filter === 'mine' ? `queue~${orgId}` : `queue~${orgId}~${filter}`;
}

export const casePath = (orgId: string, id: string) => `case~${orgId}~${id}`;

export function supportDestinationPath(id: string, orgId?: string) {
  if (!orgId) return id;
  if (id === 'all-open' || id === 'queued') return queuePath(orgId, id === 'all-open' ? 'all' : 'queued');
  return `${id}~${orgId}`;
}

export function supportDestinationForPath(subPath: string): SupportPage | readonly SupportPage[] | undefined {
  const route = supportRoute(subPath);
  const page = subPath.split('~', 1)[0];
  if (route.recordId) return ['queue', 'escalations'];
  if (!page || page === route.page || page === 'all-open' || page === 'queued') return route.page;
}
