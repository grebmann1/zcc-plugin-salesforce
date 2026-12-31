import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installFakeSf } from '../e2e/fixtures/fake-sf.js';
import { resolveWindowsSf } from '../lib/sf-windows-resolver.js';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const SOURCE = `
const args = process.argv.slice(2);
console.log(JSON.stringify({ args, bin: FAKE_SF_BIN }));
`;

describe('installFakeSf', () => {
  it('installs a CLI that the plugin can launch with the platform resolver', () => {
    const bin = mkdtempSync(join(tmpdir(), 'fake-sf-'));
    dirs.push(bin);
    installFakeSf(bin, SOURCE);
    const args = ['org', 'list', '--json', 'two words'];
    let output: string;
    if (process.platform === 'win32') {
      const launch = resolveWindowsSf({ PATH: bin });
      expect(launch).not.toBeNull();
      output = execFileSync(launch!.command, [...launch!.args, ...args], { encoding: 'utf8' });
    } else {
      output = execFileSync(join(bin, 'sf'), args, { encoding: 'utf8' });
    }
    expect(JSON.parse(output)).toEqual({ args, bin });
  });
});
