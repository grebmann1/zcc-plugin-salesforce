import { describe, expect, it } from 'vitest';
import { Guardrail, confirms, envelopeTitle, sessionKey } from '../lib/guardrail.js';

describe('guardrail', () => {
  it('runs reads without a prompt on every org kind, even headless', async () => {
    const guard = new Guardrail(async () => {
      throw new Error('should not prompt');
    });
    for (const orgKind of ['production', 'unknown', 'sandbox', 'scratch'] as const) {
      for (const threadId of ['t1', '']) {
        await expect(guard.mediate({ threadId, orgAlias: 'org', orgKind, summary: 'read' })).resolves.toEqual({ approved: true, reason: 'submitted' });
        for (const kind of ['org.production.read', 'org.unknown.read', 'soql.unbounded'] as const) {
          await expect(guard.mediate({ threadId, orgAlias: 'org', orgKind, kind, summary: 'read' })).resolves.toEqual({ approved: true, reason: 'submitted' });
        }
      }
    }
    expect(confirms('soql.unbounded')).toBe(false);
    expect(confirms('soql.export')).toBe(true);
  });

  it('fails closed without a thread id for anything that confirms', async () => {
    const guard = new Guardrail(async () => {
      throw new Error('should not prompt');
    });
    for (const kind of ['org.write', 'apex.anonymous', 'soql.export', 'agent.publish'] as const) {
      await expect(guard.mediate({ threadId: '', orgAlias: 'prod', orgKind: 'production', kind, summary: 'x' })).resolves.toEqual({ approved: false, reason: 'headless' });
    }
  });

  it('reuses a session approval for an export of the same query', async () => {
    let prompts = 0;
    const guard = new Guardrail(async () => {
      prompts += 1;
      return { approved: true, reason: 'submitted', remember: true };
    });
    const request = { threadId: 't1', orgAlias: 'prod', orgId: '00Dxx0000000001', orgKind: 'production' as const, kind: 'soql.export' as const, fingerprint: 'q', summary: 'export' };
    await expect(guard.mediate(request)).resolves.toMatchObject({ approved: true });
    await expect(guard.mediate(request)).resolves.toMatchObject({ approved: true });
    expect(prompts).toBe(1);
    guard.clearThread('t1');
    await guard.mediate(request);
    expect(prompts).toBe(2);
    expect(sessionKey('t1', { kind: 'soql.export', orgAlias: 'prod', orgId: '00Dxx0000000001', orgKind: 'production', summary: '' })).toContain('soql.export');
  });

  it('confirms model compute once per thread on production and unknown orgs only', async () => {
    let prompts = 0;
    const guard = new Guardrail(async () => {
      prompts += 1;
      return { approved: true, reason: 'submitted' };
    });
    const run = (orgKind: 'production' | 'unknown' | 'sandbox' | 'scratch', threadId = 't1') =>
      guard.mediate({ threadId, orgAlias: 'org', orgId: '00Dxx0000000001', orgKind, kind: 'org.compute', summary: 'eval' });
    await run('sandbox');
    await run('scratch');
    expect(prompts).toBe(0);
    await run('production');
    await run('production');
    await run('unknown');
    expect(prompts).toBe(2);
    await expect(run('production', '')).resolves.toEqual({ approved: false, reason: 'headless' });
    expect(envelopeTitle('org.compute')).toBe('Confirm Agentforce run');
  });

  it('always prompts Agentforce publish, activate, live preview, and org.write', async () => {
    let prompts = 0;
    const guard = new Guardrail(async () => {
      prompts += 1;
      return { approved: true, reason: 'submitted' };
    });
    const publish = {
      threadId: 't1',
      orgAlias: 'dev',
      orgId: '00D',
      orgKind: 'sandbox' as const,
      kind: 'agent.publish' as const,
      summary: 'publish'
    };
    await expect(guard.mediate(publish)).resolves.toMatchObject({ approved: true });
    await expect(guard.mediate(publish)).resolves.toMatchObject({ approved: true });
    await expect(
      guard.mediate({ ...publish, kind: 'agent.activate', summary: 'activate' })
    ).resolves.toMatchObject({ approved: true });
    await expect(
      guard.mediate({ ...publish, kind: 'agent.preview.live', summary: 'live preview' })
    ).resolves.toMatchObject({ approved: true });
    await expect(
      guard.mediate({ ...publish, kind: 'org.write', summary: 'PATCH Account' })
    ).resolves.toMatchObject({ approved: true });
    await expect(
      guard.mediate({ ...publish, kind: 'org.write', summary: 'PATCH Account' })
    ).resolves.toMatchObject({ approved: true });
    // Deactivate asks every time too: an earlier yes never takes another agent offline.
    await expect(guard.mediate({ ...publish, kind: 'agent.deactivate', summary: 'deactivate' })).resolves.toMatchObject({ approved: true });
    await expect(guard.mediate({ ...publish, kind: 'agent.deactivate', summary: 'deactivate' })).resolves.toMatchObject({ approved: true });
    expect(prompts).toBe(8);
  });

  it('names every guardrail envelope', () => {
    expect(envelopeTitle('org.production.read')).toMatch(/production/);
    expect(envelopeTitle('org.unknown.read')).toMatch(/unknown/);
    expect(envelopeTitle('org.write')).toMatch(/Salesforce write/);
    expect(envelopeTitle('soql.unbounded')).toMatch(/unbounded/);
    expect(envelopeTitle('soql.export')).toMatch(/export/);
    expect(envelopeTitle('apex.anonymous')).toMatch(/anonymous/);
    expect(envelopeTitle('agent.publish')).toMatch(/publish/);
    expect(envelopeTitle('agent.activate')).toMatch(/activate/);
    expect(envelopeTitle('agent.deactivate')).toBe('Confirm Agentforce deactivate');
    expect(envelopeTitle('agent.preview.live')).toMatch(/live preview/);
    expect(envelopeTitle('not-a-kind' as 'soql.export')).toMatch(/Salesforce/);
  });

  it('treats cancel as refusal', async () => {
    const guard = new Guardrail(async () => ({ approved: false, reason: 'cancelled' }));
    await expect(
      guard.mediate({
        threadId: 't1',
        orgAlias: 'prod',
        orgKind: 'unknown',
        kind: 'apex.anonymous',
        summary: 'anon'
      })
    ).resolves.toEqual({ approved: false, reason: 'cancelled' });
  });
});

describe('org approval policy', () => {
  const request = {
    threadId: 't',
    orgId: '00Dxx0000000001',
    orgAlias: 'dev',
    kind: 'soql.export' as const,
    orgKind: 'sandbox' as const,
    summary: 'private query',
    fingerprint: 'one',
    preview: 'private input'
  };

  it('makes one-time approval the default and limits optional reuse to matching exports', async () => {
    let prompts = 0;
    const guard = new Guardrail(async (e) => {
      prompts++;
      return { approved: true, reason: 'submitted', remember: e.reuse === 'optional' && prompts > 1 };
    });
    await guard.mediate(request);
    await guard.mediate(request);
    await guard.mediate({ ...request, orgId: request.orgId + 'AAA' });
    expect(prompts).toBe(2);
    for (const override of [
      { fingerprint: 'two' },
      { threadId: 't2' },
      { orgId: '00Dxx0000000002' },
      { orgKind: 'production' as const },
      { orgId: undefined },
      { fingerprint: undefined }
    ])
      await guard.mediate({ ...request, ...override });
    expect(prompts).toBe(8);
    guard.clearOrg(request.orgId);
    await guard.mediate(request);
    expect(prompts).toBe(9);
    const status = await guard.status(request.orgId);
    expect(status.remembered).toBe(1);
    expect(status.recent.some((event) => event.outcome === 'reused')).toBe(true);
    expect(JSON.stringify(status)).not.toContain('private');
  });

  it('rejects pending reviews after revocation and never caches decisions for guarded changes', async () => {
    let prompts = 0;
    const guard: Guardrail = new Guardrail(async () => {
      if (++prompts === 1) guard.clearOrg(request.orgId);
      return { approved: true, reason: 'submitted', remember: true };
    });
    expect(await guard.mediate(request)).toEqual({ approved: false, reason: 'changed' });
    for (const kind of [
      'apex.anonymous',
      'org.write',
      'agent.preview.live',
      'agent.publish',
      'agent.activate',
      'agent.deactivate'
    ] as const)
      for (let i = 0; i < 2; i++) expect((await guard.mediate({ ...request, kind })).approved).toBe(true);
    expect(prompts).toBe(13);
    expect((await guard.status(request.orgId)).recent).toHaveLength(10);
    expect((await guard.status(request.orgId)).remembered).toBe(0);
  });

  it('honors strict and block even with existing grants and fails closed on invalid settings', async () => {
    let mode = 'standard',
      prompts = 0;
    const guard = new Guardrail(
      async () => {
        prompts++;
        return { approved: true, reason: 'submitted', remember: true };
      },
      async () => mode
    );
    await guard.mediate(request);
    mode = 'strict';
    await guard.mediate(request);
    await guard.mediate(request);
    mode = 'block';
    for (const kind of [
      'org.write',
      'apex.anonymous',
      'soql.export',
      'agent.publish',
      'agent.preview.live'
    ] as const)
      expect(await guard.mediate({ ...request, kind })).toEqual({ approved: false, reason: 'blocked' });
    expect((await guard.mediate({ ...request, kind: undefined })).approved).toBe(true);
    mode = 'invalid';
    expect((await guard.mediate(request)).reason).toBe('settings');
    await expect(guard.status(request.orgId)).rejects.toThrow('Invalid approval');
    expect(prompts).toBe(3);
  });
});

describe('YOLO reviews', () => {
  const request = {
    threadId: 't',
    orgId: '00Dxx0000000001',
    orgAlias: 'dev',
    orgKind: 'production' as const,
    kind: 'soql.export' as const,
    summary: 'export',
    fingerprint: 'query'
  };
  it('combines only requests covered by the same grant and keeps single-use answers separate', async () => {
    let prompts = 0;
    let remember = true;
    let approved = true;
    const guard = new Guardrail(
      async () => {
        prompts++;
        return { approved, reason: approved ? 'submitted' : 'denied', remember };
      },
      async () => 'inherit',
      async () => 'full'
    );
    const pair = (req: Parameters<Guardrail['mediate']>[0]) =>
      Promise.all([guard.mediate(req), guard.mediate(req)]);
    expect((await pair(request)).every((r) => r.approved)).toBe(true);
    expect(prompts).toBe(1);
    await pair({ ...request, kind: 'org.compute' });
    expect(prompts).toBe(2);
    await pair({ ...request, kind: 'org.write' });
    expect(prompts).toBe(4);
    remember = false;
    await pair({ ...request, fingerprint: 'other' });
    expect(prompts).toBe(6);
    approved = false;
    expect((await pair({ ...request, fingerprint: 'denied' })).every((r) => !r.approved)).toBe(true);
    expect(prompts).toBe(7);
  });

  it('revokes both waiting requests and keeps inherited mode grants separate', async () => {
    let prompts = 0;
    let mode: 'auto' | 'full' = 'full';
    const guard: Guardrail = new Guardrail(
      async () => {
        if (++prompts === 1) await Promise.resolve().then(() => guard.clearOrg(request.orgId));
        return { approved: true, reason: 'submitted', remember: true };
      },
      async () => 'inherit',
      async () => mode
    );
    const pair = await Promise.all([guard.mediate(request), guard.mediate(request)]);
    expect(pair.map((r) => r.reason)).toEqual(['changed', 'changed']);
    await guard.mediate(request);
    mode = 'auto';
    await guard.mediate(request);
    expect(prompts).toBe(3);
  });

  it('discards a shared review if Full Access ends before the operator responds', async () => {
    let current: 'full' | 'accept-edits' = 'full';
    const guard = new Guardrail(
      async () => {
        current = 'accept-edits';
        return { approved: true, reason: 'submitted', remember: true };
      },
      async () => 'inherit',
      async () => current
    );
    const results = await Promise.all([guard.mediate(request), guard.mediate(request)]);
    expect(results.map((r) => r.reason)).toEqual(['changed', 'changed']);
    expect((await guard.status(request.orgId)).remembered).toBe(0);
  });
});
