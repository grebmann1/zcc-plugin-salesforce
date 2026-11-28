import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Page } from '@playwright/test';
import { test as base, expect } from './fixtures/app.js';

const orgId = '00D000000000001AAA';
const accountId = '001000000000001AAA';
const dealId = '006000000000001AAA';
const caseId = '500000000000001AAA';

const test = base.extend({
  launchEnv: async ({ home }, use) => {
    const key = join(home, 'crm.key');
    const cert = join(home, 'crm.crt');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-days', '1'], { stdio: 'ignore' });
    const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
      const query = new URL(request.url!, 'https://localhost').searchParams.get('q') ?? '';
      const rows = query.includes(' FROM Case ') ? [{
        Id: caseId, Subject: 'Router offline', CaseNumber: '4421', Status: 'Working', Priority: 'High',
        Description: 'Power indicator is off.', Account: { Name: 'Redwood' },
      }] : query.includes(' FROM Opportunity ') ? [{
        Id: dealId, Name: 'Redwood expansion', AccountId: accountId, StageName: 'Discovery', CloseDate: '2026-10-01',
      }] : query.includes(' FROM Account ') ? [{ Id: accountId, Name: 'Redwood' },
        ...(!query.includes('USING SCOPE mine') && !query.includes('WHERE Id') ? [{Id:'001000000000002AAA', Name:'Shared customer'}] : [])] : [];
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ done: true, totalSize: rows.length, records: rows }));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };
    const bin = join(home, 'bin');
    mkdirSync(bin, { recursive: true });
    const org = { alias: 'crm-fixture', username: 'rep@example.test', orgId, instanceUrl: 'https://127.0.0.1:' + address.port,
      connectedStatus: 'Connected', isSandbox: true, apiVersion: '62.0' };
    writeFileSync(join(bin, 'sf'), `#!${process.execPath}
const args=process.argv.slice(2),org=${JSON.stringify(org)};
const result=args[0]==='org' && args[1]==='list'?{nonScratchOrgs:[org]}:{...org,accessToken:'fixture-token'};
console.log(JSON.stringify({status:0,result,padding:'p'.repeat(16_384)}));
`, { mode: 0o755 });
    try {
      await use({ ZCC_FAKE_PROVIDER: '1', PATH: bin + delimiter + (process.env.PATH ?? ''), NODE_EXTRA_CA_CERTS: cert,
        ZCC_OFFICIAL_MARKETPLACE_URL: 'off', ZCC_COMMUNITY_MARKETPLACE_SOURCE: 'off', ZCC_INTERNAL_MARKETPLACE_SOURCE: 'off' });
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  },
});
test.use({ e2e: true, initialConfig: { sponsorPromptDismissed: true, theme: 'light' } });

async function sendRecordDraft(page: Page, panel: string, record: string, subject: string) {
  const composer = page.getByTestId('panel-agent-tab-composer');
  const send = composer.getByTestId('thread-command-send');
  await expect(send).toBeEnabled({ timeout:30_000 });
  const create = page.waitForResponse(response =>
    response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/threads');
  await send.click();
  const response = await create;
  const reply = await response.json();
  expect(response.ok(), reply.error ?? reply.message).toBe(true);
  const { thread } = reply;
  expect(thread).toMatchObject({providerId:'fake', originPluginId:'salesforce', visibility:'hidden'});
  const binding = await page.evaluate(async id =>
    (await fetch('/api/v1/threads/' + id + '/plugin-metadata?pluginId=salesforce')).json(), thread.id);
  expect(binding).toMatchObject({panelAgent:{panel, view:record}});
  const chat = page.getByTestId('panel-agent-tab-chat');
  await expect(chat.getByTestId('thread-assistant-text').first()).toContainText('page_context_read', {timeout:30_000});
  await expect(chat.getByTestId('thread-assistant-text').first()).toContainText(subject);
  await expect.poll(() => page.evaluate(async id =>
    (await (await fetch('/api/v1/threads/' + id)).json()).thread.status, thread.id), {timeout:30_000}).toBe('idle');
  const reference = Buffer.from(JSON.stringify({pluginId:'salesforce',providerId:'crm-record',itemId:record})).toString('base64url');
  await chat.getByTestId('thread-command-input').fill('report_tool_result call_tool:page_context_read tool_args:' + reference);
  await chat.getByTestId('thread-command-send').click();
  const result = chat.getByTestId('thread-assistant-text').nth(1);
  await expect(result).toContainText('Tool called: page_context_read', {timeout:30_000});
  await expect(result).toContainText(subject);
  return thread.id as string;
}

test('salesforce view profiles pin deal and case identities through the packaged plugin', async ({ app }) => {
  test.setTimeout(150_000);
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 850 });
  const switchTo = async (profile: string) => {
    await page.locator('.work-mode-switch > summary').click();
    await page.getByRole('button', { name: profile, exact: true }).click();
  };
  await expect.poll(() => page.evaluate(async () => (await window.cc.pluginApps.list()).find(p => p.id === 'salesforce')?.status), {timeout:30_000}).toMatch(/running|needs-configuration/);
  await page.evaluate(async () => {
    for (const plugin of await window.cc.pluginApps.list()) {
      if (plugin.id.startsWith('harness-')) await window.cc.pluginApps.setEnabled(plugin.id, false);
    }
  });
  await switchTo('Sales');
  await page.getByLabel('Salesforce org').selectOption({ label: 'crm-fixture' });
  await expect(page.getByLabel('Sales record scope')).toHaveValue('mine');
  await page.getByLabel('Sales record scope').selectOption('all');
  await expect(page.locator('.sf-sales-sidebar').getByRole('button', { name: 'Shared customer' })).toBeVisible();
  await page.getByLabel('Sales record scope').selectOption('mine');
  await expect(page.locator('.sf-sales-sidebar').getByRole('button', { name: 'Shared customer' })).toHaveCount(0);
  await page.locator('.sf-sales-content').getByRole('button', { name: /Redwood expansion/ }).click();
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', new RegExp('/Opportunity/' + dealId + '/view$'));
  await page.getByRole('button', {name:'Pin tab',exact:true}).click();
  const opportunityKey = decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);
  await page.getByRole('button',{name:'Prep for meeting'}).click();
  const opportunityThread = await sendRecordDraft(page, 'sales', opportunityKey, 'Redwood expansion');
  await switchTo('Support');
  await page.getByLabel('Salesforce org').selectOption({ label: 'crm-fixture' });
  await page.getByRole('button', { name: 'Router offline', exact:true }).click();
  await expect(page.getByRole('heading', { name: 'Router offline' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', new RegExp('/Case/' + caseId + '/view$'));
  await page.getByRole('button', {name:'Pin tab',exact:true}).click();
  await page.getByRole('button', { name: 'Draft reply', exact:true }).click();
  await expect(page.locator('[contenteditable="true"]').filter({ hasText: 'Draft a reply' }).first()).toContainText('customer about this case');
  const caseKey = decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);
  const caseThread = await sendRecordDraft(page, 'support', caseKey, 'Router offline');
  expect(caseThread).not.toEqual(opportunityThread);
  await switchTo('Sales');
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
});
