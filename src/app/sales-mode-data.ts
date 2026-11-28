import { useState } from 'react';
import type { SalesOrg, SalesSnapshot } from '../../lib/sales-view.js';
import type { SalesRoute } from './sales-mode-model.js';
import { useProfileRpc } from './profile-data.js';

export function useSalesModeData(pluginId: string, orgId?: string, record?: SalesRoute['record']) {
  const [version, setVersion] = useState(0);
  const orgs = useProfileRpc<SalesOrg[]>(pluginId, 'sales.orgs', {}, version);
  const snapshot = useProfileRpc<SalesSnapshot>(pluginId, 'sales.snapshot', orgId ? { orgId, record } : null, version);
  return {
    orgs: orgs.value, snapshot: snapshot.value, busy: orgs.busy || snapshot.busy,
    error: snapshot.error || orgs.error, refresh: () => setVersion(count => count + 1),
  };
}
