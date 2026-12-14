import { join } from 'node:path';

/** Source of the staged app.ts: the host app fixture plus a real `zcc plugin install .` of the release folder. */
export function stagedAppSource(root, host) {
  return `
import { test as base, expect, launchApp } from ${JSON.stringify(join(host, 'e2e/fixtures/app.js'))};
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { prepareReleaseFixture, installWithLockRetry } from ${JSON.stringify(join(root, 'scripts/release-fixture.mjs'))};
const exec = promisify(execFile);
export { expect, launchApp };
export const test = base.extend({ app: async ({ app, home, launchEnv }, use) => {
  const custom = launchEnv.ZCC_BUNDLED_PLUGINS_DIR && join(launchEnv.ZCC_BUNDLED_PLUGINS_DIR, 'salesforce');
  const source = custom && existsSync(custom) ? custom : ${JSON.stringify(join(root, 'dist/plugin'))};
  const folder = await prepareReleaseFixture(home, source);
  await app.window.evaluate(() => window.cc.config.set({ pluginFolderInstallEnabled: true }));
  const install = cwd => installWithLockRetry(() => exec(process.execPath, [${JSON.stringify(join(host, 'packages/cli/dist/bin/zcc'))}, 'plugin', 'install', '.'], {
    cwd, timeout: 150000, maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, HOME: home, ZCC_DATA_DIR: join(home, '.zcc'), ZCC_SERVER_URL: new URL(app.window.url()).origin,
      ZCC_SESSION_ID: undefined, ZCC_SESSION_TOKEN: undefined, ZCC_SKIP_PLUGIN_NPM: '1', npm_config_registry: 'https://registry.npmjs.org/' }
  }));
  const calendarFolder = join(home, 'calendar-fixture');
  if (existsSync(join(calendarFolder, 'package.json'))) {
    const calendar = await install(calendarFolder);
    expect(calendar.stderr).not.toContain('Error:');
  }
  const result = await install(folder);
  expect(result.stderr).not.toContain('Error:');
  // Installing the plugin can re-offer the host's tutorial hint over the titlebar; it never belongs to these flows.
  await app.window.addLocatorHandler(app.window.getByRole('region', { name: 'Discover video tutorials' }), async () => {
    await app.window.getByRole('button', { name: 'Dismiss tutorial hint' }).click();
  });
  await use(app);
} });
`;
}
