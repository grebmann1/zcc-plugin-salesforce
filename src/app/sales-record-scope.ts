import { useSyncExternalStore } from 'react';

export type SalesRecordScope = 'mine' | 'all';
const storageKey = 'salesforce.view-profile.all-visible.v1';
const eventName = 'salesforce:view-profile-record-scope';
let transient: string[] | undefined;
const read = () => {
  if (transient) return transient;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string').slice(-64) : [];
  } catch { return []; }
};
function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey) { transient = undefined; notify(); }
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(eventName, notify);
  return () => { window.removeEventListener('storage', onStorage); window.removeEventListener(eventName, notify); };
}

export function useSalesRecordScope(id = 'salesforce/sales') {
  const scope = useSyncExternalStore<SalesRecordScope>(subscribe, () => read().includes(id) ? 'all' : 'mine', () => 'mine');
  function change(next: SalesRecordScope) {
    const ids = read().filter(key => key !== id);
    const updated = next === 'all' ? [...ids.slice(-63), id] : ids;
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
      transient = undefined;
    } catch { transient = updated; }
    window.dispatchEvent(new Event(eventName));
  }
  return [scope, change] as const;
}
