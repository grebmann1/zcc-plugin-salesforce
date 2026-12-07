import { useEffect, useState } from 'react';
import { callPluginRpc } from '@zana-ai/zcc-plugin-sdk/app';

const connector = 'zana-google-connector';
type GoogleEvent = { id: string; title: string; when: string; allDay: boolean; until?: string };
export type GoogleAgenda = { state: 'connected'; items: GoogleEvent[]; more: boolean } |
  { state: 'loading' | 'missing' | 'expired' | 'disconnected' | 'unavailable' };

async function read(start: number, end: number): Promise<GoogleAgenda> {
  try {
    const result = await callPluginRpc(connector, 'desktop.calendarAgenda', {start, end}) as GoogleAgenda;
    if (result?.state === 'connected' && Array.isArray(result.items)) return result;
    if (result?.state === 'expired' || result?.state === 'disconnected') return result;
    return {state:'unavailable'};
  } catch (error) {
    return {state:/unknown rpc|plugin not found/i.test(String(error)) ? 'missing' : 'unavailable'};
  }
}

export function useGoogleAgenda(start: number, end: number) {
  const [value, setValue] = useState<{ start: number; end: number; data: GoogleAgenda }>();
  const [authorizing, setAuthorizing] = useState(false);
  const [notice, setNotice] = useState('');
  async function authorize() {
    setAuthorizing(true);
    setNotice('');
    try {
      const result = await callPluginRpc(connector,'desktop.connect',{}) as {state: string};
      if (result.state !== 'opened') throw new Error();
      setNotice('Finish authorization in your browser, then return to your agenda.');
    } catch { setNotice('Could not start Google Calendar authorization. Try again.'); }
    finally { setAuthorizing(false); }
  }
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void read(start, end).then(data => { if (active) setValue({ start, end, data }); });
    return () => { active = false; };
  }, [start, end, revision]);
  useEffect(() => {
    const refresh = () => { setNotice(''); setRevision(n => n + 1); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const data: GoogleAgenda = value?.start === start && value.end === end ? value.data : { state: 'loading' };
  return { data, authorize, authorizing, notice, refresh: () => setRevision(n => n + 1) };
}
