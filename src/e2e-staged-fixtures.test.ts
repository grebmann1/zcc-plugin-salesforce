import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
// The rules live in the runner, or in stage-spec.mjs once it is split out.
const runner = ['test-electron.mjs', 'stage-spec.mjs']
  .map((file) => join(root, 'scripts', file))
  .filter((file) => existsSync(file))
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n');

// The staging step points every './fixtures/x.js' import at the host's e2e
// fixtures unless a rule maps it to the plugin's own file. A plugin fixture
// without a rule fails to load in all specs that use it.
describe('e2e plugin fixtures', () => {
  const imported = new Set<string>();
  for (const name of readdirSync(join(root, 'e2e')).filter((file) => file.endsWith('.spec.ts'))) {
    const source = readFileSync(join(root, 'e2e', name), 'utf8');
    for (const match of source.matchAll(/['"]\.\/fixtures\/([\w-]+)\.js['"]/g)) imported.add(match[1]!);
  }
  const own = [...imported].filter((name) => existsSync(join(root, 'e2e/fixtures', `${name}.ts`)));

  it('finds the fixtures the specs share', () => {
    expect(own).toContain('fake-sf');
  });

  it.each(own)('stages %s from the plugin, not the host', (name) => {
    expect(runner).toContain(`'./fixtures/${name}.js'`);
    expect(runner).toContain(`e2e/fixtures/${name}.ts`);
  });
});
