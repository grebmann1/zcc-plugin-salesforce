// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RecordBotActions } from './RecordBotActions.js';
afterEach(cleanup);
const key = 'opportunity~org.user~006001';
const profile = { id: 'salesforce/sales', showContext: true, setConnection() {}, pinnedBots: [
  { contributorId: 'test', botId: 'b1', name: 'Meeting Prep', recordKinds: ['salesforce/Opportunity'] },
  { contributorId: 'test', botId: 'b2', name: 'Triage', recordKinds: ['salesforce/Case'] }
] };
it('offers only eligible bots and opens an editable, explicitly scoped draft', () => {
  const openPanelAgent = vi.fn().mockReturnValue(false);
  render(<RecordBotActions profile={profile} object="Opportunity" recordKey={key} orgLabel="Test" navigate={{openPanelAgent}} />);
  expect(screen.queryByRole('button',{name:'Ask Triage'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Ask Meeting Prep'}));
  expect(openPanelAgent).toHaveBeenCalledWith({title:'Meeting Prep',draft:{view:key,prompt:expect.stringContaining('opportunity'),
    bot:{contributorId:'test',botId:'b1',recordKind:'salesforce/Opportunity',connectionLabel:'Test'}}});
  expect(screen.getByRole('alert').textContent).toContain('Open this record');
});
it('rechecks access when reopening history even after a bot is unpinned', async () => {
  const item = {id:'thread-a',title:'Meeting Prep with Acme',projectId:'p1'};
  const recordConversations = vi.fn().mockResolvedValueOnce([item]).mockResolvedValueOnce([item]).mockResolvedValueOnce([]);
  const openPanelAgent = vi.fn().mockReturnValue(true);
  const stop = vi.fn();
  const view = render(<RecordBotActions profile={{...profile,pinnedBots:[]}} object="Opportunity" recordKey={key} orgLabel="Test"
    navigate={{openPanelAgent, recordConversations, onRecordConversationsChanged:()=>stop}} />);
  const reopen = await screen.findByRole('button',{name:item.title});
  fireEvent.click(reopen);
  await waitFor(()=>expect(openPanelAgent).toHaveBeenCalledWith({threadId:item.id,title:item.title}));
  fireEvent.click(reopen);
  expect((await screen.findByRole('alert')).textContent).toContain('unavailable');
  view.unmount();expect(stop).toHaveBeenCalledOnce();
});
it('clears old rows on a route change and ignores late open requests', async () => {
  const item = { id:'old', title:'Earlier opportunity' };
  let resolve!: (rows:typeof item[])=>void;
  const recordConversations = vi.fn().mockResolvedValueOnce([item]).mockImplementationOnce(()=>new Promise(r=>{resolve=r})).mockResolvedValue([]);
  const navigate = {recordConversations,openPanelAgent:vi.fn()};
  const row = (view:string) => <RecordBotActions profile={profile} object="Opportunity" recordKey={view} orgLabel="Test" navigate={navigate}/>;
  const ui = render(row(key));fireEvent.click(await screen.findByText(item.title));ui.rerender(row('different'));
  resolve([item]);await waitFor(()=>expect(screen.queryByText(item.title)).toBeNull());expect(navigate.openPanelAgent).not.toHaveBeenCalled();
});
