export const SALES_MODE_STYLES = `
.sf-sales-mode, .sf-sales-sidebar {
  --sales-canvas: #172539;
  --sales-heading: #eaf2ff;
  --sales-action: #8abfff;
  --sales-border: #3c506b;
  --sales-selected: #273f61;
  --sales-warn: #e9b364;
}
:root[data-theme="light"] :is(.sf-sales-mode, .sf-sales-sidebar) {
  --sales-canvas: #edf4fc;
  --sales-heading: #14284b;
  --sales-action: #075cb9;
  --sales-border: #d4e0ef;
  --sales-selected: #e7f1ff;
  --sales-warn: #864414;
}
.app-shell:has(.sf-sales-sidebar) .titlebar { box-shadow: inset 0 -2px 0 #1675d5; }
.sf-sales-mode {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--sales-canvas);
  color: var(--text-primary);
  container-type: inline-size;
}
.sf-sales-content { max-width: 1250px; margin: auto; padding: clamp(13px, 3vw, 30px); }
.sf-sales-card, .sf-sales-heading {
  min-width: 0;
  border: 1px solid var(--sales-border);
  border-radius: 9px;
  background: var(--bg-panel);
  box-shadow: 0 1px 2px #14284b12;
}
.sf-sales-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px;
  margin-bottom: 15px;
  flex-wrap: wrap;
}
.sf-sales-heading-copy { flex: 1 1 160px; min-width: 0; overflow-wrap: anywhere; }
.sf-sales-heading h1 {
  color: var(--sales-heading);
  font-size: clamp(19px, 2.5vw, 27px);
  line-height: 1.2;
  letter-spacing: -.02em;
  margin: 0;
}
.sf-sales-heading p { margin: 3px 0 0; color: var(--text-muted); }
.sf-sales-icon {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 8px;
  background: #1675d5;
  color: white;
}
.sf-sales-icon[data-tone="violet"] { background: #754dae; }
.sf-sales-icon[data-tone="teal"] { background: #277982; }
.sf-sales-actions, .sf-sales-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.sf-sales-mode .sf-picklist { width: auto; max-width: min(100%, 24rem); }
.sf-sales-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 29px;
  padding: 4px 8px;
  border: 1px solid var(--sales-border);
  border-radius: 6px;
  background: var(--bg-panel);
  color: var(--sales-action);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
}
.sf-sales-button:hover, .sf-sales-row:hover { background: var(--sales-selected); }
.sf-sales-button:disabled { opacity: .6; cursor: default; }
.sf-sales-button.primary { background: #0866ce; color: white; border-color: #0866ce; }
.sf-sales-button.primary:hover { background: #0757ae; }
.sf-sales-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--sales-action);
  background: none;
  padding: 0;
  border: 0;
  text-align: left;
  font: inherit;
  font-weight: 640;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.sf-sales-link:hover { text-decoration: underline; }
.sf-sales-search {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 5px 7px;
  border: 1px solid var(--sales-border);
  border-radius: 6px;
  background: var(--bg-input);
  color: var(--text-muted);
}
.sf-sales-search input {
  border: 0;
  background: none;
  color: var(--text-primary);
  min-width: 0;
  width: 100%;
  font: inherit;
}
.sf-sales-search:focus-within { outline: 2px solid var(--sales-action); outline-offset: 1px; }
.sf-sales-search svg { flex: none; }
.sf-sales-toolbar { padding: 11px 13px; }
.sf-sales-count { margin: 0; padding: 0 13px 8px; font-size: 12px; color: var(--text-muted); }
.sf-sales-table-wrap { overflow: auto; }
.sf-sales-table-wrap table { width: 100%; border-collapse: collapse; text-align: left; }
.sf-sales-table-wrap th, .sf-sales-table-wrap td { padding: 8px 11px; border-top: 1px solid var(--sales-border); }
.sf-sales-table-wrap th { background: var(--bg-elevated); font-size: 12px; color: var(--text-muted); }
.sf-sales-table-wrap td:not(:first-child) { white-space: nowrap; }
.sf-sales-table-wrap small, .sf-sales-row small { display: block; color: var(--text-muted); margin-top: 2px; }
.sf-sales-table-wrap tr:hover td { background: var(--bg-base); }
.sf-sales-stage {
  display: inline-block;
  width: fit-content;
  padding: 2px 7px;
  border-radius: 10px;
  border: 1px solid var(--sales-border);
  background: var(--sales-selected);
  color: var(--sales-action);
  font-size: 11px;
  font-weight: 650;
}
.sf-sales-warn { color: var(--sales-warn); }
.sf-sales-empty, .sf-sales-error { margin: 0; padding: 13px; color: var(--text-muted); }
.sf-sales-error { color: var(--danger); }
.sf-sales-muted { color: var(--text-muted); }
.sf-sales-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
.sf-sales-metric {
  min-width: 0;
  padding: 9px 12px;
  border-top: 2px solid #1675d5;
  display: grid;
  gap: 3px;
  color: var(--text-muted);
  cursor: pointer;
  text-align: left;
  font: inherit;
}
.sf-sales-metric:hover { background: var(--sales-selected); }
.sf-sales-metric strong { font-size: 20px; color: var(--sales-heading); }
.sf-sales-metric:not(:first-child) { border-top-color: var(--sales-warn); }
.sf-sales-section { margin-top: 15px; min-width: 0; }
.sf-sales-section h2 { margin: 0; padding: 11px 12px 8px; font-size: 14px; }
.sf-sales-section:not(.sf-sales-card) h2 { padding-left: 0; }
.sf-sales-section-head { display: flex; align-items: center; justify-content: space-between; padding-right: 12px; }
.sf-sales-row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 11px;
  border: 0;
  border-top: 1px solid var(--sales-border);
  background: none;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  font: inherit;
}
.sf-sales-row > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.sf-sales-row > svg { flex: none; }
.sf-sales-record { display: grid; grid-template-columns: minmax(0, 1fr) minmax(168px, 25%); gap: 12px; }
.sf-sales-record:not(:has(> aside)) { grid-template-columns: minmax(0, 1fr); }
.sf-support-description { margin: 0; padding: 3px 13px 13px; white-space: pre-wrap; overflow-wrap: anywhere; }
.sf-support-article { text-decoration: none; }
.sf-sales-record-main { min-width: 0; }
.sf-sales-highlights .sf-sales-heading { border: 0; margin: 0; box-shadow: none; }
.sf-sales-breadcrumb { padding: 9px 13px 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sf-sales-facts, .sf-sales-brief { display: grid; gap: 8px; margin: 0; padding: 10px 13px; }
.sf-sales-facts { grid-template-columns: repeat(3, minmax(0, 1fr)); background: var(--bg-elevated); border-top: 1px solid var(--sales-border); border-radius: 0 0 8px 8px; }
.sf-sales-brief { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.sf-sales-mode dt { color: var(--text-muted); font-size: 11px; }
.sf-sales-mode dd { margin: 3px 0 0; overflow-wrap: anywhere; }
.sf-sales-context { margin: 0; align-self: start; padding: 11px; }
.sf-sales-context h2 { padding: 0 0 10px; }
.sf-sales-context p { margin: 4px 0; }
.sf-sales-context dl { display: grid; gap: 8px; }
.sf-sales-context a { max-width: 100%; }
.sf-sales-sidebar .nav-item { width: 100%; }
.sf-sales-sidebar .nav-item.active { color: var(--sales-action); background: var(--sales-selected); box-shadow: inset 3px 0 0 #1675d5; }
.sf-sales-tree { margin: 13px 0 0; border-top: 1px solid var(--sales-border); padding-top: 6px; }
.sf-sales-tree h2 { margin: 5px 0; font-size: 12px; color: var(--text-muted); }
.sf-sales-tree-row { display: flex; align-items: center; gap: 3px; }
.sf-sales-tree-row .nav-item, .sf-sales-tree-deals .nav-item { min-width: 0; gap: 5px; }
.sf-sales-tree-row .nav-item svg, .sf-sales-tree-deals .nav-item svg { flex: none; }
.sf-sales-tree-deals { margin-left: 16px; padding-left: 3px; border-left: 1px solid var(--sales-border); }
.sf-sales-disclosure {
  display: inline-flex;
  color: var(--text-muted);
  background: none;
  border: 0;
  cursor: pointer;
  padding: 4px 2px;
}
@container (max-width: 700px) {
  .sf-sales-highlights .sf-sales-heading { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; }
  .sf-sales-highlights .sf-sales-heading h1 { font-size: 21px; }
  .sf-sales-highlights .sf-sales-actions { grid-column: 1 / -1; }
}
@container (max-width: 650px) {
  .sf-sales-record { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 390px) {
  .sf-sales-table-wrap td, .sf-sales-table-wrap th { padding-inline: 6px; }
  .sf-sales-metric { padding: 6px; }
}
`;
