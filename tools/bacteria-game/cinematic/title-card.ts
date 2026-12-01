/**
 * The game's name as a picture to lay over a film: title-card.html, drawn by
 * a browser with the game's own face and screenshot as a transparent PNG of
 * the films' size. The same way the Short gets its cards
 * (../promo-video/short/short.ts); ffmpeg's own text drawing knows neither
 * the face's kerning nor a soft shadow.
 */
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CARD = resolve('tools/bacteria-game/cinematic/title-card.html');
/** The films' frame: the card is laid over it pixel for pixel. */
const FRAME = { width: 1920, height: 1080 };

/** Writes the title card as a transparent PNG of the films' size. */
export async function writeTitleCard(png: string): Promise<void> {
  // The card loads the game's face from node_modules.
  const browser = await chromium.launch({
    args: ['--allow-file-access-from-files'],
  });
  try {
    const page = await browser.newPage({ viewport: FRAME });
    await page.goto(pathToFileURL(CARD).href);
    await page.evaluate(() =>
      (window as unknown as { titleReady(): Promise<void> }).titleReady()
    );
    await page.screenshot({ path: png, omitBackground: true });
  } finally {
    await browser.close();
  }
}
