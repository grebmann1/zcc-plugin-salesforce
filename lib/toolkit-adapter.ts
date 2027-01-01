import { saveApprovedManifest } from './toolkit-manifest.js';
import { hostSoqlTransport } from './toolkit-soql.js';
import { refusalMessage } from './guardrail.js';
import { mkdtemp, realpath, rm, readdir, lstat, rmdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import catalog from '../vendor/catalog.json';
import toolkitRelease from '../vendor/release-manifest.json';
import type { CodeModeReadMethod, CodeModeOptions, SoqlMetadataCache } from 'sf-agentic-tools';
import type { PublicOrgView, SalesforceSdk } from './sdk-contract.js';
import type { SalesforceToolCallContext, SalesforceToolProvider, ToolkitDescription, ToolkitRuntime } from './tool-provider-contract.js';
import { jsonPreview } from './preview-json.js';
import { confinedToolkitPath, isLocalToolkitCall, prepareToolkitInput, redactToolkitResult, sensitiveToolkitField, toolkitRequiresApproval } from './toolkit-policy.js';

const descriptions = catalog.tools as unknown as ToolkitDescription[];
export const TOOLKIT_AGENT_TOOLS = ['sf_tools', 'sf_flow', 'code_analyzer', 'sf_metadata', 'sf_search', 'sf_execute'];
export const BUILTIN_AGENT_TOOLS = ['sf_soql', 'sf_apex', 'sf_lwc', 'sf_agent'];
export function toolProvider(value: unknown): SalesforceToolProvider {
  return value === 'builtin' || value === 'toolkit' ? value : 'both';
}
export function providerTools(provider: SalesforceToolProvider, salesforceReady: boolean): string[] {
  return [
    ...(provider !== 'toolkit' && salesforceReady ? BUILTIN_AGENT_TOOLS : []),
    'sf_workbench',
    ...(provider !== 'toolkit' && !salesforceReady ? ['sf_agent'] : []),
    ...(provider !== 'builtin' ? TOOLKIT_AGENT_TOOLS : [])
  ];
}
export interface ToolkitScope { projectId: string; workspace: string; orgAlias: string; }
const LOCAL_READS = ['flow.quality.rules', 'apex.author.plan', 'codeAnalyzer.recipes'] as const;
const PROJECT_READS = ['lwc.project.scan', 'lwc.component.list', 'lwc.component.inspect', 'flow.project.scan'] as const;
const ORG_READS = ['soql.schema.search', 'soql.schema.describe', 'soql.schema.relationships', 'soql.query.validate', 'soql.query.sample', 'soql.query.run'] as const;
const MAX_CODE_OUTPUT = 24_000;
interface Retrieval { jobId: string; output: string; notified: boolean; }
interface SavedRun { projectId: string; workspace: string; executionWorkspace: string; org: string | null; runFile: string; resultFile: string; directory: string; taskRoot?: string; retrieval?: Retrieval; }

/** Approval line, e.g. "sf_metadata deploy.start · 6 source paths on dev"; the card renders the details. */
export function toolkitSummary(name: string, input: Record<string, unknown>, orgAlias?: string): string {
  const paths = [input.source_paths, input.source_dirs].find(Array.isArray) as unknown[] | undefined;
  const count = paths?.length ? ` · ${paths.length} source path${paths.length === 1 ? '' : 's'}` : '';
  return `${name} ${String(input.action ?? input.verb)}${count}${orgAlias ? ` on ${orgAlias}` : ' (local project)'}`;
}

/** Host adapter; the optional execution package is accessed only through loadRuntime. */
export class SalesforceToolkitAdapter {
  private root?: Promise<string>;
  private runs = new Map<string, SavedRun>();
  private active = new Set<AbortController>();
  private disposed = false;
  // One bounded cache per adapter. Keep the SDK lazy and never share a handle
  // across project registrations, DX roots or org selections.
  private metadata?: { key: string; cache: SoqlMetadataCache };

  clearMetadata() {
    this.metadata?.cache.clear();
    this.metadata = undefined;
  }

  private metadataFor(runtime: ToolkitRuntime, scope: ToolkitScope, workspace: string, executionWorkspace: string) {
    if (!scope.orgAlias || !runtime.createSoqlMetadataCache) return undefined;
    const key = JSON.stringify([scope.projectId, workspace, executionWorkspace, scope.orgAlias]);
    if (this.metadata?.key !== key) {
      this.clearMetadata();
      this.metadata = { key, cache: runtime.createSoqlMetadataCache() };
    }
    return this.metadata.cache;
  }

  constructor(private readonly deps: {
    provider(): Promise<SalesforceToolProvider>;
    scope(context: SalesforceToolCallContext): Promise<ToolkitScope>;
    codeScope?(context: SalesforceToolCallContext): Promise<ToolkitScope>;
    sdk: SalesforceSdk;
    loadRuntime(): Promise<ToolkitRuntime>;
    /** A host-selected execution root; the registered workspace remains the authority for results and project identity. */
    executionWorkspace?(name: string, workspace: string): string | Promise<string>;
    changed?(scope: { projectId: string; path?: string }): void;
  }) {}

  async catalog() {
    return { ok: true, provider: await this.deps.provider(), version: toolkitRelease.version, tools: descriptions.map(({ name, description }) => ({ name, description })) };
  }
  async describe(name: string) {
    const item = descriptions.find(item => item.name === name);
    if (!item) return failure('unknown_tool', 'Use sf_tools list for supported tool names.');
    return { ok: true, ...structuredClone(item) };
  }

  async invoke(name: string, raw: unknown, context: SalesforceToolCallContext, resumeId?: string): Promise<any> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    context.signal?.addEventListener('abort', abort, { once: true });
    if (context.signal?.aborted) abort();
    let directory: string | undefined;
    let retained = false;
    let invalidateMetadata = false;
    try {
      if (this.disposed) return failure('unavailable', 'The toolkit adapter has stopped.');
      if (await this.deps.provider() === 'builtin') return failure('provider_disabled', 'Toolkit tools are disabled in Salesforce plugin settings.');
      if (this.active.size >= 4) return failure('busy', 'Four toolkit operations are already running.');
      this.active.add(controller);
      controller.signal.throwIfAborted();
      const description = descriptions.find(item => item.name === name);
      if (!description) return failure('unknown_tool', 'Use sf_tools list for supported tool names.');
      const scope = await this.deps.scope(context);
      const workspace = await realpath(scope.workspace);
      const executionRoot = async () => confinedToolkitPath(workspace, await this.deps.executionWorkspace?.(name, workspace) ?? workspace);
      const executionWorkspace = await executionRoot();
      const executionInput = await prepareToolkitInput(name, raw, workspace, scope.orgAlias || null, executionWorkspace);
      const local = isLocalToolkitCall(name, executionInput);
      if (!local && !scope.orgAlias) return failure('org_required', 'Select an org for this project with sf_workbench context.select.');
      const org = local ? null : await this.deps.sdk.connect({ alias: scope.orgAlias });
      // Pin the username rather than an alias which could be rebound during approval.
      const input: Record<string, any> = { ...executionInput, ...(org ? { target_org: org.username } : {}) };
      const saved = resumeId ? this.runs.get(resumeId) : undefined;
      if (resumeId && (!saved || saved.projectId !== scope.projectId || saved.workspace !== workspace || saved.executionWorkspace !== executionWorkspace || saved.org !== (org?.orgId ?? null))) return failure('scope_mismatch', 'Resume belongs to another project/org or has expired.');
      const effects = toolkitRequiresApproval(description, input);
      const fingerprint = createHash('sha256').update(JSON.stringify({ name, input, workspace, executionWorkspace, orgId: org?.orgId ?? null, resumeId })).digest('hex');
      const summary = toolkitSummary(name, input, org?.alias);
      const decision = await this.deps.sdk.confirm({
        ...(effects ? { kind: 'org.write' as const } : {}),
        orgAlias: org?.alias ?? '(local project)', orgId: org?.orgId, orgKind: org?.kind ?? 'sandbox',
        summary, fingerprint, preview: jsonPreview(redactToolkitResult(input))
      }, context.threadId ?? '');
      if (!decision.approved) return failure('refused', refusalMessage(decision.reason, summary));
      controller.signal.throwIfAborted();
      // A mode change cannot turn an already-approved operation into a hidden provider call.
      if (await this.deps.provider() === 'builtin') return failure('provider_disabled', 'Toolkit tools were disabled while this operation was being approved.');
      const current = await this.deps.scope(context);
      if (current.projectId !== scope.projectId || await realpath(current.workspace) !== workspace || current.orgAlias !== scope.orgAlias) return failure('scope_mismatch', 'Project/org changed while approving. Run the operation again.');
      if (await executionRoot() !== executionWorkspace) return failure('scope_mismatch', 'The execution project changed while approving. Run the operation again.');
      await prepareToolkitInput(name, executionInput, executionWorkspace, scope.orgAlias || null);
      const runtime = await this.deps.loadRuntime();
      this.root ??= mkdtemp(join(tmpdir(), 'zcc-salesforce-tools-'));
      const root = await this.root;
      controller.signal.throwIfAborted();
      directory = await mkdtemp(join(root, 'call-'));
      const before = name === 'sf_flow' && input.action === 'fix.apply' ? await fileRevision(workspace, input.file, controller.signal) : null;
      controller.signal.throwIfAborted();
      invalidateMetadata = !local && (effects || (name === 'sf_metadata' && String(input.action).startsWith('deploy.')));
      const result = await runtime.executeTool(name, input, {
        workspace: executionWorkspace, artifactDir: directory, timeoutMs: 120_000, signal: controller.signal,
        allowEffects: effects && decision.approved, ...(saved ? { resume: saved.runFile } : {})
      });
      controller.signal.throwIfAborted();
      await checkEvidenceSize(directory);
      const data = result.data;
      const succeeded = result.ok === true && result.status !== 'pending' && result.status !== 'error';
      let retrieval = saved?.retrieval;
      if (name === 'sf_metadata' && input.action === 'retrieve' && result.ok === true && data?.submitted === true && typeof data.job_id === 'string' && typeof data.output_dir === 'string') {
        // Only the initiating, approved retrieve can bind the resume chain's destination.
        const output = await confinedToolkitPath(workspace, data.output_dir);
        if (output === input.output_dir) retrieval = { jobId: data.job_id, output, notified: false };
      }
      if (result.execution) {
        const runFile = await confinedToolkitPath(directory, result.execution.runFile);
        const resultFile = await confinedToolkitPath(directory, result.execution.resultFile);
        const id = result.execution.runId;
        if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid toolkit run identity.');
        this.runs.set(id, { projectId: scope.projectId, workspace, executionWorkspace, org: org?.orgId ?? null, runFile, resultFile, directory, ...(retrieval ? { retrieval } : {}) });
        retained = true;
      }
      controller.signal.throwIfAborted();
      if (succeeded && name === 'sf_metadata' && input.action === 'retrieve.result' && retrieval && !retrieval.notified && data?.done === true && data.job_id === retrieval.jobId && data.output_dir === retrieval.output && hasChangedFiles(data.files)) {
        // retrieve/status only contact Salesforce; retrieve.result commits the local download.
        // The shared flag follows all resume records and is bounded by retained run history.
        retrieval.notified = true;
        this.changed({ projectId: scope.projectId });
      }
      if (succeeded && before) {
        const after = await fileRevision(workspace, input.file, controller.signal);
        controller.signal.throwIfAborted();
        if (after?.path === before.path && after.hash !== before.hash) this.changed({ projectId: scope.projectId, path: after.path });
      }
      return publicOutcome(runtime.toModelResult(result, { maxBytes: 24_000 }));
    } catch (error) {
      return failure(controller.signal.aborted ? 'interrupted' : 'toolkit_failed', error instanceof Error ? error.message : 'Toolkit operation failed.');
    } finally {
      this.active.delete(controller); context.signal?.removeEventListener('abort', abort);
      if (invalidateMetadata) this.clearMetadata();
      if (directory && (!retained || this.disposed)) await rm(directory, { recursive: true, force: true });
      await this.pruneRuns();
    }
  }

  private async pruneRuns() {
    // Never delete a resume directory while another invocation might be using it.
    while (!this.active.size && this.runs.size > 32) {
      const id = this.runs.keys().next().value!;
      const old = this.runs.get(id)!; this.runs.delete(id);
      await rm(old.directory, { recursive: true, force: true });
      if (old.taskRoot) await rmdir(old.taskRoot).catch(() => {}); // Other runs may still share the task root.
    }
  }

  async search(raw: unknown, context: SalesforceToolCallContext) {
    return this.codeMode('sf_search', raw, context);
  }
  async executeCode(raw: unknown, context: SalesforceToolCallContext) {
    return this.codeMode('sf_execute', raw, context);
  }

  /** Fresh policy per task. Never share guest state, a selected identity or approval across projects. */
  private async codeMode(name: 'sf_search' | 'sf_execute', raw: unknown, context: SalesforceToolCallContext): Promise<any> {
    const controller = new AbortController();
    const signal = context.signal ? AbortSignal.any([controller.signal, context.signal]) : controller.signal;
    let directory: string | undefined;
    try {
      if (this.disposed || await this.deps.provider() === 'builtin') return failure('provider_disabled', 'Toolkit tools are disabled.');
      if (this.active.size >= 4) return failure('busy', 'Four toolkit operations are already running.');
      this.active.add(controller);
      signal.throwIfAborted();
      // Remote projects can discover methods, but cannot use a local project or org.
      const resolveScope = () => (this.deps.codeScope ?? this.deps.scope)(context);
      const scope = await resolveScope().catch(error => {
        if (name === 'sf_execute') throw error;
        return undefined;
      });
      const workspace = scope && await realpath(scope.workspace);
      const resolveProject = async () => {
        if (!workspace || !this.deps.executionWorkspace) return undefined;
        const candidate = await this.deps.executionWorkspace('sf_lwc', workspace);
        return confinedToolkitPath(workspace, candidate);
      };
      const project = await resolveProject().catch(() => undefined);
      const executionWorkspace = project ?? workspace;
      const methods: CodeModeReadMethod[] = scope ? [...LOCAL_READS] : [];
      if (project) methods.push(...PROJECT_READS);
      if (scope?.orgAlias) methods.push(...ORG_READS);
      const runtime = await this.deps.loadRuntime();
      if (!runtime.createCodeModeTools) return failure('unavailable', 'Rebuild the Salesforce toolkit runtime for Code Mode.');
      signal.throwIfAborted();
      if (name === 'sf_search') {
        // Discovery never resolves credentials or invokes the dispatcher.
        const result = await runtime.createCodeModeTools({ readPolicy: { methods, targetOrg: scope?.orgAlias || undefined } }).sf_search.execute(raw);
        signal.throwIfAborted();
        while (Buffer.byteLength(JSON.stringify(result)) > MAX_CODE_OUTPUT && result.matches.length > 1) {
          result.matches.pop();
          result.nextOffset = ((raw as {offset?:number}).offset ?? 0) + result.matches.length;
        }
        return boundedCodeResult(result);
      }
      if (!scope || !workspace || !executionWorkspace || scope.projectId !== context.projectId) return failure('scope_mismatch', 'A registered local project is required.');
      this.root ??= mkdtemp(join(tmpdir(), 'zcc-salesforce-tools-'));
      const root = await this.root;
      directory = await mkdtemp(join(root, 'code-'));
      const taskDir = directory;
      let connection: Promise<PublicOrgView> | undefined;
      const current = async () => {
        signal.throwIfAborted();
        if (this.disposed || await this.deps.provider() === 'builtin') return false;
        const next = await resolveScope();
        return next.projectId === scope.projectId && next.orgAlias === scope.orgAlias &&
          await realpath(next.workspace) === workspace && (!project || await resolveProject() === project);
      };
      const held = new Map<string, SavedRun>();
      const options: CodeModeOptions = {
        workspace: executionWorkspace, artifactDir: taskDir, maxCalls: 8,
        // The first cold macOS host-session lookup can exceed the SDK's local deadline.
        ...(scope.orgAlias ? { timeoutMs: 60_000 } : {}),
        soqlMetadataCache: this.metadataFor(runtime, scope, workspace, executionWorkspace),
        soqlTransport: hostSoqlTransport(this.deps.sdk, () => connection, current),
        readPolicy: {
          methods, maxRows: 25,
          targetOrg: async abort => {
            abort.throwIfAborted();
            if (!scope.orgAlias || !await current()) throw Error('Org unavailable.');
            connection ??= this.deps.sdk.connect({ alias: scope.orgAlias }).then(org => ({ ...org }));
            return (await connection).username;
          },
          authorize: async ({ method, input, signal: abort }) => {
            abort.throwIfAborted();
            const family = method.split('.')[0];
            const tool = family === 'codeAnalyzer' ? 'code_analyzer' : 'sf_' + family;
            const description = descriptions.find(item => item.name === tool);
            if (!description || toolkitRequiresApproval(description, input) || !await current()) return false;
            const org = family === 'soql' ? await connection : undefined;
            if (family === 'soql' && (!org || !org.orgId || org.username !== input.target_org)) return false;
            abort.throwIfAborted();
            const decision = await this.deps.sdk.confirm({
              orgAlias: org?.alias ?? '(local project)', orgId: org?.orgId, orgKind: org?.kind ?? 'sandbox',
              summary: toolkitSummary(tool, input, org?.alias), preview: jsonPreview(redactToolkitResult(input))
            }, context.threadId ?? '');
            if (!decision.approved || abort.aborted || !await current()) return false;
            if (!org) return true;
            const fresh = await this.deps.sdk.connect({ alias: scope.orgAlias });
            const same = fresh.orgId === org.orgId && fresh.username === org.username &&
              fresh.alias === org.alias && fresh.apiVersion === org.apiVersion && fresh.instanceUrl === org.instanceUrl;
            if (!same) this.clearMetadata();
            return same;
          }
        },
        projectResult: async result => {
          const execution = result.execution;
          if (execution) {
            const id = execution.runId;
            if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid run identity.');
            const dir = await confinedToolkitPath(taskDir, id);
            const runFile = await confinedToolkitPath(dir, execution.runFile);
            const resultFile = await confinedToolkitPath(dir, execution.resultFile);
            const org = result.tool === 'sf_soql' ? await connection : undefined;
            if (result.tool === 'sf_soql' && !org) throw Error('Missing org identity.');
            held.set(id, { taskRoot: taskDir, projectId: scope.projectId, workspace, executionWorkspace, org: org?.orgId ?? null, runFile, resultFile, directory: dir });
          }
          // Guest code may rename fields. Redact before it ever sees the response.
          return publicOutcome(result);
        }
      };
      let input = raw;
      let manifest: unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.hasOwn(raw, 'saveManifest')) {
        const { saveManifest, ...program } = raw as Record<string, unknown>;
        if (typeof saveManifest !== 'string') return failure('INPUT', 'Expected an XML filename.');
        manifest = saveManifest;
        input = program;
      }
      const value = await runtime.createCodeModeTools(options).sf_execute.execute(input, signal);
      await checkEvidenceSize(taskDir);
      if (!await current()) return failure('scope_mismatch', 'Project, org or provider changed during execution.');
      signal.throwIfAborted();
      if (manifest !== undefined) {
        return await saveApprovedManifest({
          name: manifest, metadata: value, workspace, root, signal, threadId: context.threadId,
          current, runtime, sdk: this.deps.sdk
        });
      }
      for (const [id, run] of held) this.runs.set(id, run);
      if (held.size) directory = undefined; // Per-run directories are pruned independently.
      return boundedCodeResult(redactToolkitResult(value));
    } catch (error) {
      if (signal.aborted) return failure('interrupted', 'Code Mode was cancelled.');
      const code = (error as {code?:unknown})?.code;
      if (typeof code === 'string' && ['INPUT','AUTHORIZATION','TIMEOUT','INTERRUPTED','OPERATION'].includes(code))
        return failure(code, (error as Error).message);
      return failure('toolkit_failed', 'Code Mode requires a registered local project for execution and a working toolkit runtime.');
    } finally {
      this.active.delete(controller);
      if (directory) await rm(directory, { recursive: true, force: true });
      await this.pruneRuns();
    }
  }

  async read(runId: string, context: SalesforceToolCallContext, selection: { pointer?: string; offset?: number; limit?: number } = {}): Promise<any> {
    try {
      if (this.disposed || await this.deps.provider() === 'builtin') return failure('provider_disabled', 'Toolkit results are unavailable in the current provider mode.');
      const scope = await this.deps.scope(context);
      const saved = this.runs.get(runId);
      if (!saved || saved.projectId !== scope.projectId || saved.workspace !== await realpath(scope.workspace)) return failure('scope_mismatch', 'Result belongs to another project or has expired.');
      const org = saved.org ? await this.deps.sdk.connect({ alias: scope.orgAlias }) : null;
      if (saved.org !== (org?.orgId ?? null)) return failure('scope_mismatch', 'Result belongs to another org.');
      if (org) {
        const decision = await this.deps.sdk.confirm({ orgAlias: org.alias, orgId: org.orgId, orgKind: org.kind, summary: 'Read saved toolkit evidence' }, context.threadId ?? '');
        if (!decision.approved) return failure('refused', 'Saved evidence access refused.');
      }
      const bounded = { ...selection, ...(selection.limit !== undefined || selection.offset !== undefined ? { limit: Math.min(Math.max(Number.isFinite(selection.limit) ? selection.limit! : 20, 1), 100) } : {}) };
      // A pointer can select a scalar before recursive redaction sees its field name.
      if (typeof selection.pointer === 'string' && (selection.pointer.startsWith('/execution/') && selection.pointer !== '/execution/runId' || sensitiveToolkitField(selection.pointer))) return failure('refused', 'That evidence field is private.');
      const page = publicOutcome(await (await this.deps.loadRuntime()).readResult(saved.resultFile, bounded));
      if (selection.pointer === '/execution' && page.data) page.data.value = { runId };
      if (selection.pointer === '' && page.data?.value) page.data.value = publicOutcome(page.data.value);
      return page;
    } catch (error) { return failure('toolkit_failed', error instanceof Error ? error.message : 'Result lookup failed.'); }
  }

  async dispose() {
    this.disposed = true;
    this.cancelActive();
    this.runs.clear();
    if (this.root) await rm(await this.root, { recursive: true, force: true });
  }
  cancelActive() {
    this.clearMetadata();
    for (const controller of this.active) controller.abort();
  }
  private changed(scope: { projectId: string; path?: string }) {
    if (!this.disposed) { try { this.deps.changed?.(scope); } catch { /* A notification failure cannot undo committed files. */ } }
  }
}

function hasChangedFiles(files: unknown): boolean {
  return Array.isArray(files) && files.some(file => file && ['Created', 'Changed', 'Deleted'].includes(file.state));
}

/** Stream hashes keep Flow invalidation bounded without retaining its source. */
async function fileRevision(workspace: string, supplied: unknown, signal: AbortSignal): Promise<{ path: string; hash: string } | null> {
  if (typeof supplied !== 'string') return null;
  try {
    const file = await confinedToolkitPath(workspace, supplied);
    if (!(await lstat(file)).isFile()) return null;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file, { signal })) hash.update(chunk);
    return { path: relative(workspace, file).split(sep).join('/'), hash: hash.digest('hex') };
  } catch { return null; }
}

async function checkEvidenceSize(directory: string) {
  let bytes = 0, files = 0;
  async function visit(path: string): Promise<void> {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const file = join(path, entry.name);
      if (++files > 256 || (await lstat(file)).isSymbolicLink()) throw Error('Toolkit evidence exceeds its file limit or contains a symlink.');
      if (entry.isDirectory()) await visit(file);
      else { bytes += (await lstat(file)).size; if (bytes > 32 * 1024 * 1024) throw Error('Toolkit evidence exceeds 32 MiB.'); }
    }
  }
  await visit(directory);
}

export function toolkitNativeSchema(name: string): Record<string, any> {
  const schema = structuredClone(descriptions.find(item => item.name === name)!.inputSchema);
  delete schema.properties.target_org; delete schema.properties.workspace;
  schema.properties.resumeId = { type: 'string', description: 'Host-owned run ID returned by a previous call.' };
  return schema;
}
function publicOutcome(result: any) {
  const visible = redactToolkitResult(result);
  if (visible.execution) visible.execution = { runId: visible.execution.runId };
  if (visible.output) delete visible.output.fullResultFile;
  return visible;
}
function boundedCodeResult(value: unknown) {
  return Buffer.byteLength(JSON.stringify(value)) > MAX_CODE_OUTPUT
    ? failure('output_limit', 'Return a smaller JSON value (at most 24,000 bytes).') : value;
}
function failure(code: string, error: string) { return { ok: false, code, error }; }
