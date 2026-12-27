/**
 * Renders the portfolio's icons from the master, the wolf's head.
 *
 * Source: apps/portfolio/public/favicon.svg
 * Output (same folder): favicon.ico and apple-touch-icon.png.
 *
 * Run with `npx nx run portfolio:icons`.
 */
import { chromium, Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { render, svgPage, toIco } from '../icons/render-icons';

const publicDir = resolve('apps/portfolio/public');

const FAVICON_SIZES = [16, 32, 48];
const TOUCH_ICON_SIZE = 180;
/** How much of the touch icon the master fills; iOS rounds the corners off. */
const TOUCH_ICON_FILL = 0.84;
/** The colour of the master's tile, which the touch icon carries on to its edges. */
const TILE_COLOR = '#0b0f14';

async function favicon(page: Page, svg: string): Promise<Buffer> {
  const images: Array<{ size: number; png: Buffer }> = [];
  for (const size of FAVICON_SIZES) {
    const png = await render(page, svgPage(svg, size), size, size, true);
    images.push({ size, png });
  }
  return toIco(images);
}

function touchIconPage(svg: string): string {
  const size = TOUCH_ICON_SIZE * TOUCH_ICON_FILL;
  return `<!doctype html>
<html><head><style>
  body { margin: 0; height: 100vh; display: grid; place-items: center; background: ${TILE_COLOR}; }
  svg { width: ${size}px; height: ${size}px; }
</style></head>
<body>${svg}</body></html>`;
}

async function main(): Promise<void> {
  const svg = await readFile(join(publicDir, 'favicon.svg'), 'utf8');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await writeFile(join(publicDir, 'favicon.ico'), await favicon(page, svg));
    await writeFile(
      join(publicDir, 'apple-touch-icon.png'),
      await render(
        page,
        touchIconPage(svg),
        TOUCH_ICON_SIZE,
        TOUCH_ICON_SIZE,
        false
      )
    );
    console.log('wrote favicon.ico and apple-touch-icon.png');
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
