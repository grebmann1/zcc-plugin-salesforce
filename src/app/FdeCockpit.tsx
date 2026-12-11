import type { ReactNode } from 'react';
import { CockpitCanvas, createCockpitLayout } from '@zana-ai/zcc-ui/cockpit-canvas';
import { calendarAgendaPresentation } from '@zana-ai/zcc-ui/calendar-agenda';
import { GoogleCalendarAgenda } from './GoogleCalendarAgenda.js';
import { SALES_MODE_STYLES } from './sales-mode-styles.js';

const projectLayout = createCockpitLayout({
  summary: { id: 'summary', height: 235, narrowHeight: 250 },
  main: [{ id: 'tools', height: 176 }, { id: 'activity', height: 270 }],
  side: [{ id: 'agenda', height: 525, narrowHeight: 368 }],
});

export function FdeCockpit({ layoutKey, summary, tools, toolsTitle = 'Tools', activity, activityTitle = 'Project activity' }: {
  layoutKey: string;
  summary: ReactNode;
  tools: ReactNode;
  toolsTitle?: string;
  activity?: ReactNode;
  activityTitle?: string;
}) {
  return <div className="sf-sales-mode sf-sales-today">
    <style>{SALES_MODE_STYLES}</style>
    <CockpitCanvas label="Salesforce FDE canvas" className="sf-sales-cockpit"
      storageKey={layoutKey} defaultLayout={projectLayout} cards={[
        { id: 'summary', title: 'Project summary', minWidth: 250, minHeight: 155,
          render: () => <section className="sf-sales-card sf-fde-summary sf-content zcc-cockpit-panel">{summary}</section> },
        { id: 'tools', title: toolsTitle, minWidth: 240, minHeight: 140,
          render: () => <section className="sf-sales-card sf-fde-tools sf-overview sf-content zcc-cockpit-panel">{tools}</section> },
        { id: 'agenda', title: 'Agenda', minWidth: 235, minHeight: 310,
          render: size => <GoogleCalendarAgenda compact={calendarAgendaPresentation(size) === 'list'} /> },
        { id: 'activity', title: activityTitle, minWidth: 245, minHeight: 185, hidden: !activity,
          render: () => <section className="sf-sales-card sf-fde-activity zcc-cockpit-panel">{activity}</section> },
      ]} />
  </div>;
}
