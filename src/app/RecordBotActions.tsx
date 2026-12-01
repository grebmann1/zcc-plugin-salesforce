import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare } from 'lucide-react';
import type { WorkProfileProps } from './profile-data.js';

type RecordKind = 'Account' | 'Opportunity' | 'Case';

interface RelatedThread { id: string; title: string | null }
interface RecordNavigation {
  recordConversations?(view: string): Promise<readonly RelatedThread[]>;
  onRecordConversationsChanged?(listener: () => void): () => void;
  openPanelAgent(options: {threadId: string; title?: string}): boolean;
  openPanelAgent(options: {
    title: string;
    draft: { prompt: string; view: string; bot: { contributorId: string; botId: string; recordKind: string; connectionLabel: string } };
  }): boolean;
}

const prompts: Record<RecordKind, string> = {
  Account: 'Review this account and suggest what I should do next.',
  Opportunity: 'Prepare a brief for this opportunity, including the next step and one open question.',
  Case: 'Review this case and suggest the next response.'
};

export function RecordBotActions({ profile, navigate, object, recordKey, orgLabel }: {
  profile?: WorkProfileProps; navigate: RecordNavigation; object: RecordKind; recordKey: string; orgLabel: string;
}) {
  const [failed, setFailed] = useState(false);
  const recordKind = 'salesforce/' + object;
  const bots = profile?.pinnedBots?.filter(bot => bot.recordKinds?.includes(recordKind));
  const [related, setRelated] = useState<{key: string; rows: readonly RelatedThread[]}>();
  const [error, setError] = useState('');
  const active = useRef<string | null>(null);
  useEffect(() => { active.current = recordKey; setError(''); setFailed(false); return () => { active.current = null; }; }, [recordKey]);
  useEffect(() => {
    if (!profile || !navigate.recordConversations) return;
    let version = 0;
    const load = async () => {
      const revision = ++version;
      try {
        const rows = await navigate.recordConversations!(recordKey);
        if (revision === version) { setRelated({ key: recordKey, rows }); setError(''); }
      } catch { if (revision === version) setRelated(undefined); }
    };
    void load();
    const unsubscribe = navigate.onRecordConversationsChanged?.(load);
    return () => { version++; unsubscribe?.(); };
  }, [profile?.id, navigate, recordKey]);
  const rows = related?.key === recordKey ? related.rows : [];
  if (!bots?.length && !rows.length) return null;
  return <section className="sf-sales-card sf-sales-section" aria-label="Work with a bot">
    {!!bots?.length && <><h2>Work with a bot</h2><div className="sf-sales-actions">
      {bots.map(({ contributorId, botId, name }) => <button key={contributorId + '/' + botId}
        type="button" className="sf-sales-button" onClick={() => {
          setFailed(!navigate.openPanelAgent({ title: name, draft: { prompt: prompts[object], view: recordKey,
            bot: { contributorId, botId, recordKind, connectionLabel: orgLabel } } }));
        }}><Bot size={15} /> Ask {name}</button>)}
    </div></>}
    {!!rows.length && <><h2>Record threads</h2><div className="sf-sales-actions">
      {rows.map(row => <button type="button" className="sf-sales-button" key={row.id} onClick={async () => {
        try {
          const current = await navigate.recordConversations?.(recordKey);
          if (active.current !== recordKey) return;
          if (!current?.some(thread => thread.id === row.id) || !navigate.openPanelAgent({ threadId: row.id, title: row.title ?? 'Record thread' })) {
            setError('This record conversation is unavailable.');
          }
        } catch { if (active.current === recordKey) setError('Could not open this record conversation.'); }
      }}><MessageSquare size={15} />{row.title || 'Record thread'}</button>)}
    </div></>}
    {error && <p role="alert">{error}</p>}{failed && <p role="alert">Open this record in a profile window to start a bot conversation.</p>}
  </section>;
}
