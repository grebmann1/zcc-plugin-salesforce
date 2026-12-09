import { selectPicklistValue } from './fixtures/picklist.js';
import { selectTitlebarControl } from './fixtures/titlebar-controls.js';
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

const longDealPrefix = 'Redwood Cold Chain regional warehouse and distribution network';
const longDeals = [
  { Id: '006000000000003AAA', Name: `${longDealPrefix} – Safety audit` },
  { Id: '006000000000004AAA', Name: `${longDealPrefix} – Fleet renewal` },
];

const test = base.extend<{ extraOpportunityCount: number }>({
  extraOpportunityCount: [0, { option: true }],
  launchEnv: async ({ home, extraOpportunityCount }, use) => {
    const extraOpportunities = Array.from({ length: Math.max(0, extraOpportunityCount - longDeals.length) }, (_, index) => ({
      Id: `006${String(index + 100).padStart(12, '0')}AAA`, Name: `Warehouse project ${index + 1}`,
    }));
    const opportunities = [{ Id: dealId, Name: 'Redwood expansion' }, ...longDeals.slice(0, extraOpportunityCount), ...extraOpportunities].map(deal => ({
      ...deal, AccountId: accountId, Account: { Name: 'Redwood' }, StageName: 'Discovery', CloseDate: '2026-10-01',
    }));
    const key = join(home, 'crm.key');
    const cert = join(home, 'crm.crt');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-days', '1'], { stdio: 'ignore' });
    const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
      const query = new URL(request.url!, 'https://localhost').searchParams.get('q') ?? '';
      const requestedId = query.match(/WHERE Id = '([^']+)'/)?.[1];
      const rows = query.includes(' FROM Event ') ? [{
        Id: '00U000000000001AAA', Subject: 'Discovery workshop', IsAllDayEvent: true, ActivityDate: query.match(/ActivityDate >= ([\d-]+)/)?.[1],
      }] : query.includes(' FROM Case ') ? [{
        Id: caseId, Subject: 'Router offline', CaseNumber: '4421', Status: 'Working', Priority: 'High',
        IsEscalated: true, Description: 'Power indicator is off.', Account: { Name: 'Redwood' },
      }] : query.includes(' FROM Opportunity ') ? opportunities.filter(deal => !requestedId || deal.Id === requestedId)
        : query.includes(' FROM Account ') ? [{ Id: accountId, Name: 'Redwood' },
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
const second={...org,alias:'second',username:'other@example.test',orgId:'00D000000000002AAA'};
const target=args[args.indexOf('--target-org')+1];
const result=args[0]==='org' && args[1]==='list'?{nonScratchOrgs:[org,second]}:{...([second.alias,second.username].includes(target)?second:org),accessToken:'fixture-token'};
console.log(JSON.stringify({status:0,result,padding:'p'.repeat(16_384)}));
`, { mode: 0o755 });
    try {
      await use({ ZCC_FAKE_PROVIDER: '1', PATH: bin + delimiter + (process.env.PATH ?? ''), NODE_EXTRA_CA_CERTS: cert,
        ZCC_OFFICIAL_MARKETPLACE_URL: 'off', ZCC_COMMUNITY_MARKETPLACE_SOURCE: 'off', ZCC_INTERNAL_MARKETPLACE_SOURCE: 'off' });
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  },
});
const viewConfig = {
  customViewsEnabled: true,
  sponsorPromptDismissed: true,
  theme: 'light',
  viewProfilePreferences: {
    entries: {
      'local-support-fixture': {
        provider: 'salesforce/support', name: 'Support', home: 'queue', showContext: true,
        destinations: [{ id: 'queue', visible: true }],
      },
    },
  },
};
test.use({ e2e: true, initialConfig: viewConfig });

test.describe('Pipeline scrolling', () => {
  test.use({
    extraOpportunityCount: 50,
    initialConfig: {
      ...viewConfig,
      viewProfilePreferences: {
        entries: {
          ...viewConfig.viewProfilePreferences.entries,
          'salesforce/sales': {
            provider: 'salesforce/sales', name: 'Sales', home: 'today', basicHome: 'pipeline', showContext: true,
            destinations: [{ id: 'today', visible: true }, { id: 'pipeline', visible: true, basic: true }],
          },
        },
      },
    },
  });

  for (const mode of ['Advanced', 'Basic'] as const) {
    test(`keeps controls and column headings visible in ${mode}`, async ({ app }) => {
      const page = app.window;
      await page.setViewportSize({ width: mode === 'Basic' ? 900 : 1200, height: 650 });
      if (mode === 'Basic') await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
      await page.locator('.work-mode-switch > summary').click();
      await page.getByRole('button', { name: 'Sales', exact: true }).click();
      if (mode === 'Basic') {
        await page.getByTestId('basic-ui-sidebar').getByRole('link', { name: 'Pipeline', exact: true }).click();
      }
      await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });
      if (mode === 'Advanced') await page.getByRole('button', { name: 'Open pipeline', exact: true }).click();

      const sales = page.locator('.sf-sales-mode');
      const results = sales.getByRole('region', { name: 'Pipeline opportunities' });
      const search = sales.getByRole('textbox', { name: 'Search pipeline' });
      const fixed = [sales.getByRole('heading', { name: 'Pipeline', exact: true }), search,
        sales.getByRole('button', { name: 'Opportunity stage' }), sales.getByRole('button', { name: 'Pipeline filter' }),
        sales.getByText('51 of 51 opportunities', { exact: true }), results.getByRole('columnheader', { name: 'Opportunity' })];
      for (const item of fixed) await expect(item).toBeInViewport({ ratio: 1 });
      const positions = () => Promise.all(fixed.map(async item => (await item.boundingBox())?.y));
      const initial = await positions();

      await results.getByRole('button', { name: 'Redwood expansion', exact: true }).hover();
      await page.mouse.wheel(0, 500);
      await expect.poll(() => results.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
      expect(await positions()).toEqual(initial);
      expect(await sales.evaluate(node => node.scrollTop)).toBe(0);

      await results.focus();
      await page.keyboard.press('End');
      await expect(results.getByRole('button', { name: 'Warehouse project 48', exact: true })).toBeInViewport({ ratio: 1 });
      await page.mouse.wheel(0, 500);
      expect(await positions()).toEqual(initial);
      expect(await sales.evaluate(node => node.scrollTop)).toBe(0);

      await search.fill('No matching warehouse');
      await expect(sales.getByText('No opportunities match this view.')).toBeInViewport({ ratio: 1 });
      await expect(results).toHaveCount(0);
    });
  }
});

test.describe('Sales sidebar records', () => {
  test.use({ extraOpportunityCount: 2 });

  test('Sales sidebar shows one search focus ring and wraps long opportunity names', async ({ app }) => {
    const page = app.window;
    await page.setViewportSize({ width: 1200, height: 850 });
    await page.locator('.work-mode-switch > summary').click();
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });

    const sidebar = page.locator('.sf-sales-sidebar');
    const search = sidebar.getByRole('textbox', { name: 'Find account or opportunity' });
    await expect(search).toBeVisible();
    const disclosure = sidebar.getByRole('button', { name: 'Toggle opportunities for Redwood' });
    await disclosure.focus();
    await disclosure.press('Shift+Tab');
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS('outline-style', 'none');
    const searchField = sidebar.locator('.sf-sales-search');
    await expect(searchField).toHaveCSS('outline-style', 'solid');
    await expect(searchField).toHaveCSS('outline-offset', /^-/);

    await disclosure.click();
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    const [audit, renewal] = longDeals.map(deal => sidebar.getByRole('button', { name: deal.Name, exact: true }));
    for (const opportunity of [audit, renewal]) {
      await expect(opportunity).toBeVisible();
      const layout = await opportunity.locator('.nav-item-label').evaluate(label => {
        const text = document.createRange();
        text.selectNodeContents(label);
        return { lineCount: text.getClientRects().length, fits: label.scrollWidth <= label.clientWidth };
      });
      expect(layout.lineCount).toBeGreaterThan(1);
      expect(layout.fits).toBe(true);
    }

    await search.fill('Fleet renewal');
    await expect(renewal).toBeVisible();
    await expect(audit).toHaveCount(0);
    await renewal.click();
    await expect(renewal).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: longDeals[1].Name, exact: true })).toBeVisible();
  });
});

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

test('Sales agenda offers Google Calendar setup beside Salesforce meetings', async ({app}) => {
  const page = app.window;
  await page.locator('.work-mode-switch > summary').click();
  await page.getByRole('button',{name:'Sales',exact:true}).click();
  await selectPicklistValue(page.getByRole('button',{name:'Salesforce org',exact:true}), {label:'crm-fixture'});
  const agenda = page.getByRole('region',{name:'Sales agenda'});
  await expect(agenda.getByText('Discovery workshop')).toBeVisible();
  const native = await page.evaluate(async () =>
    (await window.cc.pluginApps.list()).some(plugin => plugin.id === 'zana-google-connector' && plugin.enabled));
  if (native) {
    await expect(agenda.getByRole('button',{name:'Authorize Google Calendar'})).toBeEnabled();
    await expect(agenda.getByText('Discovery workshop')).toBeVisible();
  } else {
    const setup = agenda.getByRole('link',{name:/Find Zana Google Connector/});
    await setup.click();
    await expect(page).toHaveURL(/extensions\/plugins\/?$/);
  }
});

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
  const orgPicker = page.getByRole('button', { name: 'Salesforce org', exact:true });
  await orgPicker.press('ArrowDown');
  const search = page.getByPlaceholder('Search orgs…');
  await search.fill('crm-fix');
  await expect(page.getByRole('option', {name:'crm-fixture',exact:true})).toBeVisible();
  await expect(page.getByRole('option', {name:'Choose an org',exact:true})).toHaveCount(0);
  await search.press('Enter');
  await expect(orgPicker).toHaveText('crm-fixture');
  const agenda = page.getByRole('region', { name: 'Sales agenda' });
  const workshop = agenda.getByRole('link', { name: /Discovery workshop/ });
  await expect(workshop).toHaveAttribute('href', /Event\/00U000000000001AAA\/view$/);
  await agenda.getByRole('group').getByRole('button').nth(1).click();
  await expect(agenda.getByText('No Salesforce items in this period')).toBeVisible();
  await agenda.getByRole('button', { name: 'Show full week' }).click();
  await expect(workshop).toBeVisible();
  await expect(page.getByRole('button', {name:'Sales record scope'})).toHaveText('My records');
  await selectPicklistValue(page.getByRole('button', {name:'Sales record scope'}), 'all');
  await expect(page.locator('.sf-sales-sidebar').getByRole('button', { name: 'Shared customer' })).toBeVisible();
  await selectPicklistValue(page.getByRole('button', {name:'Sales record scope'}), 'mine');
  await expect(page.locator('.sf-sales-sidebar').getByRole('button', { name: 'Shared customer' })).toHaveCount(0);
  await page.locator('.sf-sales-content').getByRole('button', { name: /Redwood expansion/ }).click();
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', new RegExp('/Opportunity/' + dealId + '/view$'));
  await page.getByRole('button', {name:'Pin tab',exact:true}).click();
  const opportunityKey = decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);
  await page.getByRole('button',{name:'Prep for meeting'}).click();
  const opportunityThread = await sendRecordDraft(page, 'sales', opportunityKey, 'Redwood expansion');
  await switchTo('Support');
  await selectPicklistValue(page.getByRole('button', {name:'Salesforce org'}), {label:'crm-fixture'});
  await expect(page.locator('.sf-case-group').filter({has:page.getByRole('heading',{name:/Escalated/})})).toContainText('Router offline');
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
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
  const basic = page.getByTestId('basic-ui-sidebar').getByRole('navigation', { name: 'Sales navigation' });
  await expect(basic.getByRole('link', { name: 'Today', exact: true })).toBeVisible();
  await expect(basic.getByRole('link', { name: 'Pipeline', exact: true })).toHaveCount(0);
  await basic.getByRole('link', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await page.locator('.sf-sales-content').getByRole('button', { name: /Redwood expansion/ }).click();
  await expect(page.getByRole('heading', { name: 'Redwood expansion' })).toBeVisible();
});

test('pinned bot sends a record-bound turn and reopens the same conversation', async ({ app }) => {
  test.setTimeout(150_000);
  const page = app.window;
  await page.setViewportSize({ width: 1480, height: 900 });
  await page.evaluate(async () => { await window.cc.pluginApps.setEnabled('bots', true); });
  const rpc = async (method: string, args: Record<string, unknown>) => {
    const response = await page.request.post(new URL('/api/v1/plugin-apps/bots/rpc', page.url()).href, { data:{method,args} });
    const result = await response.json();
    expect(response.ok() && result.ok !== false, JSON.stringify(result)).toBe(true);
    return result.value ?? result;
  };
  const catalog = await rpc('catalog', {});
  await rpc('create', { templateKey:'meeting-prep', projectId:catalog.projects[0].id, providerId:'fake' });
  await page.locator('.work-mode-switch > summary').click();
  await page.getByRole('button', { name:'Sales',exact:true }).click();
  await selectPicklistValue(page.getByRole('button', {name:'Salesforce org'}), {label:'crm-fixture'});
  await page.locator('.sf-sales-content').getByRole('button', { name:/Redwood expansion/ }).click();
  const action = page.getByRole('button',{name:'Ask Meeting Prep',exact:true});
  await action.click();
  const form = page.getByRole('region',{name:'Record bot conversation'});
  await expect(form.getByRole('textbox')).toHaveValue(/opportunity/);
  await form.getByRole('button',{name:'Send message'}).click();
  const chat = page.getByTestId('panel-agent-tab-chat');
  await expect(chat.getByTestId('thread-assistant-text').first()).toBeVisible({timeout:45_000});
  const roster = await (await page.request.get(new URL('/api/v1/threads', page.url()).href)).json();
  const matches = roster.threads.filter((row:{title:string; originPluginId:string}) => row.originPluginId === 'bots' && row.title.includes('Redwood expansion'));
  expect(matches).toHaveLength(1);
  const context = await page.request.get(new URL('/api/v1/threads/' + matches[0].id + '/record-context', page.url()).href);
  expect((await context.json()).page.page.mention.itemId).toContain(dealId);
  await page.getByTestId('thread-secondary-hide').click();
  const section = page.getByRole('region',{name:'Work with a bot'});
  await expect(section.getByRole('heading',{name:'Record threads'})).toBeVisible();
  await section.getByRole('button',{name:/Meeting Prep/}).last().click();
  await expect(chat.getByTestId('thread-assistant-text').first()).toBeVisible();
  const bots = await rpc('list',{});
  expect(bots.find((b:{name:string})=>b.name==='Meeting Prep')?.mainThreadId).toBeUndefined();
});

test('a personal FDE view composes the Sales layout with project tools and keeps its own org', async ({ app, home }) => {
  test.setTimeout(150_000);
  mkdirSync(join(home, 'dx', 'force-app'), { recursive: true });
  writeFileSync(join(home, 'dx', 'sfdx-project.json'), JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }], sourceApiVersion: '62.0' }));
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async path => {
    const added = await window.cc.projects.add(path);
    if (!added.ok) throw Error(added.message);
    await window.cc.pluginApps.setSettings('salesforce', { defaultOrg: 'crm-fixture' });
  }, join(home, 'dx'));
  const menu = page.locator('.work-mode-switch > summary');
  async function choose(action: string) {
    await menu.click();
    await page.getByRole('button', { name: action, exact: true }).click();
  }
  await choose('FDE');
  await choose('Duplicate view');
  const draft = page.getByRole('dialog', { name: 'Duplicate view' });
  await draft.getByLabel('Name', { exact: true }).fill('Customer engineering');
  await selectPicklistValue(draft.getByRole('button', { name: 'Copy layout from' }), { label: 'Sales' });
  await expect(draft.getByRole('button', { name: 'Home', exact: true })).toContainText('Today');
  await draft.getByRole('checkbox', { name: 'Show Agentforce Studio in sidebar', exact: true }).check();
  await draft.getByRole('checkbox', { name: 'Show Machines and Projects in sidebar', exact: true }).check();
  await draft.getByRole('checkbox', { name: 'Show Today in Basic', exact: true }).uncheck();
  await draft.getByRole('checkbox', { name: 'Show Pipeline in Basic', exact: true }).check();
  await draft.getByRole('group', { name: 'Available in Basic', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('basic-page-editor.png') });
  await selectPicklistValue(draft.getByRole('button', { name: 'Sales connection' }), { label: 'second' });
  await draft.getByRole('button', { name: 'Create view' }).click();

  const rail = page.getByRole('navigation', { name: 'Customer engineering navigation' });
  await expect(page).toHaveURL(/salesforce\/sales\/today~00D000000000002AAA\.[A-Za-z0-9_-]+$/);
  await expect(rail.getByLabel('Find account or opportunity')).toBeVisible();
  await expect(rail.getByTestId('sidebar-projects-heading')).toBeVisible();
  await rail.getByRole('button', { name: 'Redwood', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Redwood', exact: true })).toBeVisible();
  await expect(menu).toContainText('Customer engineering');
  await rail.getByRole('button', { name: 'Agentforce Studio', exact: true }).click();
  await expect(page.getByTestId('salesforce-agent-script-panel')).toBeVisible();
  await rail.getByRole('button', { name: 'Pipeline', exact: true }).click();
  await expect(page).toHaveURL(/salesforce\/sales\/pipeline~00D000000000002AAA\.[A-Za-z0-9_-]+$/);

  // The saved view keeps the current page when rebinding it to a different org.
  await choose('Customize view');
  const edit = page.getByRole('dialog', { name: 'Customize view' });
  await selectPicklistValue(edit.getByRole('button', { name: 'Sales connection' }), { label: 'crm-fixture' });
  await edit.getByRole('button', { name: 'Save view' }).click();
  await expect(page).toHaveURL(/salesforce\/sales\/pipeline~00D000000000001AAA\.[A-Za-z0-9_-]+$/);
  await choose('Sales');
  const sales = page.getByRole('navigation', { name: 'Sales navigation' });
  await expect(sales.getByRole('button', { name: 'Agentforce Studio', exact: true })).toHaveCount(0);
  await expect(sales.getByTestId('sidebar-projects-heading')).toHaveCount(0);
  await choose('Customer engineering');
  await expect(page).toHaveURL(/salesforce\/sales\/pipeline~00D000000000001AAA\.[A-Za-z0-9_-]+$/);
  await page.reload();
  await expect(rail.getByLabel('Find account or opportunity')).toBeVisible();
  await expect(rail.getByTestId('sidebar-projects-heading')).toBeVisible();
  await expect(page).toHaveURL(/salesforce\/sales\/pipeline~00D000000000001AAA\.[A-Za-z0-9_-]+$/);
  const pipeline = page.url();
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  const sidebar = page.getByTestId('basic-ui-sidebar');
  const shortcuts = sidebar.getByRole('navigation', { name: 'Customer engineering navigation' });
  await expect(page).toHaveURL(pipeline);
  await expect(sidebar.locator('.work-mode-switch > summary')).toHaveAccessibleName('View: Customer engineering');
  await expect(shortcuts.getByTestId('sidebar-projects-heading')).toHaveCount(0);
  await expect(shortcuts.getByRole('link', { name: 'Agentforce Studio', exact: true })).toHaveCount(0);
  await expect(shortcuts.getByRole('link', { name: 'Today', exact: true })).toHaveCount(0);
  await expect(shortcuts.getByRole('link', { name: 'Pipeline', exact: true })).toBeVisible();
  await expect(sidebar.getByRole('navigation', { name: 'Recent conversations' })).toBeVisible();
  const deal = page.locator('.sf-sales-content').getByRole('button', { name: /Redwood expansion/ });
  await expect(deal).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('salesforce-basic.png') });
  await deal.click();
  await expect(page.getByRole('heading', { name: 'Redwood expansion', exact: true })).toBeVisible();
  await expect(page.getByTestId('basic-ui-unsupported')).toHaveCount(0);
  const unselected = new URL(pipeline);
  unselected.pathname = unselected.pathname.replace('/pipeline', '/accounts');
  await page.goto(unselected.href);
  await expect(page.getByTestId('basic-ui-unsupported')).toBeVisible();
});
