export const APPROVAL_STYLES = `
.sf-approvals {
  display:grid;gap:14px;grid-template-columns:minmax(0,1fr);min-width:0;
  container:sf-approvals / inline-size;color:var(--text-primary);
  font-size:13px;line-height:1.5;overflow-wrap:anywhere;
}
.sf-approvals .sfa-line {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.sf-approvals .sfa-toolbar {justify-content:flex-start}
.sf-approvals .sfa-toolbar button {margin-left:auto}
.sf-approvals code, .sf-approvals .sfa-sub, .sf-approvals time {font-size:12px;color:var(--text-muted)}
.sf-approvals .sfa-link {
  display:inline-flex;align-items:center;gap:6px;cursor:pointer;font:inherit;font-size:12px;
  background:transparent;color:var(--accent);border:0;border-radius:4px;padding:4px;
}
.sf-approvals .sfa-link:hover:not(:disabled) {background:var(--bg-hover)}
.sf-approvals .sfa-link:disabled {opacity:.6;cursor:default}
.sf-approvals :is(.sfa-link,summary):focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.sf-approvals .sfa-tag {
  --tone:var(--accent);display:inline-flex;align-items:center;
  color:color-mix(in srgb,var(--tone) 75%,var(--text-primary));
  background:color-mix(in srgb,var(--tone) 11%,transparent);
  border-radius:6px;font-size:12px;font-weight:550;padding:2px 8px;
}
.sf-approvals .sfa-toolbar .sfa-tag {text-transform:capitalize}
.sf-approvals [data-tone=warning] {--tone:var(--accent-gold,#c48112)}
.sf-approvals [data-tone=positive] {--tone:var(--success,#18925b)}
.sf-approvals [data-tone=neutral] {--tone:var(--text-muted)}
.sf-approvals .sfa-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:center}
.sf-approvals .sfa-fields>:nth-child(n+3) {grid-column:1/-1}
.sf-approvals .sfa-field button.sf-picklist>span {flex:1;text-align:left}
.sf-approvals .sfa-field {display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;font-weight:550}
.sf-approvals .sfa-panel {min-width:0;border:1px solid var(--border);border-radius:10px;background:var(--bg-panel);padding:14px;display:grid;gap:11px;grid-template-columns:minmax(0,1fr)}
.sf-approvals .sfa-mapping {margin:0;border-radius:7px;background:color-mix(in srgb,var(--text-primary) 4%,transparent);padding:0 12px}
.sf-approvals .sfa-mapping>div {display:grid;grid-template-columns:44% minmax(0,1fr);align-items:center;gap:8px;padding:8px 0}
.sf-approvals .sfa-mapping>div+div,.sf-approvals .sfa-event+.sfa-event {border-top:1px solid var(--border)}
.sf-approvals .sfa-mapping dt {font-weight:400;color:var(--text-secondary,var(--text-primary))}
.sf-approvals .sfa-mapping dd {display:flex;align-items:center;gap:10px;margin:0;font-weight:600}
.sf-approvals .sfa-mapping svg,.sf-approvals .sfa-note svg {flex:none;color:var(--text-muted)}
.sf-approvals .sfa-note {display:flex;gap:8px;border-top:1px solid var(--border);padding-top:10px;color:var(--text-secondary,var(--text-muted));font-size:12px}
.sf-approvals .sfa-history {border-top:1px solid var(--border);padding-top:11px}
.sf-approvals .sfa-history summary {display:flex;gap:8px;align-items:center;font-weight:550;cursor:pointer;list-style:none}
.sf-approvals .sfa-history summary svg:last-child {margin-left:auto;transform:rotate(-90deg)}
.sf-approvals .sfa-history[open] summary svg:last-child {transform:none}
.sf-approvals .sfa-history[open] summary {margin-bottom:8px}
.sf-approvals .sfa-event {display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;padding:7px 0}
.sf-approvals .sfa-event time {font-variant-numeric:tabular-nums}
.sf-approvals .sfa-event .sfa-tag {margin-left:auto}
.sf-approvals .btn {white-space:normal;max-width:100%;height:auto}
.sf-approvals [role=status] {font-size:12px;color:var(--text-secondary,var(--text-muted))}
.sf-approvals [role=alert] {color:var(--danger)}
@container sf-approvals (min-width:660px) {
  .sf-approvals .sfa-mapping {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:12px 0}
  .sf-approvals .sfa-mapping>div {grid-template-columns:minmax(0,1fr);gap:4px;padding:0 16px}
  .sf-approvals .sfa-mapping>div+div {border-top:none;border-left:1px solid var(--border)}
  .sf-approvals .sfa-mapping dt {color:var(--text-muted);font-size:12px}
  .sf-approvals .sfa-mapping dd {gap:6px}
  .sf-approvals .sfa-mapping svg {color:var(--accent)}
}
@container sf-approvals (max-width:465px) {
  .sf-approvals .sfa-fields {grid-template-columns:minmax(0,1fr)}
  .sf-approvals .sfa-panel {padding:11px}
  .sf-approvals .sfa-event time {flex-basis:100%}
}
`;
