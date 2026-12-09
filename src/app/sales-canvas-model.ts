import type { CanvasCard, CanvasSize } from '@zana-ai/zcc-ui/cockpit-canvas';

export const canvasBlocks = {
  summary: { title: 'Sales summary', minWidth: 230, minHeight: 128 },
  opportunities: { title: 'Opportunities', minWidth: 250, minHeight: 230 },
  agenda: { title: 'Agenda', minWidth: 235, minHeight: 310 },
  closes: { title: 'Upcoming closes', minWidth: 225, minHeight: 125 },
} as const;
export type CanvasBlock = keyof typeof canvasBlocks;
const gap = 14;
const maxDimension = 2000;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const previousKey = (id: string, name: string) => `salesforce:sales-layout:v1:${id}:${name}`;

export function readPreviousLayout(viewId: string) {
  const values: Partial<Record<CanvasBlock | 'columns', number>> = {};
  for (const name of [...Object.keys(canvasBlocks) as CanvasBlock[], 'columns'] as const) {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(previousKey(viewId, name)) ?? 'null');
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) values[name] = raw;
    } catch { /* Each legacy value is independently optional. */ }
  }
  return values;
}

export function defaultCanvasCards(viewportWidth: number, size: CanvasSize, previous: ReturnType<typeof readPreviousLayout> = {}): CanvasCard[] {
  const width = clamp(viewportWidth - 24, 260, 1260);
  const height = (id: CanvasBlock, fallback: number) => clamp(previous[id] ?? fallback, canvasBlocks[id].minHeight, maxDimension);
  const summary = height('summary', size === 'wide' ? 169 : 150);
  const opportunities = height('opportunities', 390);
  const agenda = height('agenda', size === 'wide' ? 525 : 368);
  const closes = height('closes', 200);
  const belowSummary = summary + gap;
  if (size === 'narrow') return [
    { id: 'summary', x: 0, y: 0, width, height: summary },
    { id: 'agenda', x: 0, y: belowSummary, width, height: agenda },
    { id: 'opportunities', x: 0, y: belowSummary + agenda + gap, width, height: opportunities },
    { id: 'closes', x: 0, y: belowSummary + agenda + opportunities + 2 * gap, width, height: closes },
  ];
  const leftWidth = Math.round(clamp((width - gap) * ((previous.columns ?? 58) / 100), 280, width - gap - 260));
  return [
    { id: 'summary', x: 0, y: 0, width, height: summary },
    { id: 'opportunities', x: 0, y: belowSummary, width: leftWidth, height: opportunities },
    { id: 'agenda', x: leftWidth + gap, y: belowSummary, width: width - leftWidth - gap, height: agenda },
    { id: 'closes', x: 0, y: belowSummary + opportunities + gap, width: leftWidth, height: closes },
  ];
}
