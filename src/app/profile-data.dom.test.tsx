// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@zana-ai/zcc-plugin-sdk/app', () => ({ callPluginRpc: rpc }));
import { resetProfileCache, useProfileRpc } from './profile-data.js';

afterEach(() => { cleanup(); rpc.mockReset(); localStorage.clear(); resetProfileCache(); });

it('serves the last reply from the persisted cache while it refreshes, and keeps it when the refresh fails', async () => {
  rpc.mockResolvedValue({ ok: true, value: { deals: 3 } });
  const first = renderHook(() => useProfileRpc<{ deals: number }>('salesforce', 'sales.snapshot', { orgId: 'a' }));
  await waitFor(() => expect(first.result.current).toEqual({ value: { deals: 3 }, error: undefined, busy: false }));
  first.unmount();
  resetProfileCache();

  let fail!: (reason: unknown) => void;
  rpc.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
  const second = renderHook(() => useProfileRpc<{ deals: number }>('salesforce', 'sales.snapshot', { orgId: 'a' }));
  expect(second.result.current).toEqual({ value: { deals: 3 }, error: undefined, busy: true });
  await act(async () => { fail(new Error('offline')); });
  expect(second.result.current).toEqual({ value: { deals: 3 }, error: 'Could not read Salesforce data.', busy: false });

  const other = renderHook(() => useProfileRpc('salesforce', 'sales.snapshot', { orgId: 'b' }));
  expect(other.result.current.value).toBeUndefined();
});
