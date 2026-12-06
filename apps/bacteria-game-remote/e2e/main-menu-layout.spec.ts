import { expect, test } from '@playwright/test';
import { Box, BacteriaGamePo } from './pos/bacteria-game.po';

// The main menu's header (account chip, sound, fullscreen) and its title
// share the top of the screen (#3332): on a portrait phone the title spans
// the whole width, so the header must not sit over it.

/** Whether two boxes share any area. */
function intersect(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

async function openMenu(po: BacteriaGamePo): Promise<{
  header: Box;
  title: Box;
}> {
  await po.goto();
  await po.whenProfileKnown();
  // Every new browser context is a guest: the chip offers the sign-in.
  await expect(po.signInChip).toBeVisible();
  const header = await po.menuHeader.boundingBox();
  const title = await po.menuTitle.boundingBox();
  if (!header || !title) {
    throw new Error('The main menu shows no header or no title.');
  }
  return { header, title };
}

test.describe('main menu layout', () => {
  test('should keep the header clear of the title on a portrait phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { header, title } = await openMenu(new BacteriaGamePo(page));

    expect(intersect(header, title)).toBe(false);
  });

  test('should keep the header in the title’s row on a wide screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const { header, title } = await openMenu(new BacteriaGamePo(page));

    // In the top right corner, beside the title rather than above it.
    expect(header.y).toBeLessThan(title.y + title.height);
    expect(header.x).toBeGreaterThan(title.x + title.width);
  });
});
