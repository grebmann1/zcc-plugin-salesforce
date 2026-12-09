import { useState, type ReactNode } from 'react';
import { calendarAgendaPresentation } from '@zana-ai/zcc-ui/calendar-agenda';
import { CockpitCanvas, type CanvasSize } from '@zana-ai/zcc-ui/cockpit-canvas';
import { canvasBlocks, defaultCanvasCards, readPreviousLayout } from './sales-canvas-model.js';

export function SalesCockpitLayout({ viewId, summary, opportunities, closes, agenda }: {
  viewId: string;
  summary: ReactNode;
  opportunities: ReactNode;
  closes: ReactNode;
  agenda(compact: boolean): ReactNode;
}) {
  const [previous] = useState(() => readPreviousLayout(viewId));
  return <CockpitCanvas label="Sales canvas" className="sf-sales-cockpit"
    storageKey={'salesforce:sales-canvas:v1:' + viewId} defaultLayout={defaultCanvasCards}
    initialLayout={Object.keys(previous).length
      ? (width: number, size: CanvasSize) => defaultCanvasCards(width, size, previous)
      : undefined}
    cards={[
      { id: 'summary', ...canvasBlocks.summary, render: () => summary },
      { id: 'opportunities', ...canvasBlocks.opportunities, render: () => opportunities },
      { id: 'agenda', ...canvasBlocks.agenda, render: size => agenda(calendarAgendaPresentation(size) === 'list') },
      { id: 'closes', ...canvasBlocks.closes, hidden: !closes, render: () => closes },
    ]} />;
}
