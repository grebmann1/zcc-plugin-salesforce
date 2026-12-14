import { expect, it, vi } from 'vitest';
import { evidenceScreenshot } from '../e2e/fixtures/evidence-screenshot.js';

const target = (screenshot: () => Promise<unknown>) => ({ screenshot }) as never;

it('saves with a short default timeout and passes options through', async () => {
  const screenshot = vi.fn(async () => Buffer.alloc(0));
  expect(await evidenceScreenshot(target(screenshot), { path: 'a.png', animations: 'disabled' })).toBe(true);
  expect(screenshot).toHaveBeenCalledWith({ timeout: 8_000, path: 'a.png', animations: 'disabled' });
});

it('skips a stalled capture instead of failing the test', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const stalled = Object.assign(Error('page.screenshot: Timeout 8000ms exceeded.'), { name: 'TimeoutError' });
  expect(await evidenceScreenshot(target(async () => { throw stalled; }), { path: 'b.png' })).toBe(false);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('b.png'));
  warn.mockRestore();
});

it('still fails on any other error', async () => {
  await expect(evidenceScreenshot(target(async () => { throw Error('Target closed'); }), { path: 'c.png' })).rejects.toThrow('Target closed');
});
