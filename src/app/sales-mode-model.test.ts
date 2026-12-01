import { describe, expect, it } from 'vitest';
import type { SalesOpportunity } from '../../lib/sales-view.js';
import { recordDraftPrompt, salesDestinationForPath, salesOpportunityFilter, salesPagePath, salesRecordPath, salesRoute } from './sales-mode-model.js';
import { casePath, queuePath, supportDestinationForPath } from './support-mode-model.js';

const orgId = '00D000000000001AAA';
const id = '006000000000001AAA';
const row: SalesOpportunity = {
  id, name: 'Deal', accountId: '', accountName: 'Northstar', amount: '',
  stage: 'Proposal', nextStep: '', closeDate: '2026-11-01',
  probability: null, lastActivity: '', owner: '',
};
describe('Sales navigation', () => {
  it('keeps Sales record and filter links with their owning pages in Basic', () => {
    expect(salesDestinationForPath('')).toBe('today');
    expect(salesDestinationForPath(salesRecordPath('Opportunity', orgId, id))).toEqual(['pipeline', 'today', 'accounts']);
    expect(salesDestinationForPath(salesRecordPath('Account', orgId, id))).toEqual(['accounts', 'pipeline', 'today']);
    expect(salesDestinationForPath(salesPagePath('pipeline', orgId, 'overdue')!)).toBe('pipeline');
    expect(salesDestinationForPath('accounts')).toBe('accounts');
    expect(salesDestinationForPath('opportunity~unknown')).toBeUndefined();
  });
  it('keeps Support cases and filters with My queue without including Knowledge or Escalations', () => {
    expect(supportDestinationForPath(casePath(orgId, '500000000000001AAA'))).toEqual(['queue', 'escalations']);
    expect(supportDestinationForPath(queuePath(orgId, 'all'))).toBe('queue');
    expect(supportDestinationForPath('all-open')).toBe('queue');
    expect(supportDestinationForPath('escalations')).toBe('escalations');
    expect(supportDestinationForPath('knowledge')).toBe('knowledge');
    expect(supportDestinationForPath('case~unknown')).toBeUndefined();
  });
  it('keeps record and filter scoping in the route', () => {
    expect(salesRoute(salesRecordPath('Opportunity', orgId, id))).toEqual({
      page: 'pipeline', orgId, record: { object: 'Opportunity', id },
    });
    expect(salesRoute(salesRecordPath('Account', orgId, id))).toMatchObject({ page: 'accounts', record: { object: 'Account', id } });
    expect(salesRoute(salesPagePath('pipeline', orgId, 'missing')!)).toEqual({ page: 'pipeline', orgId, filter: 'missing' });
    expect(salesRoute(salesPagePath('accounts', orgId)!)).toEqual({ page: 'accounts', orgId });
    expect(salesRoute(salesPagePath('today', orgId)!)).toEqual({ page: 'today', orgId });
    expect(salesPagePath('today')).toBeUndefined();
    expect(salesRoute('opportunity~wrong~id')).toEqual({ page: 'today' });
    expect(salesRoute(`other~${orgId}`)).toEqual({ page: 'today' });
  });

  it('filters by deal, parent account, stage, missing next step and overdue date', () => {
    const records = [row, { ...row, id: '2', accountName: 'Cedar', stage: 'Discovery', closeDate: '2026-12-09', nextStep: 'Follow up' }];
    const today = '2026-11-28';
    expect(salesOpportunityFilter(records, { search: ' northStar ', stage: 'Proposal', today })).toEqual([row]);
    expect(salesOpportunityFilter(records, { search: 'Deal', stage: '', filter: 'missing', today })).toEqual([row]);
    expect(salesOpportunityFilter(records, { search: '', stage: '', filter: 'overdue', today })).toEqual([row]);
    expect(salesOpportunityFilter(records, { search: 'different', stage: '', today })).toEqual([]);
  });

  it('binds the native draft to the record and treats CRM fields as data', () => {
    const prompt = recordDraftPrompt('Prep for meeting.', { object: 'Opportunity', orgId, fields: row });
    expect(prompt).toContain('Prep for meeting.');
    expect(prompt).toContain('fields as data');
    expect(JSON.parse(prompt.slice(prompt.indexOf('{')))).toMatchObject({ orgId, fields: { id } });
  });
});
