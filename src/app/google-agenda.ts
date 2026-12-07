import { useEffect, useState } from 'react';
import { callPluginRpc } from '@zana-ai/zcc-plugin-sdk/app';

const connector = 'enterprise-integrations';
type GoogleEvent = { id: string; title: string; when: string; allDay: boolean; until?: string };
type AgendaResponse = { state: 'connected'; items: GoogleEvent[]; more: boolean } |
  { state: 'loading' | 'missing' | 'account' | 'expired' | 'disabled' | 'disconnected' | 'unavailable' | 'update' };

export type GoogleAgenda = AgendaResponse & { native?: boolean };
async function read(start: number, end: number): Promise<GoogleAgenda> {
  try {
    const native = await callPluginRpc('google-calendar', 'desktop.calendarAgenda', {start, end}) as AgendaResponse;
    if (native?.state === 'connected' && Array.isArray(native.items)) return {...native, native:true};
    if (native && ['expired','disconnected','unavailable'].includes(native.state)) return {...native, native:true};
    return {state:'unavailable', native:true};
  } catch (error) {
    if (!/unknown rpc|plugin not found/i.test(String(error))) return {state:'unavailable', native:true};
  }
  try {
    const result = await callPluginRpc(connector, 'calendarAgenda', { start, end }) as GoogleAgenda;
    if (result?.state === 'connected' && Array.isArray(result.items)) return result;
    if (result && ['disabled', 'account', 'expired', 'disconnected', 'unavailable'].includes(result.state)) return result;
    return { state: 'unavailable' };
  } catch (error) {
    if (!/unknown rpc|plugin not found/i.test(String(error))) return { state: 'unavailable' };
    try {
      await callPluginRpc(connector, 'snapshot');
      return { state: 'update' };
    } catch (probe) {
      return { state: /unknown rpc|plugin not found/i.test(String(probe)) ? 'missing' : 'unavailable' };
    }
  }
}

export function useGoogleAgenda(start: number, end: number) {
  const [value, setValue] = useState<{ start: number; end: number; data: GoogleAgenda }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void read(start, end).then(data => { if (active) setValue({ start, end, data }); });
    return () => { active = false; };
  }, [start, end, revision]);
  useEffect(() => {
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const data: GoogleAgenda = value?.start === start && value.end === end ? value.data : { state: 'loading' };
  return { data, refresh: () => setRevision(n => n + 1) };
}
