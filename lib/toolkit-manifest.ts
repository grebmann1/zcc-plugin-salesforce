import { createHash } from 'node:crypto';
import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GUARDRAIL_PREVIEW_CHARS } from './preview-json.js';
import type { SalesforceSdk } from './sdk-contract.js';
import type { ToolkitRuntime } from './tool-provider-contract.js';

export const manifestNamePattern = '^[A-Za-z][A-Za-z0-9_-]{0,79}\\.xml$';
const componentName = /^[A-Za-z][A-Za-z0-9_.]{0,199}$/;
const invalid = (error: string) => ({ ok: false, code: 'INPUT', error });

/** The guest can propose component names. Only the host can save one fully previewed XML document. */
export async function saveApprovedManifest(args: {
  name: unknown; metadata: unknown; workspace: string; root: string; signal: AbortSignal;
  threadId?: string; current(): Promise<boolean>; runtime: ToolkitRuntime; sdk: Pick<SalesforceSdk, 'confirm'>;
}) {
  const { name, metadata, workspace, signal, threadId } = args;
  if (!threadId?.trim()) return { ok: false, code: 'refused', error: 'Saving a manifest requires an interactive thread.' };
  if (typeof name !== 'string' || !new RegExp(manifestNamePattern).test(name) || name.trim() !== name)
    return invalid('Choose a new project-root XML filename such as review.xml.');
  if (!Array.isArray(metadata) || !metadata.length || metadata.length > 40 || !metadata.every(item =>
    item && typeof item === 'object' && Object.keys(item).length === 2 &&
    typeof item.type === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(item.type) &&
    typeof item.fullName === 'string' && componentName.test(item.fullName)))
    return invalid('Return 1–40 explicit metadata entries with type and fullName only.');
  const path = join(workspace, name);
  const occupied = () => lstat(path).then(() => true, err => {
    if (err.code === 'ENOENT') return false;
    throw err;
  });
  if (await occupied()) return invalid('Pick a new filename. Existing paths cannot be replaced.');
  const dir = await mkdtemp(join(args.root, 'preview-'));
  try {
    signal.throwIfAborted();
    // With no output_path the SDK can only generate private scratch evidence.
    const result = await args.runtime.executeTool('sf_metadata', { action: 'manifest', metadata }, {
      workspace, artifactDir: dir, allowEffects: false, timeoutMs: 10_000, signal
    });
    const xml = result.data?.xml;
    if (!result.ok || typeof xml !== 'string' || !xml) return invalid('The metadata selection could not produce a manifest.');
    const preview = JSON.stringify({ destination: path, xml });
    if (preview.length > GUARDRAIL_PREVIEW_CHARS) return invalid('Select fewer components so the full manifest can be reviewed.');
    signal.throwIfAborted();
    if (!await args.current()) return { ok: false, code: 'scope_mismatch', error: 'The project selection changed.' };
    const decision = await args.sdk.confirm({
      kind: 'org.write', orgAlias: '(local project)', orgKind: 'sandbox',
      summary: 'Create local manifest ' + name, preview,
      fingerprint: createHash('sha256').update(preview).digest('hex')
    }, threadId);
    if (!decision.approved) return { ok: false, code: 'refused', error: 'Manifest creation was not approved.' };
    if (!await args.current()) return { ok: false, code: 'scope_mismatch', error: 'The project selection changed during approval.' };
    signal.throwIfAborted();
    // No regeneration or path resolution after review. Exclusive create rejects races and symlinks.
    try { await writeFile(path, xml, { flag: 'wx', mode: 0o600 }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return invalid('Destination already exists.');
      throw error;
    }
    return { ok: true, manifest: name, count: result.data.count };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
