import { useEffect, useState, type ReactNode } from 'react';

/** Mount on first visit; keep the view's canvas/scroll state until its tab closes. */
export function RetainedReferenceView({ active, children, testId }: { active: boolean; children: ReactNode; testId?: string }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  if (!active && !visited) return null;
  return <div className="sf-etab-view" data-testid={testId} style={active ? undefined : { display: 'none' }}>{children}</div>;
}
