// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SalesCockpitLayout } from './SalesCockpitLayout.js';
const props = {
  viewId: 'sales-view',
  summary: <h1>Sales</h1>,
  opportunities: <p>Opportunities</p>,
  closes: <p>Close dates</p>,
  agenda: (compact: boolean) => <p>{compact ? 'Meeting list' : 'Timeline'}</p>,
};
let width = 1060;
const button = (name: string) => screen.getByRole('button', { name, exact: true });
const region = () => screen.getByRole('region', { name: 'Sales canvas' });
const card = (id: string) => region().querySelector<HTMLDivElement>(`[data-block="${id}"]`)!;
const camera = () => region().querySelector<HTMLDivElement>('.zcc-canvas-plane')!.style.transform;

beforeEach(() => {
  width = 1060;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width, 830));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

it('moves and resizes by exact deltas, preserves neighbors and lets a card overlap', () => {
  render(<SalesCockpitLayout {...props} />);
  expect(screen.queryByRole('button', { name: 'Move Agenda' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Resize from left Agenda' })).toBeNull();
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Hand tool'));
  const before = card('opportunities').style.transform;
  const move = button('Move Agenda');
  const original = card('agenda').style.transform;
  fireEvent.pointerDown(move, { clientX: 320, clientY: 200, pointerId: 1, button: 0 });
  fireEvent.pointerMove(move, { clientX: 121, clientY: 239, pointerId: 1 });
  expect(card('agenda').dataset.active).toBe('true');
  fireEvent.pointerUp(move, { pointerId: 1 });
  expect(card('agenda').style.transform).not.toBe(original);
  expect(card('opportunities').style.transform).toBe(before);
  expect(Number(card('agenda').style.zIndex)).toBeGreaterThan(Number(card('opportunities').style.zIndex));
  fireEvent.click(button('Undo'));
  expect(card('agenda').style.transform).toBe(original);

  const resize = button('Resize from left Agenda');
  const startWidth = parseFloat(card('agenda').style.width);
  fireEvent.pointerDown(resize, { clientX: 440, clientY: 460, pointerId: 2, button: 0 });
  fireEvent.pointerMove(resize, { clientX: 478, clientY: 483, pointerId: 2 });
  expect(parseFloat(card('agenda').style.width)).toBe(startWidth - 38);
  fireEvent.keyDown(region(), { key: 'Escape' });
  expect(parseFloat(card('agenda').style.width)).toBe(startWidth);
});

it('persists a View’s card geometry and camera independently at narrow widths', () => {
  localStorage.setItem('salesforce:sales-layout:v1:sales-view:agenda', '611');
  localStorage.setItem('salesforce:sales-layout:v1:sales-view:columns', '54');
  const wide = render(<SalesCockpitLayout {...props} />);
  expect(card('agenda').style.height).toBe('611px');
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Hand tool'));
  fireEvent.click(button('Move Agenda'));
  const dialog = screen.getByRole('dialog', { name: 'Arrange Agenda' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send to back' }));
  expect(card('agenda').style.zIndex).toBe('1');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Bring to front' }));
  expect(card('agenda').style.zIndex).toBe('4');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  fireEvent.click(button('Resize Agenda'));
  const resizeDialog = screen.getByRole('dialog', { name: 'Arrange Agenda' });
  fireEvent.click(within(resizeDialog).getByRole('button', { name: 'Taller' }));
  fireEvent.click(within(resizeDialog).getByRole('button', { name: 'Done' }));
  fireEvent.click(button('Zoom in'));
  const saved = camera();
  expect(saved).toContain('scale(1.2)');
  wide.unmount();

  width = 340;
  const narrow = render(<SalesCockpitLayout {...props} />);
  expect(screen.getByText('Meeting list')).toBeTruthy();
  expect(camera()).toContain('scale(1)');
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Zoom out'));
  narrow.unmount();

  width = 1060;
  const reopened = render(<SalesCockpitLayout {...props} />);
  expect(camera()).toBe(saved);
  expect(card('agenda').style.height).toBe('627px');
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Reset layout'));
  expect(card('agenda').style.height).toBe('525px');
  fireEvent.click(button('Fit visible cards'));
  expect(camera()).not.toBe(saved);
  reopened.unmount();

  render(<SalesCockpitLayout {...props} viewId="copied-sales" />);
  expect(camera()).toContain('scale(1)');
  expect(card('agenda').style.height).toBe('525px');
});

it.each([['Select tool', 'metaKey'], ['Hand tool', 'ctrlKey']])('pans over a card in %s with %s held', (tool, modifier) => {
  const open = vi.fn();
  render(<SalesCockpitLayout {...props} summary={<button type="button" onClick={open}>Open pipeline</button>} />);
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button(tool));
  const surface = button('Open pipeline');
  const before = camera();
  fireEvent.click(surface);
  expect(open).toHaveBeenCalledTimes(1);
  const start = { clientX: 100, clientY: 100, pointerId: 1, button: 0 };
  const end = { clientX: 130, clientY: 150, pointerId: 1 };
  fireEvent.pointerDown(surface, start);
  fireEvent.pointerMove(surface, end);
  fireEvent.pointerUp(surface, end);
  expect(camera()).toBe(before);
  fireEvent.pointerDown(surface, { ...start, [modifier]: true });
  if (modifier === 'ctrlKey') expect(fireEvent.contextMenu(surface, { ctrlKey: true })).toBe(false);
  fireEvent.pointerMove(surface, end);
  fireEvent.pointerUp(surface, end);
  fireEvent.click(surface);
  expect(open).toHaveBeenCalledTimes(1);
  expect(camera()).toContain('translate(38px, 58px)');
  const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200, clientX: 80, clientY: 90 });
  Object.defineProperty(wheel, 'ctrlKey', { value: true });
  fireEvent(surface, wheel);
  expect(camera()).toContain('scale(1.49');
});

it('keeps wheel scrolling inside cards in either mode and leaves Fit on a modified drag', () => {
  render(<SalesCockpitLayout {...props} opportunities={<div data-testid="scroller" style={{ overflowY: 'auto' }} />} />);
  const scroller = screen.getByTestId('scroller');
  Object.defineProperties(scroller, { scrollHeight: { value: 300 }, clientHeight: { value: 120 } });
  scroller.scrollTop = 40;
  const before = camera();
  fireEvent.wheel(scroller, { deltaY: 45 });
  expect(camera()).toBe(before);
  scroller.scrollTop = 180;
  fireEvent.wheel(scroller, { deltaY: 45 });
  expect(camera()).toBe(before);
  fireEvent.pointerDown(region(), { button: 0, pointerId: 1 });
  expect(document.activeElement).toBe(region());
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Hand tool'));
  fireEvent.wheel(scroller, { deltaY: 45 });
  expect(camera()).toBe(before);
  fireEvent.click(button('Resize Agenda'));
  fireEvent(screen.getByRole('dialog', { name: 'Arrange Agenda' }), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog', { name: 'Arrange Agenda' })).toBeNull();
  fireEvent.click(button('Fit visible cards'));
  expect(button('Fit visible cards').getAttribute('aria-pressed')).toBe('true');
  const fitted = camera();
  fireEvent.wheel(scroller, { deltaY: 90 });
  expect(camera()).toBe(fitted);
  fireEvent.pointerDown(region(), { clientX: 50, clientY: 41, pointerId: 1, button: 0, metaKey: true });
  fireEvent.pointerMove(region(), { clientX: 73, clientY: 69, pointerId: 1 });
  fireEvent.pointerUp(region(), { pointerId: 1 });
  expect(camera()).not.toBe(fitted);
  expect(button('Fit visible cards').getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button('Select tool'));
  expect(screen.queryByRole('button', { name: 'Move Agenda' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Resize Agenda' })).toBeNull();
});

it('pans near the edge during a drag and restores the last saved view when the pointer is canceled', () => {
  let tick: FrameRequestCallback | undefined;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { tick = callback; return 1; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => { tick = undefined; });
  render(<SalesCockpitLayout {...props} />);
  const original = camera();
  const geometry = card('agenda').style.transform;
  fireEvent.click(button('Canvas controls'));
  fireEvent.click(button('Hand tool'));
  const move = button('Move Agenda');
  fireEvent.pointerDown(move, { clientX: 870, clientY: 230, pointerId: 4, button: 0 });
  fireEvent.pointerMove(move, { clientX: 1056, clientY: 302, pointerId: 4 });
  act(() => { tick?.(5); });
  expect(camera()).not.toBe(original);
  fireEvent.pointerCancel(move, { pointerId: 4 });
  expect(camera()).toBe(original);
  expect(card('agenda').style.transform).toBe(geometry);
  expect(tick).toBeUndefined();
});

it('hides and restores available cards using the Sales View’s saved visibility', () => {
  const wide = render(<SalesCockpitLayout {...props} />);
  expect(screen.getByRole('button', { name: 'Select tool' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Hand tool' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cards' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Fit visible cards' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Canvas controls' }));
  expect(screen.getByRole('button', { name: 'Fit visible cards' })).toBeTruthy();
  fireEvent.click(button('Cards'));
  const menu = within(screen.getByRole('region', { name: 'Cards' }));
  fireEvent.click(menu.getByRole('checkbox', { name: 'Opportunities' }));
  expect(card('opportunities')).toBeNull();
  wide.unmount();

  width = 390;
  render(<SalesCockpitLayout {...props} closes={undefined} />);
  expect(card('opportunities')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Canvas controls' }));
  fireEvent.click(button('Cards'));
  const restoredMenu = within(screen.getByRole('region', { name: 'Cards' }));
  expect((restoredMenu.getByRole('checkbox', { name: 'Opportunities' }) as HTMLInputElement).checked).toBe(false);
  expect(restoredMenu.queryByRole('checkbox', { name: 'Upcoming closes' })).toBeNull();
  fireEvent.click(restoredMenu.getByRole('button', { name: 'Show all cards' }));
  expect(card('opportunities')).toBeTruthy();
});
