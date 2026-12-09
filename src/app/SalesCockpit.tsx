import { ArrowUpRight, ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CockpitStencil } from '@zana-ai/zcc-ui/cockpit-canvas';
import type { SalesOpportunity, SalesSnapshot } from '../../lib/sales-view.js';
import { SalesCockpitLayout } from './SalesCockpitLayout.js';
import { isPastClose, salesOpportunityFilter, type SalesRoute } from './sales-mode-model.js';

const empty: SalesOpportunity[] = [];
const filters = [
  { label: 'Open', value: undefined },
  { label: 'Missing next step', value: 'missing' },
  { label: 'Past close', value: 'overdue' }
] as const;

export function SalesCockpit({ snapshot, busy, failed, today, viewId, actions, calendar, upcomingCloses, openPipeline, openDeal }: {
  snapshot?: SalesSnapshot | null;
  busy: boolean;
  failed: boolean;
  today: string;
  viewId: string;
  actions: ReactNode;
  calendar(compact: boolean): ReactNode;
  upcomingCloses?: ReactNode;
  openPipeline(filter?: SalesRoute['filter']): void;
  openDeal(row: SalesOpportunity): void;
}) {
  const [filter, setFilter] = useState<SalesRoute['filter']>();
  const [search, setSearch] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const opportunities = snapshot?.opportunities ?? empty;
  const missing = opportunities.filter(row => !row.nextStep);
  const overdue = opportunities.filter(row => isPastClose(row, today));
  const rows = salesOpportunityFilter(opportunities, { search, filter, today, stage: '' });
  rows.sort((a, b) =>
    Number(isPastClose(b, today)) - Number(isPastClose(a, today)) ||
    Number(!b.nextStep) - Number(!a.nextStep) ||
    (a.closeDate || '9999').localeCompare(b.closeDate || '9999')
  );

  useEffect(() => {
    function handleSearch(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [role="textbox"], [contenteditable]')) return;
      if (!searchInput.current || searchInput.current.disabled) return;
      event.preventDefault();
      searchInput.current.focus();
    }
    window.addEventListener('keydown', handleSearch);
    return () => window.removeEventListener('keydown', handleSearch);
  }, []);

  return <SalesCockpitLayout key={viewId} viewId={viewId} agenda={calendar} closes={upcomingCloses}
    summary={<header className="sf-sales-hero zcc-cockpit-panel">
      <span className="sf-sales-hero-art" aria-hidden="true"><span className="sf-sales-hero-trace" /></span>
      <div className="sf-sales-hero-main">
        <p>{snapshot?.org.label ?? 'Salesforce'}</p>
        <h1>Sales</h1>
        {snapshot && <button type="button" className="sf-sales-hero-primary" onClick={() => openPipeline()}>
          Open pipeline <ArrowUpRight size={15} aria-hidden="true" />
        </button>}
      </div>
      <section className="sf-sales-hero-summary" aria-label="Sales pipeline summary">
        <p>Open opportunities</p>
        {snapshot ? <strong>{opportunities.length}</strong>
          : busy && !failed ? <CockpitStencil label="Loading opportunity count…" variant="metric" /> : <strong>—</strong>}
        {snapshot && <>
          <div className="sf-sales-hero-progress" role="progressbar" aria-label="Opportunities with a next step"
            aria-valuemin={0} aria-valuemax={Math.max(1, opportunities.length)} aria-valuenow={opportunities.length - missing.length}>
            <span style={{ width: opportunities.length ? `${100 * (opportunities.length - missing.length) / opportunities.length}%` : '0%' }} />
          </div>
          <div className="sf-sales-hero-metrics">
            <button type="button" onClick={() => openPipeline('missing')}>{missing.length} Missing a next step</button>
            <button type="button" onClick={() => openPipeline('overdue')}>{overdue.length} Past close date</button>
          </div>
        </>}
      </section>
    </header>}
    opportunities={<section className="sf-sales-card sf-sales-queue zcc-cockpit-panel" aria-label="Opportunities">
          <header className="sf-cockpit-head"><div><h2>Opportunities</h2><p>Past close dates and missing next steps first</p></div></header>
          <div className="sf-sales-cockpit-filters">
            <div role="group" aria-label="Opportunity filters">
              {filters.map(option => <button key={option.label} type="button" aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}>{option.label}</button>)}
            </div>
            <label className="sf-sales-search"><Search size={15} aria-hidden="true" />
              <input ref={searchInput} disabled={!snapshot} type="search" aria-label="Search opportunities" placeholder="Search"
                value={search} onChange={event => setSearch(event.target.value)} />
            </label>
          </div>
          <div className="sf-sales-actions sf-sales-cockpit-actions">{actions}</div>
          <div className="zcc-cockpit-scroll" role="region" aria-label="Opportunity results" tabIndex={0}>
            {!snapshot && !failed && (busy ? <CockpitStencil label="Loading opportunities…" className="sf-cockpit-loading" rows={5} />
              : <p className="sf-sales-empty" role="status">Choose a connected Salesforce org.</p>)}
            {snapshot && !rows.length && <p className="sf-sales-empty">No opportunities match this view.</p>}
            {rows.map(row => <button type="button" className="sf-sales-row sf-sales-cockpit-row" key={row.id} onClick={() => openDeal(row)}>
              <span><b>{row.name}</b><small>{[row.accountName, row.stage].filter(Boolean).join(' · ')}</small></span>
              <small className={isPastClose(row, today) ? 'sf-sales-warn' : undefined}>
                {isPastClose(row, today) ? 'Past close date' : !row.nextStep ? 'Missing next step' : row.closeDate}
              </small>
              <ChevronRight size={14} aria-hidden="true" />
            </button>)}
          </div>
          {rows.length > 6 && <div className="sf-sales-cockpit-more">
            <button type="button" className="sf-sales-link" onClick={() => openPipeline(filter)}>Open full pipeline <ArrowUpRight size={13} /></button>
          </div>}
      </section>} />;
}
