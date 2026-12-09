import { cp } from 'node:fs/promises';
import { join } from 'node:path';

/** Copy the compiled release inside the isolated profile for folder installation. */
export async function prepareReleaseFixture(home, source) {
  const folder = join(home, 'salesforce-release');
  await cp(source, folder, { recursive: true });
  return folder;
}
