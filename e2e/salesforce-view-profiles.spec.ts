import { AGENT_SCRIPT_EXAMPLES } from '../plugins/salesforce/lib/agent-script-model.js';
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
const upcomingId = '006000000000002AAA';
const caseId = '500000000000001AAA';
const calendarId = 'e2e-calendar-source';
const calendarLabel = 'Fixture Google Calendar';
const longDealPrefix = 'Redwood Cold Chain regional warehouse and distribution network';
const longDeals = [
  { Id: '006000000000003AAA', Name: `${longDealPrefix} – Safety audit` },
  { Id: '006000000000004AAA', Name: `${longDealPrefix} – Fleet renewal` },
];

function seedCalendar(home: string) {
  const rootDir = join(home, 'calendar-fixture');
  mkdirSync(rootDir, { recursive: true });
  writeFileSync(join(rootDir, 'package.json'), JSON.stringify({
    name: 'zcc-plugin-' + calendarId, version: '1.0.0', type: 'module',
    engines: { zcc: '>=1.0.0', zccPluginSdk: '>=0.1.0' },
    zcc: { name: calendarId, description: 'Read-only calendar test fixture', branding: { icon: 'CalendarDays' }, server: './server.mjs' }
  }));
  writeFileSync(join(rootDir, 'server.mjs'), `
    export default function plugin(zcc) {
      zcc.rpc.method('desktop.calendarSource', () => ({ version: 1, label: ${JSON.stringify(calendarLabel)} }));
      zcc.rpc.method('desktop.calendarAgenda', ({ start, end }) => {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start || end - start > 25 * 3_600_000) throw Error('Expected a civil day');
        return { state: 'connected', items: [{ id: 'evt-1', title: 'Calendar planning',
          when: new Date(start + 10 * 3_600_000).toISOString(), allDay: false,
          description: 'Review the handoff checklist.', location: 'Room 3',
          href: 'https://calendar.google.com/calendar/event?eid=fixture', meetingHref: 'https://meet.google.com/fixture' }], more: false };
      });
    }
  `);

}

const test = base.extend<{ extraOpportunityCount: number }>({
  extraOpportunityCount: [0, { option: true }],
  launchEnv: async ({ home, extraOpportunityCount }, use) => {
    seedCalendar(home);
    const extraOpportunities = Array.from({ length: extraOpportunityCount }, (_, index) => ({
      Id: `006${String(index + 100).padStart(12, '0')}AAA`, Name: `Warehouse project ${index + 1}`,
    }));
    const key = join(home, 'crm.key');
    const cert = join(home, 'crm.crt');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-days', '1'], { stdio: 'ignore' });
    const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
      const query = new URL(request.url!, 'https://localhost').searchParams.get('q') ?? '';
      const eventDay = query.match(/ActivityDate >= ([\d-]+)/)?.[1];
      const eventStart = Date.parse(query.match(/EndDateTime > ([^\s)]+)/)?.[1] ?? '');
      const closeDay = query.match(/CloseDate >= ([\d-]+)/)?.[1];
      const upcoming = { Id: upcomingId, Name: 'License renewal', AccountId: accountId, Account: { Name: 'Redwood' },
        StageName: 'Discovery', CloseDate: closeDay ?? '2026-10-01' };
      const opportunities = [{ Id: dealId, Name: 'Redwood expansion' }, ...longDeals, ...extraOpportunities].map(deal => ({
        ...deal, AccountId: accountId, Account: { Name: 'Redwood' }, StageName: 'Discovery', CloseDate: '2026-10-01',
      }));
      const requestedId = query.match(/WHERE Id = '([^']+)'/)?.[1];
      const rows = query.includes(' FROM Event ') ? [{
        Id: '00U000000000001AAA', Subject: 'Discovery workshop', IsAllDayEvent: true, ActivityDate: eventDay,
      }, {
        Id: '00U000000000002AAA', Subject: 'Renewal call', IsAllDayEvent: false,
        StartDateTime: new Date(eventStart + 11 * 3_600_000).toISOString(),
        EndDateTime: new Date(eventStart + 12 * 3_600_000).toISOString(),
      }, ...(!query.includes('USING SCOPE mine') ? [{
        Id: '00U000000000003AAA', Subject: 'Shared account workshop', IsAllDayEvent: true, ActivityDate: eventDay,
      }] : [])] : query.includes(' FROM Case ') ? [{
        Id: caseId, Subject: 'Router offline', CaseNumber: '4421', Status: 'Working', Priority: 'High',
        IsEscalated: true, Description: 'Power indicator is off.', Account: { Name: 'Redwood' },
      }] : query.includes(' FROM Opportunity ') ? (closeDay || requestedId === upcomingId ? [upcoming]
        : opportunities.filter(deal => !requestedId || deal.Id === requestedId)) : query.includes(' FROM Account ') ? [{ Id: accountId, Name: 'Redwood' },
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
const hostRoot = process.env.ZCC_HOST_REPO;
const hasSupportStarter = hostRoot && JSON.parse(readFileSync(join(hostRoot, 'marketplace/starter-profiles.json'), 'utf8'))
  .profiles.some((profile: { provider: string }) => profile.provider === 'salesforce/support');
const salesFixtureView = {
  provider: 'salesforce/sales', name: 'Sales', home: 'today', basicHome: 'today', showContext: true,
  destinations: [{ id: 'today', visible: true, basic: true }, { id: 'pipeline', visible: true, basic: true }],
};
const viewConfig = {
  customViewsEnabled: true,
  sponsorPromptDismissed: true,
  theme: 'light',
  viewProfilePreferences: {
    entries: {
      'salesforce/sales': salesFixtureView,
      ...(!hasSupportStarter && {
        'local-support-fixture': {
          provider: 'salesforce/support', name: 'Support', home: 'queue', basicHome: 'queue', showContext: true,
          destinations: [{ id: 'queue', visible: true, basic: true }],
        },
      }),
    },
  },
};
test.use({ e2e: true, initialConfig: viewConfig });

test.describe('Pipeline scrolling', () => {
  test.use({
    extraOpportunityCount: 48,
    initialConfig: {
      ...viewConfig,
      viewProfilePreferences: {
        entries: {
          ...viewConfig.viewProfilePreferences.entries,
          'salesforce/sales': { ...salesFixtureView, basicHome: 'pipeline' },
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

test('Sales opens its cockpit in Basic and combines Google and CRM into one agenda', async ({ app }, testInfo) => {
  test.setTimeout(100_000);
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 850 });
  const fixture = await page.evaluate(async id => {
    const entry = (await window.cc.pluginApps.list()).find(plugin => plugin.id === id);
    const start = Date.now();
    const reply = await window.cc.pluginApps.callRpc(id, 'desktop.calendarAgenda', { start, end: start + 86_400_000 })
      .catch(error => ({ error: String(error) }));
    return { status: entry?.status, statusDetail: entry?.statusDetail, reply };
  }, calendarId);
  expect(fixture).toMatchObject({ status: 'running', reply: { state: 'connected' } });
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  const sidebar = page.getByTestId('basic-ui-sidebar');
  await page.locator('.work-mode-switch > summary:visible').click();
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sales', exact: true })).toBeVisible();
  const calendar = page.getByRole('region', { name: 'Google Calendar' });
  await selectPicklistValue(calendar.getByRole('button', { name: 'Calendar source' }), { label: calendarLabel });
  await expect(calendar.getByText('Calendar planning')).toBeVisible();
  await calendar.getByRole('button', { name: 'Next week' }).click();
  await expect(calendar.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
  await expect(calendar.getByText('Calendar planning')).toBeVisible();
  const planning = calendar.getByRole('button', { name: /Calendar planning/ });
  await planning.click();
  const details = page.getByRole('dialog', { name: 'Calendar planning' });
  await expect(details).toBeInViewport({ ratio: 1 });
  await expect(details.getByText('Review the handoff checklist.')).toBeVisible();
  await expect(details.getByText('Room 3')).toBeVisible();
  await expect(details.getByRole('link', { name: 'Join meeting' })).toHaveAttribute('href', 'https://meet.google.com/fixture');
  await expect(details.getByRole('link', { name: 'Open in Google Calendar' })).toHaveAttribute('href', /calendar\/event\?eid=fixture$/);
  await page.screenshot({ path: testInfo.outputPath('calendar-event-details.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(planning).toBeFocused();
  await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });
  const timeline = calendar.getByRole('region', { name: 'Day timeline' });
  await expect(timeline.getByRole('button', { name: /Renewal call · Salesforce/ })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /Calendar planning/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sales agenda' })).toHaveCount(0);
  await selectPicklistValue(page.getByRole('button', { name: 'Sales record scope' }), 'all');
  await expect(calendar.getByRole('button', { name: /Shared account workshop · Salesforce/ })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /Calendar planning/ })).toBeVisible();
  await selectPicklistValue(page.getByRole('button', { name: 'Sales record scope' }), 'mine');
  await expect(calendar.getByRole('button', { name: /Shared account workshop · Salesforce/ })).toHaveCount(0);
  await calendar.getByRole('button', { name: 'Today' }).click();
  await expect(calendar.getByRole('heading', { name: 'Today’s agenda' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /Renewal call · Salesforce/ })).toBeVisible();
  const closes = page.getByRole('region', { name: 'Upcoming closes' });
  await expect(closes.getByRole('button', { name: /License renewal/ })).toBeVisible();
  await page.locator('.sf-sales-cockpit').screenshot({ path: testInfo.outputPath('unified-sales-cockpit.png'), animations: 'disabled' });
  await selectPicklistValue(calendar.getByRole('button', { name: 'Calendar source' }), { label: 'Google Calendar off' });
  await expect(timeline.getByRole('button', { name: /Calendar planning/ })).toHaveCount(0);
  await timeline.getByRole('button', { name: /Renewal call · Salesforce/ }).click();
  await expect(calendar.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', /Event\/00U000000000002AAA\/view$/);
  await calendar.getByRole('button', { name: 'Close event details' }).click();
  await selectPicklistValue(calendar.getByRole('button', { name: 'Calendar source' }), { label: calendarLabel });
  await calendar.getByRole('button', { name: 'Now' }).click();
  await expect(closes.getByRole('heading', { name: 'Upcoming closes' })).toBeVisible();
  await closes.getByRole('button', { name: /License renewal/ }).click();
  await expect(page.getByRole('heading', { name: 'License renewal' })).toBeVisible();
  await page.getByTestId('basic-ui-sidebar').getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Open pipeline', exact: true }).click();
  const pipeline = page.getByRole('heading', { name: 'Pipeline', exact: true });
  const openAdvanced = page.getByRole('button', { name: 'Open in Advanced', exact: true });
  await expect(pipeline.or(openAdvanced)).toBeVisible();
  if (await openAdvanced.isVisible()) await openAdvanced.click();
  await expect(pipeline).toBeVisible();
});

test('Sales canvas moves, overlaps and resizes responsive cards across reloads', async ({ app }, testInfo) => {
  test.setTimeout(100_000);
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  await page.locator('.work-mode-switch > summary:visible').click();
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });
  const canvas = page.getByRole('region', { name: 'Sales canvas' });
  const cockpit = page.locator('.sf-sales-cockpit');
  const today = page.locator('.sf-sales-today');
  const calendar = canvas.getByRole('region', { name: 'Google Calendar' });
  await selectPicklistValue(calendar.getByRole('button', { name: 'Calendar source' }), { label: calendarLabel });
  const agenda = canvas.locator('[data-block="agenda"]');
  const opportunities = canvas.locator('[data-block="opportunities"]');
  const plane = canvas.locator('.zcc-canvas-plane');
  const move = canvas.getByRole('button', { name: 'Move Agenda', exact: true });
  const resize = canvas.getByRole('button', { name: 'Resize Agenda', exact: true });
  const geometry = (element: typeof agenda) => element.evaluate(node => {
    const card = node as HTMLElement;
    const matrix = new DOMMatrix(card.style.transform);
    return { x: matrix.e, y: matrix.f, width: parseFloat(card.style.width), height: parseFloat(card.style.height) };
  });
  await expect(calendar.getByRole('button', { name: /Renewal call · Salesforce/ })).toBeVisible();
  await expect(cockpit).toHaveCSS('background-image', 'none');
  await expect(canvas).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(canvas).toHaveCSS('border-top-width', '0px');
  expect(await cockpit.boundingBox()).toEqual(await today.boundingBox());
  await expect(canvas.getByRole('button', { name: 'Move Upcoming closes' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit layout' })).toHaveCount(0);
  const fit = page.getByRole('button', { name: 'Fit visible cards' });
  const controls = page.getByRole('button', { name: 'Canvas controls', exact: true });
  await controls.click();
  const select = page.getByRole('button', { name: 'Select tool' });
  const hand = page.getByRole('button', { name: 'Hand tool' });
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(resize).toHaveCount(0);
  await agenda.hover();
  await expect(move).toHaveCount(0);
  await fit.click();
  await expect.poll(() => canvas.evaluate(node => {
    const frame = node.getBoundingClientRect();
    const cards = Array.from(node.querySelectorAll('[data-block]'), card => card.getBoundingClientRect());
    return {
      left: Math.round(Math.min(...cards.map(card => card.left)) - frame.left),
      top: Math.round(Math.min(...cards.map(card => card.top)) - frame.top),
      inside: cards.every(card => card.right < frame.right && card.bottom < frame.bottom),
    };
  })).toEqual({ left: 8, top: 8, inside: true });
  const timeline = calendar.getByRole('region', { name: 'Day timeline' });
  const beforeWheel = await timeline.evaluate(node => node.scrollTop);
  const idealFrame = await plane.getAttribute('style');
  await timeline.hover();
  await page.mouse.wheel(0, 250);
  await expect.poll(() => timeline.evaluate(node => node.scrollTop)).toBeGreaterThan(beforeWheel);
  await page.mouse.wheel(0, 2000);
  await expect(plane).toHaveAttribute('style', idealFrame!);
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Reset layout' }).click();
  const originalAgenda = await geometry(agenda);
  const originalOpportunities = await geometry(opportunities);
  const corner = opportunities.getByRole('button', { name: 'Resize from left Opportunities', exact: true });
  await hand.click();
  await expect(cockpit).toHaveCSS('background-image', /radial-gradient/);
  await expect(move).toHaveCSS('opacity', '0');
  await opportunities.getByRole('heading', { name: 'Opportunities' }).hover();
  await expect(corner).toHaveCSS('opacity', '0');
  const intrusion = await corner.evaluate(element => {
    const hit = element.getBoundingClientRect();
    const card = element.closest('.zcc-canvas-card')!.getBoundingClientRect();
    return card.bottom - hit.top;
  });
  expect(intrusion).toBeLessThanOrEqual(6.1);
  await corner.hover();
  await expect(corner).toHaveCSS('opacity', '1');
  await expect(corner).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  async function drag(handle: typeof move, x: number, y: number) {
    await handle.hover();
    await expect(handle).toHaveCSS('opacity', '1');
    const area = (await handle.boundingBox())!;
    const startX = area.x + area.width / 2;
    const startY = area.y + area.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + x, startY + y, { steps: 6 });
    await expect(agenda).toHaveAttribute('data-active', 'true');
    await page.mouse.up();
  }
  await drag(move, -91, 13);
  const moved = await geometry(agenda);
  expect(moved.x).toBeCloseTo(originalAgenda.x - 91, 0);
  expect(moved.y).toBeCloseTo(originalAgenda.y + 13, 0);
  expect(await geometry(opportunities)).toEqual(originalOpportunities);
  expect(moved.x).toBeLessThan(originalOpportunities.width);
  await drag(resize, 280 - moved.width, -75);
  const diagonal = await geometry(agenda);
  expect(diagonal.width).toBeCloseTo(280, 0);
  expect(diagonal.height).toBeLessThan(originalAgenda.height);
  const resizeTop = canvas.getByRole('button', { name: 'Resize from top Agenda', exact: true });
  const resizeBottom = canvas.getByRole('button', { name: 'Resize from bottom Agenda', exact: true });
  await hand.click();
  await expect(resizeTop).toHaveCSS('opacity', '0');
  await expect(resizeBottom).toHaveCSS('opacity', '0');
  await calendar.getByRole('button', { name: /Renewal call · Salesforce/ }).hover();
  await expect(resizeTop).toHaveCSS('opacity', '0');
  await expect(resizeBottom).toHaveCSS('opacity', '0');
  await resizeTop.hover();
  await expect(resizeTop).toHaveCSS('opacity', '1');
  await expect(resizeBottom).toHaveCSS('opacity', '0');
  await resizeBottom.hover();
  await expect(resizeTop).toHaveCSS('opacity', '0');
  await expect(resizeBottom).toHaveCSS('opacity', '1');
  await hand.hover();
  await resizeTop.press('Tab');
  await expect(resizeBottom).toBeFocused();
  await expect(resizeBottom).toHaveCSS('opacity', '1');
  await hand.click();
  await drag(resizeTop, 24, -22);
  const afterTop = await geometry(agenda);
  expect(afterTop).toEqual({ ...diagonal, y: diagonal.y - 22, height: diagonal.height + 22 });
  await drag(resizeBottom, -24, 26);
  const resized = await geometry(agenda);
  expect(resized).toEqual({ ...afterTop, height: afterTop.height + 26 });
  await expect(calendar.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  const originalCamera = await plane.evaluate(node => (node as HTMLElement).style.transform);
  const originalGrid = await cockpit.evaluate(node => getComputedStyle(node).backgroundPosition);
  const summary = (await canvas.locator('[data-block="summary"]').boundingBox())!;
  await page.mouse.move(summary.x + 95, summary.y + 64);
  await page.mouse.down();
  await page.mouse.move(summary.x + 129, summary.y + 86, { steps: 4 });
  await page.mouse.up();
  expect(await plane.evaluate(node => (node as HTMLElement).style.transform)).toBe(originalCamera);
  await resizeTop.hover();
  const grip = (await resizeTop.boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  const panKey = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.down(panKey);
  await page.mouse.down();
  await page.mouse.move(x + 34, y + 22, { steps: 4 });
  await expect(canvas).toHaveAttribute('data-panning', 'true');
  await page.mouse.up();
  await page.keyboard.up(panKey);
  await expect.poll(() => plane.evaluate(node => (node as HTMLElement).style.transform)).not.toBe(originalCamera);
  expect(await geometry(agenda)).toEqual(resized);
  await expect(cockpit).not.toHaveCSS('background-position', originalGrid);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('group', { name: 'Canvas zoom' })).toContainText('120%');
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  const fitted = await plane.getAttribute('style');
  await canvas.hover();
  await page.mouse.wheel(0, 250);
  await expect(plane).toHaveAttribute('style', fitted!);
  await page.reload();
  await controls.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(resize).toHaveCount(0);
  await expect(canvas.getByRole('button', { name: 'Move Upcoming closes' })).toHaveCount(0);
  expect(await geometry(agenda)).toEqual(resized);
  await expect(move).toHaveCount(0);
  await hand.click();
  await move.press('Enter');
  const arrange = page.getByRole('dialog', { name: 'Arrange Agenda' });
  await arrange.getByRole('button', { name: 'Send to back' }).click();
  await expect(agenda).toHaveCSS('z-index', '1');
  await arrange.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => geometry(agenda)).toEqual(resized);
  await page.setViewportSize({ width: 820, height: 860 });
  await expect.poll(async () => (await geometry(agenda)).x).toBe(0);
  await expect(calendar.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(() => geometry(agenda)).toEqual(resized);
  await page.getByRole('button', { name: 'Reset layout' }).click();
  await expect.poll(() => geometry(agenda)).toEqual(originalAgenda);
  await page.locator('.sf-sales-cockpit').screenshot({ path: testInfo.outputPath('freeform-sales-canvas.png'), animations: 'disabled' });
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
  const agenda = page.getByRole('region', { name: 'Google Calendar' });
  await selectPicklistValue(agenda.getByRole('button', { name: 'Calendar source' }), { label: calendarLabel });
  const workshop = agenda.getByRole('button', { name: /Discovery workshop · Salesforce/ });
  await workshop.click();
  await expect(agenda.getByRole('link', { name: 'Open in Salesforce' })).toHaveAttribute('href', /Event\/00U000000000001AAA\/view$/);
  await agenda.getByRole('button', { name: 'Close event details' }).click();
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
  const basic = page.getByTestId('basic-ui-sidebar');
  await expect(basic.getByRole('link', { name: 'Today', exact: true })).toBeVisible();
  await expect(basic.getByRole('link', { name: 'Pipeline', exact: true })).toBeVisible();
  await basic.getByRole('link', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sales', exact: true })).toBeVisible();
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

test('Support opens its Basic cockpit with Sales available', async ({ app }, testInfo) => {
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  await page.locator('.work-mode-switch > summary:visible').click();
  await expect(page.getByRole('button', { name: 'Sales', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Support', exact: true }).click();

  const canvas = page.getByRole('region', { name: 'Support canvas' });
  await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });
  await expect(canvas.getByRole('button', { name: 'Router offline' })).toBeVisible();
  const agenda = canvas.getByRole('region', { name: 'Google Calendar' });
  await selectPicklistValue(agenda.getByRole('button', { name: 'Calendar source' }), { label: calendarLabel });
  await expect(agenda.getByRole('region', { name: 'Day timeline' })).toBeVisible();
  const resize = canvas.getByRole('button', { name: 'Resize from bottom Agenda', exact: true });
  await expect(resize).toHaveCount(0);
  const controls = page.getByRole('button', { name: 'Canvas controls', exact: true });
  await controls.click();
  await page.getByRole('button', { name: 'Hand tool' }).click();
  await resize.click();
  const arrange = page.getByRole('dialog', { name: 'Arrange Agenda' });
  for (let step = 0; step < 8; step++) await arrange.getByRole('button', { name: 'Shorter', exact: true }).click();
  await arrange.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(agenda.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
  await page.reload();
  await expect(agenda.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
  await controls.click();
  await page.getByRole('button', { name: 'Reset layout' }).click();
  await expect(agenda.getByRole('region', { name: 'Day timeline' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('support.png') });
});

// Restore these route checks when the Salesforce FDE View returns.
test.skip('Support and Salesforce FDE open with the same canvas and agenda controls', async ({ app, home }, testInfo) => {
  test.setTimeout(100_000);
  const projects = ['Redwood Support Pilot', 'Summit Services'].map(name => join(home, name));
  for (const project of projects) {
    mkdirSync(join(project, 'force-app'), { recursive: true });
    writeFileSync(join(project, 'sfdx-project.json'), JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }], sourceApiVersion: '62.0' }));
  }
  const agentPath = 'force-app/RenewalAssistant.agent';
  writeFileSync(join(projects[1], agentPath), AGENT_SCRIPT_EXAMPLES[0].source);
  const page = app.window;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(async ({ paths, agentPath }) => {
    for (const path of paths) {
      const added = await window.cc.projects.add(path);
      if (!added.ok) throw Error(added.message);
    }
    await window.cc.pluginApps.setSettings('salesforce', { defaultOrg: 'crm-fixture' });
    const summit = (await window.cc.projects.list()).find(project => project.name === 'Summit Services');
    if (!summit) throw Error('Summit project was not registered.');
    localStorage.setItem('salesforce:recent-agents', JSON.stringify([{
      projectId: summit.id, path: agentPath, openedAt: Date.now(),
    }]));
  }, { paths: projects, agentPath });
  await selectTitlebarControl(page, page.getByTestId('basic-ui-mode-basic'));
  const menu = page.locator('.work-mode-switch > summary:visible');
  async function switchTo(view: string) {
    await menu.click();
    const label = view === 'Salesforce FDE' ? /^(Salesforce )?FDE$/ : view;
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  for (const view of ['Support', 'Salesforce FDE']) {
    await switchTo(view);
    const canvas = page.getByRole('region', { name: view + ' canvas' });
    if (view === 'Support') {
      await selectPicklistValue(page.getByRole('button', { name: 'Salesforce org' }), { label: 'crm-fixture' });
      await expect(canvas.getByRole('button', { name: 'Router offline' })).toBeVisible();
      const summary = canvas.locator('.sf-support-hero');
      const queue = canvas.getByRole('region', { name: 'Case queue' });
      const summaryBounds = (await summary.boundingBox())!;
      expect(summaryBounds.y + summaryBounds.height).toBeLessThan((await queue.boundingBox())!.y);
    } else {
      await expect(canvas.getByRole('heading', { name: 'Redwood Support Pilot' })).toBeVisible();
      await expect(canvas.getByRole('button', { name: 'Open Agentforce Studio' })).toBeVisible();
      await expect(canvas.getByRole('heading', { name: 'Delivery activity' })).toBeVisible();
      await selectPicklistValue(canvas.getByRole('button', { name: 'Project', exact: true }), { label: 'Summit Services' });
      await expect(canvas.getByRole('heading', { name: 'Summit Services' })).toBeVisible();
      await expect(canvas.getByRole('button', { name: 'Resume RenewalAssistant' })).toBeVisible();
      await canvas.getByRole('button', { name: 'Project setup' }).click();
      const setup = page.getByRole('dialog', { name: 'Project setup' });
      await expect(setup.getByRole('button', { name: 'Check project' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(setup).toBeHidden();
    }
    const agenda = canvas.getByRole('region', { name: 'Google Calendar' });
    await expect(agenda.getByRole('region', { name: 'Day timeline' })).toBeVisible();
    const tool = page.getByRole('button', { name: 'Hand tool' });
    const resize = canvas.getByRole('button', { name: 'Resize from bottom Agenda', exact: true });
    await expect(resize).toHaveCount(0);
    await tool.click();
    await resize.click();
    const arrange = page.getByRole('dialog', { name: 'Arrange Agenda' });
    for (let step = 0; step < 8; step++) await arrange.getByRole('button', { name: 'Shorter', exact: true }).click();
    await arrange.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(agenda.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
    await page.reload();
    await expect(agenda.getByRole('region', { name: 'Day agenda list' })).toBeVisible();
    await page.getByRole('button', { name: 'Reset layout' }).click();
    await expect(agenda.getByRole('region', { name: 'Day timeline' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(view.toLowerCase().replaceAll(' ', '-') + '.png') });
    if (view === 'Salesforce FDE') {
      await canvas.getByRole('button', { name: /Open deployments/ }).click();
      await expect(page).toHaveURL(/salesforce\/fde\/deployments$/);
      await expect(page.getByTestId('basic-ui-unsupported')).toHaveCount(0);
      await page.getByRole('button', { name: 'All tools', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Tools', exact: true })).toBeVisible();
      await expect(page.getByTestId('basic-ui-unsupported')).toHaveCount(0);
      await page.getByTestId('basic-ui-sidebar').getByText('Project home', { exact: true }).click();
      await expect(canvas.getByRole('heading', { name: 'Summit Services' })).toBeVisible();
      await canvas.getByRole('button', { name: 'Resume RenewalAssistant' }).click();
      await expect(page).toHaveURL(/salesforce\/fde\/agentforce$/);
      await expect(page.getByTestId('salesforce-agent-script-panel').locator('.af-document-name')).toHaveText('RenewalAssistant.agent');
    }
  }
});

test.skip('a personal FDE view composes the Sales layout with project tools and keeps its own org', async ({ app, home }) => {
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
  await choose('Salesforce FDE');
  await choose('Duplicate view');
  const draft = page.getByRole('region', { name: 'Duplicate view' });
  await draft.getByLabel('Name', { exact: true }).fill('Customer engineering');
  await selectPicklistValue(draft.getByRole('button', { name: 'Copy layout from' }), { label: 'Sales' });
  await expect(draft.getByRole('button', { name: 'Home', exact: true })).toContainText('Today');
  await draft.getByRole('checkbox', { name: 'Show Agentforce Studio in sidebar', exact: true }).check();
  await draft.getByRole('checkbox', { name: 'Show Machines and Projects in sidebar', exact: true }).check();
  await draft.getByRole('tab', { name: 'Basic', exact: true }).click();
  await draft.getByRole('checkbox', { name: 'Show Agentforce Studio in Basic', exact: true }).uncheck();
  await draft.getByRole('checkbox', { name: 'Show Today in Basic', exact: true }).uncheck();
  await draft.getByRole('checkbox', { name: 'Show Pipeline in Basic', exact: true }).check();
  await draft.getByRole('tabpanel', { name: 'Basic', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('basic-page-editor.png') });
  await draft.getByRole('tab', { name: 'Advanced', exact: true }).click();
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
  const edit = page.getByRole('region', { name: 'Customize view' });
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
  await expect(page).toHaveURL(pipeline);
  await expect(page.locator('.work-mode-switch > summary:visible')).toHaveAccessibleName('View: Customer engineering');
  await expect(sidebar.getByTestId('sidebar-projects-heading')).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Agentforce Studio', exact: true })).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Today', exact: true })).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Pipeline', exact: true })).toBeVisible();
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
