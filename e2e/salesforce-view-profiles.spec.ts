import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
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
      await use({ PATH: bin + delimiter + (process.env.PATH ?? ''), NODE_EXTRA_CA_CERTS: cert,
        ZCC_OFFICIAL_MARKETPLACE_URL: 'off', ZCC_COMMUNITY_MARKETPLACE_SOURCE: 'off', ZCC_INTERNAL_MARKETPLACE_SOURCE: 'off' });
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  },
});
test.use({ e2e: true, initialConfig: { sponsorPromptDismissed: true, theme: 'light' } });

test('salesforce view profiles pin deal and case identities through the packaged plugin', async ({ app }) => {
  test.setTimeout(150_000);
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 850 });
  const switchTo = async (profile: string) => {
    await page.locator('.work-mode-switch > summary').click();
    await page.getByRole('button', { name: profile, exact: true }).click();
  };
  await expect.poll(() => page.evaluate(async () => (await window.cc.pluginApps.list()).find(p => p.id === 'salesforce')?.status), {timeout:30_000}).toMatch(/running|needs-configuration/);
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
  await switchTo('Support');
  await page.getByLabel('Salesforce org').selectOption({ label: 'crm-fixture' });
  await page.getByRole('button', { name: 'Router offline', exact:true }).click();
  await expect(page.getByRole('heading', { name: 'Router offline' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', new RegExp('/Case/' + caseId + '/view$'));
  await page.getByRole('button', {name:'Pin tab',exact:true}).click();
  await page.getByRole('button', { name: 'Draft reply', exact:true }).click();
  await expect(page.locator('[contenteditable="true"]').filter({ hasText: 'Draft a reply' }).first()).toContainText('customer about this case');
  await switchTo('Sales');
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
});
