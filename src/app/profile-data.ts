import { useEffect, useState } from 'react';
import { callPluginRpc } from '@zana-ai/zcc-plugin-sdk/app';
import type { SalesOrg } from '../../lib/sales-view.js';

export type WorkProfileProps = {
  id: string;
  connectionId?: string;
  showContext: boolean;
  pinnedBots?: readonly { contributorId: string; botId: string; name: string; recordKinds?: readonly string[] }[];
  setConnection(id: string | undefined): void;
};
export type ProfilePageProps = { pluginId: string; subPath: string; viewProfile?: WorkProfileProps };
export type ProfileSidebarProps = ProfilePageProps & { active?: boolean; openPage(path?: string): void };

const inFlight = new Map<string, Promise<unknown>>();
function read(pluginId: string, method: string, json: string) {
  const key = JSON.stringify([pluginId, method, json]);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = Promise.resolve().then(() => callPluginRpc(pluginId, method, JSON.parse(json)))
    .finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}

export type PageContextNavigation = {
  setPanelScope?(scope: { id: string } | null): void;
  setPageContext?(context: { title: string; resourceId: string; view: string; mention: { providerId: string; itemId: string } } | null): void;
};

export function useRecordContext(navigation: PageContextNavigation, key?: string | null, title?: string) {
  useEffect(() => {
    if (!key || !title) return;
    navigation.setPanelScope?.({ id: key });
    navigation.setPageContext?.({ title: title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160) || 'Salesforce record', resourceId: key, view: key, mention: { providerId: 'crm-record', itemId: key } });
    return () => {
      navigation.setPageContext?.(null);
      navigation.setPanelScope?.(null);
    };
  }, [navigation, key, title]);
}

export function selectedConnection(orgs?: SalesOrg[], id?: string) {
  if (!id || !orgs) return id || '';
  if (orgs.some(row => row.id === id)) return id;
  const matches = orgs.filter(row => row.id.startsWith(id + '.'));
  return matches.length === 1 ? matches[0].id : '';
}

export async function listProfileConnections(pluginId: string): Promise<SalesOrg[]> {
  const raw = await read(pluginId, 'sales.orgs', '{}');
  if (!Array.isArray(raw)) throw new Error('Could not list Salesforce orgs.');
  return raw.filter((org): org is SalesOrg => typeof org?.id === 'string' && typeof org?.label === 'string')
    .map(({ id, label }) => ({ id, label }));
}

// Last good reply per request, so a reopened cockpit paints at once and refreshes in the background.
// Kept in this machine's renderer storage, capped, and ignored after a week.
const cacheStorageKey = 'salesforce:profile-cache:v1';
const cacheLimit = 40;
const cacheMaxAge = 7 * 24 * 60 * 60 * 1000;
const cacheEntryLimit = 512 * 1024;
type CachedReply = { value: unknown; savedAt: number };
let replyCache: Map<string, CachedReply> | undefined;

function cachedReplies() {
  if (replyCache) return replyCache;
  replyCache = new Map();
  try {
    const saved = JSON.parse(window.localStorage.getItem(cacheStorageKey) ?? '[]') as unknown;
    if (Array.isArray(saved)) for (const entry of saved) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1]?.savedAt === 'number') replyCache.set(entry[0], entry[1]);
    }
  } catch { /* An unreadable cache starts empty. */ }
  return replyCache;
}

function cachedReply<T>(identity: string): T | undefined {
  const entry = cachedReplies().get(identity);
  return entry && Date.now() - entry.savedAt <= cacheMaxAge ? entry.value as T : undefined;
}

function storeReply(identity: string, value: unknown) {
  const cache = cachedReplies();
  cache.delete(identity);
  if (value === undefined) return;
  try {
    if (JSON.stringify(value).length > cacheEntryLimit) return;
    cache.set(identity, { value, savedAt: Date.now() });
    while (cache.size > cacheLimit) cache.delete(cache.keys().next().value as string);
    window.localStorage.setItem(cacheStorageKey, JSON.stringify([...cache]));
  } catch { /* Caching is best-effort. */ }
}

/** Test hook: forget cached replies held in memory. */
export function resetProfileCache() { replyCache = undefined; }

/**
 * Read a Salesforce profile RPC. While a request is in flight it returns the last reply for the same
 * method and arguments (from this mount, or the persisted cache) with `busy: true`; a failed refresh
 * keeps that value next to the error.
 */
export function useProfileRpc<T>(pluginId: string, method: string, args: object | null, version = 0, keepPrevious = false) {
  const json = args && JSON.stringify(args);
  const identity = JSON.stringify([pluginId, method, json]);
  const request = JSON.stringify([pluginId, method, json, version]);
  const [state, setState] = useState<{ request: string; identity: string; value?: T; error?: string }>();
  useEffect(() => {
    if (!json) return;
    let active = true;
    const fail = (error: string) => { if (active) setState({ request, identity, error }); };
    void read(pluginId, method, json).then(raw => {
      const reply = raw as { ok?: boolean; value?: T; snapshot?: T; error?: string } | null;
      const value = method === 'sales.orgs' && Array.isArray(raw) ? raw as T : reply?.ok ? reply.value ?? reply.snapshot : undefined;
      if (method === 'sales.orgs' && Array.isArray(raw) || reply?.ok) {
        storeReply(identity, value);
        if (active) setState({ request, identity, value });
      } else fail(reply?.error || 'Could not read Salesforce data.');
    }, () => fail('Could not read Salesforce data.'));
    return () => { active = false; };
  }, [pluginId, method, json, request, identity]);
  const previous = state?.identity === identity && state.value !== undefined ? state.value : undefined;
  const stale = () => (keepPrevious ? previous : undefined) ?? (json ? cachedReply<T>(identity) : undefined);
  if (state?.request === request) return { value: state.error ? stale() : state.value, error: state.error, busy: false };
  return { value: stale(), error: undefined, busy: Boolean(json) };
}

export function profileDestinationPath(id: string, connectionId?: string): string {
  return connectionId ? `${id}~${connectionId}` : id;
}
