import type { Locator, Page } from '@playwright/test';

type ShotOptions = Parameters<Page['screenshot']>[0];

/**
 * Save a screenshot that documents a state the test has already asserted.
 *
 * A screenshot is evidence, not an assertion. In a built Electron window,
 * Chromium stops producing frames when the window is occluded or the desktop
 * is locked, and `screenshot` then waits for its 30 s default after the fonts
 * have loaded. That must not fail a test whose real checks already passed, so
 * a stalled capture is reported and skipped. Any other error still fails.
 */
export async function evidenceScreenshot(target: Page | Locator, options: ShotOptions & { timeout?: number }) {
  try {
    await (target as Page).screenshot({ timeout: 8_000, ...options });
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      console.warn(`[evidence] screenshot skipped after a stalled capture: ${options?.path ?? ''}`);
      return false;
    }
    throw error;
  }
}
