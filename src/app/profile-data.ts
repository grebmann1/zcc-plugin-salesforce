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

export function useProfileRpc<T>(pluginId: string, method: string, args: object | null, version = 0, keepPrevious = false) {
  const json = args && JSON.stringify(args);
  const identity = JSON.stringify([pluginId, method, json]);
  const request = JSON.stringify([pluginId, method, json, version]);
  const [state, setState] = useState<{ request: string; identity: string; value?: T; error?: string }>();
  useEffect(() => {
    if (!json) return;
    let active = true;
    void read(pluginId, method, json).then(raw => {
      if (!active) return;
      const reply = raw as { ok?: boolean; value?: T; snapshot?: T; error?: string } | null;
      if (method === 'sales.orgs' && Array.isArray(raw)) setState({ request, identity, value: raw as T });
      else if (reply?.ok) setState({ request, identity, value: reply.value ?? reply.snapshot });
      else setState({ request, identity, error: reply?.error || 'Could not read Salesforce data.' });
    }, () => { if (active) setState({ request, identity, error: 'Could not read Salesforce data.' }); });
    return () => { active = false; };
  }, [pluginId, method, json, request, identity]);
  return state?.request === request ? { value: state.value, error: state.error, busy: false } :
    { value: keepPrevious && state?.identity === identity ? state.value : undefined, error: undefined, busy: Boolean(json) };
}

export function profileDestinationPath(id: string, connectionId?: string): string {
  return connectionId ? `${id}~${connectionId}` : id;
}
