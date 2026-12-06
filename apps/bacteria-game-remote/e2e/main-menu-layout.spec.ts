import { expect, test } from '@playwright/test';
import { Box, BacteriaGamePo } from './pos/bacteria-game.po';

// The main menu's header (account chip, sound, fullscreen) and its title
// share the top of the screen (#3332): on a portrait phone the title spans
// the whole width, so the header must not sit over it.

/**
 * Portrait phones, and the widths up to 48rem where the chip shows its
 * label and the corner header is at its widest.
 */
const NARROW_VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 600, height: 960 },
  { width: 700, height: 1000 },
];

/** Whether two boxes share any area. */
function intersect(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** The main menu of a guest, whose chip offers the sign-in. */
async function openMenu(po: BacteriaGamePo): Promise<void> {
  await po.goto();
  await po.whenProfileKnown();
  await expect(po.signInChip).toBeVisible();
}

test.describe('main menu layout', () => {
  test('should keep the header clear of the title on narrow screens', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page);
    await page.setViewportSize(NARROW_VIEWPORTS[0]);
    await openMenu(po);

    // Measuring only: one load, resized through the widths.
    for (const viewport of NARROW_VIEWPORTS) {
      await test.step(`${viewport.width}x${viewport.height}`, async () => {
        await page.setViewportSize(viewport);
        await expect
          .poll(async () =>
            intersect(
              await po.boxOf(po.menuHeader),
              await po.boxOf(po.menuTitle)
            )
          )
          .toBe(false);
      });
    }
  });

  test('should keep the header in the title’s row on a wide screen', async ({
    page,
  }) => {
    const po = new BacteriaGamePo(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMenu(po);
    const header = await po.boxOf(po.menuHeader);
    const title = await po.boxOf(po.menuTitle);

    // In the top right corner, beside the title rather than above it.
    expect(header.y).toBeLessThan(title.y + title.height);
    expect(header.y + header.height).toBeGreaterThan(title.y);
    expect(header.x).toBeGreaterThan(title.x + title.width);
  });
});
