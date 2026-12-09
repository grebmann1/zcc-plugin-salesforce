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
.sf-cockpit-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:16px; }
.sf-cockpit-head h2 { font-size:17px; line-height:1.25; letter-spacing:-.025em; margin:0; }
.sf-cockpit-head p { font-size:12px; color:var(--text-muted); margin:4px 0 0; }
.sf-case-entry:hover { background:var(--bg-hover); }
.sf-case-group h2 { display:flex; align-items:baseline; gap:7px; border-block:1px solid var(--sales-border); padding:7px 16px; background:color-mix(in srgb,var(--bg-elevated) 60%,var(--bg-panel)); font-size:13px; margin:0; }
.sf-case-group h2 span { color:var(--text-muted); font-size:11px; font-weight:500; }
.sf-case-entry { display:flex; align-items:center; gap:10px; width:100%; box-sizing:border-box; min-width:0; padding:12px 16px; border:0; background:transparent; text-align:left; color:var(--text-primary); font:inherit; text-decoration:none; cursor:pointer; }
.sf-case-group li+li { border-top:1px solid var(--sales-border); }
.sf-case-copy { flex:1; min-width:0; overflow-wrap:anywhere; }
.sf-case-copy small { display:block; color:var(--text-muted); font-size:12px; margin-top:3px; }
.sf-case-entry>svg { color:var(--text-muted); flex:none; }
.sf-case-group ul { list-style:none; margin:0; padding:0; }
.sf-case-symbol { width:30px; height:30px; display:grid; place-items:center; flex:none; border-radius:8px; color:var(--text-muted); background:var(--bg-elevated); }
.sf-case-symbol[data-escalated=true] { color:var(--sales-warn); background:color-mix(in srgb,var(--sales-warn) 13%,transparent); }
.sf-case-traits { display:flex; align-items:center; gap:9px; flex-wrap:wrap; color:var(--text-muted); font-size:12px; overflow-wrap:anywhere; }
.sf-sales-mode :is(button,a,.sf-sales-table-wrap):focus-visible { outline:2px solid var(--sales-action); outline-offset:-2px; }
@container (max-width:530px) {
  .sf-case-entry { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:3px 9px; }
  .sf-case-symbol { grid-row:1/3; }
  .sf-case-traits { grid-column:2; }
  .sf-case-entry>svg { grid-area:1/3/3/4; }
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
}

.sf-sales-cockpit .sf-sales-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(215px, 34%);
  align-items: center;
  gap: 24px;
  min-height: 224px;
  padding: clamp(23px, 3.5cqi, 41px);
  border: 1px solid #59467d;
  border-radius: 21px;
  background: radial-gradient(110% 145% at 100% 0%, #503986 0%, #2e2452 40%, #18162c 84%);
  color: #fcfaff;
  box-shadow: 0 14px 38px #2b1d4f25;
}
.sf-sales-hero-art {
  position: absolute;
  inset: 0;
  overflow: clip;
  pointer-events: none;
  z-index: -1;
}
.sf-sales-hero-art::before, .sf-sales-hero-art::after, .sf-sales-hero-trace {
  position: absolute;
  pointer-events: none;
}
.sf-sales-hero-art::before {
  content: '';
  inset: 0;
  background: linear-gradient(#dacefc1b 1px, transparent 1px), linear-gradient(90deg, #dacefc1b 1px, transparent 1px);
  background-size: 31px 31px;
  mask-image: linear-gradient(90deg, transparent, #000 48%);
}
.sf-sales-hero-art::after {
  content: '';
  inset: -42% -12% -42% 36%;
  background: radial-gradient(ellipse at 62% 47%, #baa6fd61, #7555d839 30%, transparent 63%);
  animation: sf-sales-hero-drift 17s ease-in-out infinite alternate;
}
.sf-sales-hero-trace {
  right: 4%;
  top: 31px;
  width: clamp(125px, 22%, 235px);
  height: 1px;
  background: linear-gradient(90deg, transparent, #aa8cff, #eadfff);
  filter: drop-shadow(0 0 5px #a084ef);
  animation: sf-sales-hero-trace 13s ease-in-out -2s infinite;
}
@keyframes sf-sales-hero-drift { to { transform: translate(12%, 10%) scale(1.18); } }
@keyframes sf-sales-hero-trace {
  0% { transform: translateX(-125%); opacity: 0; }
  15%, 52% { opacity: .7; }
  70%, 100% { transform: translateX(120%); opacity: 0; }
}
.sf-sales-hero-main p, .sf-sales-hero-summary p { margin: 0; color: #dfd2fa; font-size: 12px; font-weight: 620; overflow-wrap: anywhere; }
.sf-sales-hero-main p::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-inline-end: 7px; border-radius: 50%; background: #bfabff; box-shadow: 0 0 9px #bc9cffab; vertical-align: 2px; }
.sf-sales-hero h1 { margin: 13px 0 17px; font-size: clamp(37px, 5cqi, 59px); letter-spacing: -.06em; line-height: .98; color: inherit; }
.sf-sales-cockpit .sf-sales-hero-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 660;
  color: #32234e;
  background: #f6f0ff;
  border: 1px solid #eadcfe;
  border-radius: 9px;
  cursor: pointer;
  transition: transform .18s, background .18s;
}
.sf-sales-cockpit .sf-sales-hero-primary:hover { transform: translateY(-2px); background: #fff; }
.sf-sales-hero-summary { min-width: 0; padding: 15px; border: 1px solid #e1d2ff45; border-radius: 13px; background: linear-gradient(145deg, #6a53936e, #231d45a6); }
.sf-sales-hero-summary > strong { display: block; margin-block-start: 7px; font-size: clamp(29px, 4cqi, 39px); font-weight: 710; letter-spacing: -.04em; }
.sf-sales-hero-progress { height: 7px; margin-top: 8px; overflow: hidden; border-radius: 6px; background: #110c3291; }
.sf-sales-hero-progress span { height: 100%; display: block; background: linear-gradient(90deg, #a786f9, #e0c3ff); border-radius: inherit; transform-origin: left; animation: sf-sales-progress .95s 110ms cubic-bezier(.18,.72,.15,1) both; }
@keyframes sf-sales-progress { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.sf-sales-hero-metrics { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 11px; }
.sf-sales-hero-metrics button { border: 1px solid #e1d2ff45; border-radius: 6px; padding: 4px 6px; background: transparent; color: #f8f0ff; font: inherit; font-size: 11px; cursor: pointer; }
.sf-sales-hero-metrics button:hover { background: #ead9ff25; }
.sf-sales-today { display: flex; flex-direction: column; overflow: hidden; }
.sf-sales-today > .sf-sales-content {
  display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; width: 100%; max-width: none;
  box-sizing: border-box; padding: 0;
}
.sf-sales-today > .sf-sales-content > .sf-sales-muted { margin-inline: 8px; }
.sf-sales-cockpit { --cockpit-selected: var(--sales-selected); --cockpit-accent: var(--sales-action); }
.sf-sales-cockpit .sf-fde-summary,
.sf-sales-cockpit .sf-fde-tools,
.sf-sales-cockpit .sf-fde-activity { border-radius: 16px; }
.sf-sales-cockpit :is(.sf-fde-summary, .sf-fde-tools) { padding: 16px; }
.sf-sales-cockpit .sf-fde-summary .sf-summary { margin: 8px 0; }
.sf-sales-cockpit .sf-fde-tools .sf-tasks { gap: 8px; margin-top: 10px; }
.sf-sales-cockpit .sf-fde-summary > .sf-hub-studio { margin: 0; min-height: 100%; }
.sf-sales-cockpit .sf-fde-activity > .sf-activity { min-height: 0; }
@container cockpit-card (max-width: 440px) {
  .sf-sales-cockpit .sf-fde-tools .sf-tasks,
  .sf-sales-cockpit .sf-fde-tools .sf-hub-tiles { grid-template-columns: minmax(0, 1fr); }
}
.sf-sales-cockpit .sf-fde-summary:has(.sf-fde-delivery-hero) { padding: 0; border: 0; }
.sf-sales-cockpit .sf-fde-delivery-hero {
  height: 100%;
  overflow: auto;
  background: radial-gradient(ellipse at 95% 0, #246261, #15393e 55%, #102329);
}
.sf-fde-delivery-hero h1 { overflow-wrap: anywhere; }
.sf-fde-project-meta { min-width: 0; display: grid; gap: 10px; padding: 12px; border: 1px solid #d0fff047; border-radius: 12px; background: #10292b9c; }
.sf-fde-project-meta :is(.sf-muted, small) { color: #c6e4df; }
.sf-fde-project-meta .sf-hub-project { flex-wrap: wrap; margin: 0; }
.sf-fde-project-meta .sf-picklist { color: var(--text-primary); }
.sf-fde-target { display: flex; flex-wrap: wrap; gap: 7px; align-items: end; justify-content: space-between; min-width: 0; }
.sf-fde-target div { min-width: 0; overflow-wrap: anywhere; }
.sf-fde-target small { display: block; }
.sf-fde-tools:has(.sf-fde-feed), .sf-fde-tools:has(.sf-cockpit-head) { padding: 0; }
.sf-fde-feed { padding: 0; margin: 0; list-style: none; }
.sf-fde-feed li { border-top: 1px solid var(--sales-border); }
.sf-fde-feed-row { display: flex; text-align: start; align-items: center; gap: 9px; width: 100%; min-width: 0; border: 0; background: transparent; color: var(--text-primary); padding: 9px 14px; cursor: pointer; }
.sf-fde-feed-row:hover { background: var(--bg-hover); }
.sf-fde-feed-row > span:first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.sf-fde-feed-row small { display: block; color: var(--text-muted); }
.sf-fde-feed-row svg { flex: none; }
.sf-fde-result-state { flex-shrink: 0; border-radius: 6px; padding: 2px 6px; background: var(--sales-selected); font-size: 11px; }
.sf-fde-result-state:is([data-state="failed"], [data-state="interrupted"]) { color: var(--sales-warn); background: color-mix(in srgb, var(--sales-warn) 12%, var(--bg-panel)); }
.sf-fde-dialog { width: min(660px, calc(100vw - 24px)); max-height: calc(100dvh - 30px); overflow: auto; padding: 12px; background: var(--bg-panel); color: var(--text-primary); border: 1px solid var(--border); border-radius: 12px; }
.sf-fde-dialog::backdrop { background: #14203375; }
.sf-fde-dialog > header { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4px 8px; }
.sf-fde-dialog > header h2 { margin: 0; font-size: 17px; }
.sf-fde-dialog .sf-content { padding: 10px 8px; }
.sf-fde-dialog .sf-workbench-org { display: flex; justify-content: flex-start; padding: 8px; }
@container cockpit-card (max-width: 480px) {
  .sf-sales-cockpit .zcc-canvas-body .sf-fde-delivery-hero { grid-template-columns: minmax(0, 1fr); padding: 12px; gap: 8px; }
  .sf-fde-project-meta { gap: 6px; padding: 8px; }
}
.sf-support-queue { display: flex; flex-direction: column; background: var(--bg-panel); border-radius: 16px; }
.sf-sales-cockpit .sf-support-queue > .sf-sales-list { display: flex; flex: 1; min-height: 0; flex-direction: column; border: 0; border-radius: 0; box-shadow: none; }
.sf-support-queue .sf-sales-list > :not(.sf-sales-cockpit-rows) { flex-shrink: 0; }
.sf-sales-cockpit .sf-support-hero { background: radial-gradient(ellipse at 95% 0, #286672, #102b36 57%, #101d2a); }
.sf-support-hero .sf-sales-hero-summary { background: #113d48a6; }
.sf-support-hero .sf-sales-hero-main h1 { overflow-wrap: anywhere; }
.sf-sales-cockpit .zcc-canvas-body .sf-support-hero { overflow: auto; }
@container cockpit-card (max-width: 395px) {
  .sf-sales-cockpit .zcc-canvas-body .sf-support-hero { grid-template-columns: minmax(0, 1fr); }
}
.sf-sales-cockpit .zcc-canvas-body > .sf-sales-card { display: flex; flex-direction: column; }
.sf-sales-cockpit .zcc-canvas-body > .sf-sales-card > * { flex-shrink: 0; }
.sf-sales-cockpit .sf-sales-card > .sf-sales-cockpit-rows {
  flex: 1 1 0; min-height: 44px; overflow: auto; scrollbar-width: thin; overscroll-behavior: contain;
}
.sf-sales-cockpit .zcc-canvas-body .sf-sales-hero { min-height: 0; align-items: safe center; padding: clamp(12px, 3.3cqi, 30px); }
.sf-sales-cockpit .zcc-canvas-body .sf-sales-hero h1 { margin: 7px 0 10px; font-size: clamp(29px, 5.4cqi, 47px); }
.sf-sales-cockpit .sf-sales-card { border-radius: 16px; }
.sf-sales-queue { animation: sf-sales-card-in .46s both; }
@keyframes sf-sales-card-in { from { transform: translateY(9px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
.sf-sales-cockpit-filters, .sf-sales-cockpit-actions { padding: 0 14px 10px; }
.sf-sales-cockpit-filters { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.sf-sales-cockpit-filters [role="group"] { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; background: var(--bg-base); border: 1px solid var(--sales-border); border-radius: 8px; }
.sf-sales-cockpit-filters button { border: 0; background: transparent; border-radius: 6px; padding: 5px 8px; cursor: pointer; color: var(--text-muted); font: inherit; font-size: 12px; }
.sf-sales-cockpit-filters button[aria-pressed="true"] { background: var(--bg-panel); color: var(--text-primary); box-shadow: 0 1px 4px #14284b25; }
.sf-sales-cockpit .sf-sales-cockpit-actions { justify-content: flex-start; }
.sf-sales-cockpit .sf-sales-cockpit-row { grid-template-columns: minmax(0, 1fr) auto 14px; padding-inline: 14px; }
.sf-sales-cockpit-row small { overflow-wrap: anywhere; }
.sf-sales-cockpit-more { padding: 12px 14px; border-top: 1px solid var(--sales-border); }
.sf-sales-closes .sf-cockpit-head { padding-block: 13px; }
.sf-sales-closes .sf-cockpit-head p { margin: 0; }
.sf-sales-closes .sf-sales-close-row { grid-template-columns: minmax(44px, max-content) minmax(0, 1fr) 14px; padding: 8px 14px; }
.sf-sales-close-row time { color: var(--text-muted); font-size: 12px; font-weight: 600; }
.sf-sales-close-row b, .sf-sales-close-row small { overflow-wrap: anywhere; }
@container cockpit-card (max-width: 395px) {
  .sf-sales-cockpit .zcc-canvas-body .sf-sales-hero {
    grid-template-columns: minmax(0, 1fr) minmax(78px, .9fr); gap: 9px; padding: 9px 10px;
  }
  .sf-sales-hero-main p, .sf-sales-hero-summary p { font-size: 10px; }
  .sf-sales-hero-summary { padding: 7px; }
  .sf-sales-hero-summary > strong { font-size: 22px; margin-top: 2px; }
  .sf-sales-hero-metrics { gap: 3px; margin-top: 6px; }
  .sf-sales-hero-metrics button { font-size: 9px; padding: 2px 3px; }
  .sf-sales-cockpit .sf-sales-hero-primary { padding: 4px 6px; font-size: 10px; }
  .sf-sales-cockpit .sf-sales-cockpit-filters { display: grid; padding: 0 8px 6px; gap: 5px; }
  .sf-sales-cockpit-filters [role="group"] { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .sf-sales-cockpit-filters button { padding: 4px 3px; font-size: 11px; overflow-wrap: anywhere; }
  .sf-sales-cockpit-filters .sf-sales-search { width: auto; }
  .sf-sales-cockpit .sf-sales-cockpit-actions { padding: 0 8px 6px; gap: 4px; }
  .sf-sales-cockpit .sf-sales-cockpit-row { grid-template-columns: minmax(0, 1fr) 14px; gap: 2px 6px; padding-inline: 8px; }
  .sf-sales-cockpit-row > small { grid-row: 2; grid-column: 1; }
  .sf-sales-cockpit-row > svg { grid-area: 1 / 2 / 3 / 3; }
  .sf-sales-cockpit .zcc-canvas .sf-cockpit-head { padding: 9px 8px; }
  .sf-sales-cockpit .zcc-canvas .sf-sales-cockpit-more { padding: 6px 8px; }
}
@container cockpit-card (max-height: 175px) {
  .sf-sales-cockpit .zcc-canvas-body .sf-sales-hero { padding-block: 8px; gap: 10px; }
  .sf-sales-cockpit .zcc-canvas-body .sf-sales-hero h1 { margin: 4px 0 6px; font-size: clamp(25px, 5cqi, 39px); }
  .sf-sales-hero-summary { padding-block: 6px; }
  .sf-sales-hero-metrics { margin-top: 5px; }
}
@container cockpit-card (max-height: 260px) {
  .sf-sales-queue > .sf-cockpit-head { padding-block: 7px; }
  .sf-sales-queue > .sf-cockpit-head p { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .sf-sales-cockpit .sf-sales-cockpit-row { padding-block: 4px; }
}
@media (prefers-reduced-motion: reduce) {
  .sf-sales-cockpit *, .sf-sales-cockpit *::before, .sf-sales-cockpit *::after { animation: none !important; transition: none !important; }
  .sf-sales-hero-trace { display: none; }
}
`;
