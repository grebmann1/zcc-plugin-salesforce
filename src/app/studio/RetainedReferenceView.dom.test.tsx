/** @vitest-environment happy-dom */
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RetainedReferenceView } from './RetainedReferenceView.js';

afterEach(cleanup);

it('loads only visited references, preserves their state across switches, and releases closed views', () => {
  const load = vi.fn(), release = vi.fn();
  function Reference() {
    useEffect(() => { load(); return release; }, []);
    return <input aria-label="Source search" defaultValue="" />;
  }
  const view = render(<RetainedReferenceView active={false} testId="reference"><Reference /></RetainedReferenceView>);
  expect(load).not.toHaveBeenCalled();
  expect(screen.queryByTestId('reference')).toBeNull();
  view.rerender(<RetainedReferenceView active testId="reference"><Reference /></RetainedReferenceView>);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'Order' } });
  view.rerender(<RetainedReferenceView active={false} testId="reference"><Reference /></RetainedReferenceView>);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByTestId('reference').style.display).toBe('none');
  expect(release).not.toHaveBeenCalled();
  view.rerender(<RetainedReferenceView active testId="reference"><Reference /></RetainedReferenceView>);
  expect(screen.getByRole('textbox')).toBe(input);
  expect((input as HTMLInputElement).value).toBe('Order');
  expect(load).toHaveBeenCalledOnce();
  view.unmount();
  expect(release).toHaveBeenCalledOnce();
});

it('renders an initially active reference immediately', () => {
  render(<RetainedReferenceView active><p>Flow canvas</p></RetainedReferenceView>);
  expect(screen.getByText('Flow canvas').parentElement?.style.display).toBe('');
});
