export const SALES_MODE_STYLES = `
.sf-sales-mode, .sf-sales-sidebar {
  --sales-canvas: var(--bg-base);
  --sales-heading: var(--text-primary);
  --sales-action: #8abfff;
  --sales-border: var(--border);
  --sales-selected: #273f61;
  --sales-warn: #e9b364;
}
:root[data-theme="light"] :is(.sf-sales-mode, .sf-sales-sidebar) {
  --sales-action: #075cb9;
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
.sf-sales-pipeline, .sf-sales-pipeline > .sf-sales-content, .sf-sales-pipeline .sf-sales-list {
  display: flex;
  flex-direction: column;
}
.sf-sales-pipeline > .sf-sales-content {
  box-sizing: border-box;
  width: 100%;
  min-height: 0;
  flex: 1;
  margin: 0 auto;
}
.sf-sales-pipeline > .sf-sales-content > :not(.sf-sales-list) { flex-shrink: 0; }
.sf-sales-pipeline .sf-sales-list { min-height: 0; }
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
.sf-sales-content > .sf-sales-heading { padding:4px 0 12px; background:transparent; border:0; box-shadow:none; }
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
.sf-sales-mode .sf-picklist { width: auto; min-width: 0; max-width: min(100%, 24rem); }
.sf-sales-actions { min-width: 0; max-width: 100%; }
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
.sf-sales-search:focus-within { outline: 2px solid var(--sales-action); outline-offset: -2px; }
.sf-sales-search > input:focus { outline: none; }
.sf-sales-search svg { flex: none; }
.sf-sales-toolbar { padding: 11px 13px; }
.sf-sales-count { margin: 0; padding: 0 13px 8px; font-size: 12px; color: var(--text-muted); }
.sf-sales-table-wrap { overflow: auto; }
.sf-sales-table-wrap table { width: 100%; border-collapse: collapse; text-align: left; }
.sf-sales-table-wrap th, .sf-sales-table-wrap td { padding: 8px 11px; border-top: 1px solid var(--sales-border); }
.sf-sales-table-wrap th { background: var(--bg-elevated); font-size: 12px; color: var(--text-muted); }
.sf-sales-pipeline .sf-sales-table-wrap {
  min-height: 4rem;
  overscroll-behavior-y: contain;
  scroll-padding-top: 2.25rem;
  border-radius: 0 0 8px 8px;
}
.sf-sales-pipeline .sf-sales-table-wrap table { border-collapse: separate; border-spacing: 0; }
.sf-sales-pipeline .sf-sales-table-wrap th {
  position: sticky;
  top: 0;
  z-index: 1;
  white-space: nowrap;
  box-shadow: 0 1px 0 var(--sales-border);
}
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
.sf-sales-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
.sf-sales-metric { display:grid; grid-template-columns:1fr auto; align-items:center; gap:4px 8px; padding:13px 16px; text-align:left; font:inherit; cursor:pointer; color:var(--text-muted); }
.sf-sales-metric span { grid-column:1/-1; font-size:12px; font-weight:550; }
.sf-sales-metric strong { font-size:clamp(22px,3cqi,32px); line-height:1.2; letter-spacing:-.045em; font-variant-numeric:tabular-nums; color:var(--sales-heading); }
.sf-sales-metric:hover { border-color:var(--sales-action); }
.sf-sales-day-layout { display:grid; grid-template-columns:minmax(0,1.45fr) minmax(250px,1fr); gap:16px; align-items:start; margin-top:16px; }
.sf-cockpit-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:16px; }
.sf-cockpit-head h2 { font-size:17px; line-height:1.25; letter-spacing:-.025em; margin:0; }
.sf-cockpit-head p { font-size:12px; color:var(--text-muted); margin:4px 0 0; }
.sf-google-calendar-icon { display:inline-grid; place-items:center; border:2px solid #4285f4; border-bottom-color:#34a853; border-right-color:#fbbc04; border-radius:3px; margin-inline-end:6px; font:700 10px/1.3 system-ui; }
.sf-agenda-nav { display:flex; gap:2px; }
.sf-agenda-nav button { display:grid; place-items:center; padding:4px 6px; min-height:29px; min-width:28px; background:transparent; color:var(--text-secondary,var(--text-primary)); border:1px solid var(--sales-border); border-radius:6px; font:inherit; font-size:12px; cursor:pointer; }
.sf-agenda-nav button:hover, .sf-agenda-days button:hover, .sf-agenda-entry:hover, .sf-case-entry:hover { background:var(--bg-hover); }
.sf-agenda-days { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:3px; margin:0 14px 14px; }
.sf-agenda-days button { display:grid; justify-items:center; gap:2px; padding:6px 0 5px; font:inherit; color:var(--text-primary); background:transparent; border:1px solid transparent; border-radius:8px; cursor:pointer; }
.sf-agenda-days span { font-size:11px; color:var(--text-muted); }
.sf-agenda-days strong { font-size:17px; line-height:1.25; font-variant-numeric:tabular-nums; }
.sf-agenda-days i { width:4px; height:4px; border-radius:50%; }
.sf-agenda-days i[data-populated=true] { background:var(--sales-action); }
.sf-agenda-days button[aria-current=date] { border-color:var(--sales-border); }
.sf-agenda-days button[aria-pressed=true] { border-color:var(--sales-action); background:var(--sales-selected); }
.sf-agenda-reset { margin:0 16px 12px; }
.sf-agenda-group h3, .sf-case-group h2 { display:flex; align-items:baseline; gap:7px; border-block:1px solid var(--sales-border); padding:7px 16px; background:color-mix(in srgb,var(--bg-elevated) 60%,var(--bg-panel)); font-size:13px; margin:0; }
.sf-agenda-group h3 span, .sf-case-group h2 span { color:var(--text-muted); font-size:11px; font-weight:500; }
.sf-agenda-entry, .sf-case-entry { display:flex; align-items:center; gap:10px; width:100%; box-sizing:border-box; min-width:0; padding:12px 16px; border:0; background:transparent; text-align:left; color:var(--text-primary); font:inherit; text-decoration:none; cursor:pointer; }
.sf-agenda-entry+.sf-agenda-entry,.sf-case-group li+li { border-top:1px solid var(--sales-border); }
.sf-agenda-time { min-width:4.3em; color:var(--sales-action); font-size:12px; font-weight:600; font-variant-numeric:tabular-nums; }
.sf-agenda-subject, .sf-case-copy { flex:1; min-width:0; overflow-wrap:anywhere; }
.sf-agenda-subject small, .sf-case-copy small { display:block; color:var(--text-muted); font-size:12px; margin-top:3px; }
.sf-agenda-entry>svg, .sf-case-entry>svg { color:var(--text-muted); flex:none; }
.sf-agenda-empty { display:grid; justify-items:center; gap:5px; text-align:center; border-top:1px solid var(--sales-border); padding:22px 14px 26px; color:var(--text-muted); }
.sf-agenda-empty svg { color:var(--sales-action); margin-bottom:4px; }
.sf-agenda-empty strong { color:var(--text-primary); font-size:14px; }
.sf-agenda-empty span { font-size:12px; }
.sf-case-group ul { list-style:none; margin:0; padding:0; }
.sf-case-symbol { width:30px; height:30px; display:grid; place-items:center; flex:none; border-radius:8px; color:var(--text-muted); background:var(--bg-elevated); }
.sf-case-symbol[data-escalated=true] { color:var(--sales-warn); background:color-mix(in srgb,var(--sales-warn) 13%,transparent); }
.sf-case-traits { display:flex; align-items:center; gap:9px; flex-wrap:wrap; color:var(--text-muted); font-size:12px; overflow-wrap:anywhere; }
.sf-sales-mode :is(button,a,.sf-sales-table-wrap):focus-visible { outline:2px solid var(--sales-action); outline-offset:-2px; }
@container (max-width:780px) { .sf-sales-day-layout { grid-template-columns:minmax(0,1fr); } }
@container (max-width:530px) {
  .sf-sales-metrics { gap:5px; }
  .sf-sales-metric { padding:9px; }
  .sf-case-entry { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:3px 9px; }
  .sf-case-symbol { grid-row:1/3; }
  .sf-case-traits { grid-column:2; }
  .sf-case-entry>svg { grid-area:1/3/3/4; }
  .sf-agenda-days { margin-inline:5px; }
}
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
.sf-sales-tree .nav-item-label { white-space: normal; overflow-wrap: anywhere; }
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
