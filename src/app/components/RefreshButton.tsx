import { RefreshCw } from 'lucide-react';

const STYLES = `
button.sf-refresh-button { display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; width:28px; height:28px; min-width:28px; min-height:28px; padding:0; border:1px solid var(--sf-border,var(--border)); border-radius:6px; background:transparent; color:var(--sf-muted,var(--text-muted)); cursor:pointer; transition:background-color 140ms ease,color 140ms ease,border-color 140ms ease; }
button.sf-refresh-button:not(:disabled):hover { background:var(--sf-elevated,var(--bg-hover)); color:var(--sf-text,var(--text-primary)); }
button.sf-refresh-button:focus-visible { outline:2px solid var(--sf-accent,var(--accent)); outline-offset:2px; }
button.sf-refresh-button:disabled { cursor:default; }
button.sf-refresh-button:disabled:not([aria-busy=true]) { opacity:.5; }
button.sf-refresh-button[aria-busy=true] { opacity:1; color:var(--sf-accent,var(--accent)); }
button.sf-refresh-button[aria-busy=true] svg { animation:sf-refresh-turn 1s linear infinite; }
@keyframes sf-refresh-turn { to { transform:rotate(360deg); } }
@media (prefers-reduced-motion:reduce) { button.sf-refresh-button { transition:none; } button.sf-refresh-button[aria-busy=true] svg { animation:none; } }
`;

export function RefreshButton({ label, busy = false, disabled = false, onClick }: {
  label: string; busy?: boolean; disabled?: boolean; onClick(): void;
}) {
  return <><style>{STYLES}</style><button type="button" className="sf-refresh-button" aria-label={label} title={label}
    aria-busy={busy} disabled={busy || disabled} onClick={onClick}><RefreshCw size={15} aria-hidden="true" /></button></>;
}
