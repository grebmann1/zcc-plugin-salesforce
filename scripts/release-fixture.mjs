import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Copy the compiled release inside the isolated profile for folder installation. */
export async function prepareReleaseFixture(home, source) {
  const folder = join(home, 'salesforce-release');
  await cp(source, folder, { recursive: true });
  const { zcc } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  // Studio's transport fixtures replace server.ts and reuse the source manifest.
  // Keep its real host entry. Compiled releases must supply their own dist files.
  if (zcc?.server === './server.ts' && zcc.host === './host.ts') {
    await cp(new URL('../host.ts', import.meta.url), join(folder, 'host.ts'));
  }
  return folder;
}
