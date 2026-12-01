import { Cloud } from 'lucide-react';
import type { SalesOrg } from '../../lib/sales-view.js';
import { SalesforcePicklist } from './components/SalesforcePicklist.js';
import { selectedConnection } from './profile-data.js';

export function ProfileOrgPicker({ orgs, connectionId, onChange }: {
  orgs?: SalesOrg[]; connectionId?: string; onChange: (id: string | undefined) => void;
}) {
  return <SalesforcePicklist ariaLabel="Salesforce org" value={selectedConnection(orgs, connectionId)}
    options={[{ value: '', label: 'Choose an org' }, ...(orgs ?? []).map(org => ({ value: org.id, label: org.label }))]}
    placeholder="Choose an org" searchPlaceholder="Search orgs…" triggerIcon={<Cloud size={15} aria-hidden="true" />}
    onChange={value => onChange(value || undefined)} />;
}
