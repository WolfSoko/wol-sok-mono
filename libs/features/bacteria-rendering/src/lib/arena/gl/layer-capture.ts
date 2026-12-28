import { checkGl } from '../../gl/gl-diagnostics';
import type { Target } from '../../gl/gl-utils';
import { flipRows, readFramebuffer, readTexture } from '../../gl/readback';
import type { CapturedLayer, PaintedColony } from '../arena-painter';
import type { CellBox } from './canvas-box';
import { type ArenaSize, passBox } from './colony-box';
import type { Viewport } from './pass-kit';
import type { PreparedColony } from './passes/colony-cells-pass';

/** What the last frame was drawn from and into. */
export interface PaintedFrame {
  lastFrame: Target;
  /** What the frame showed, and its size. */
  viewport: Viewport;
  painted: readonly PaintedColony[];
  /** The painted colonies that were in view. */
  prepared: readonly PreparedColony[];
}

/**
 * The layers the diagnostic saves: the frame kept as the trail, the
 * simulation's glow, and the cells and density of each colony the last
 * frame drew - read back from the GPU, which waits for it. Only a
 * colony's box is fresh in its targets; the rest is left black, so
 * nothing stale passes for a smear.
 */
export function captureLayers(
  gl: WebGL2RenderingContext,
  arena: ArenaSize,
  { lastFrame, viewport, painted, prepared }: PaintedFrame
): CapturedLayer[] {
  const { width, height } = arena;
  const trail = { width: viewport.width, height: viewport.height };
  const layers: CapturedLayer[] = [
    {
      label: 'trail',
      ...trail,
      // Row 0 of the frame is the bottom of the view.
      pixels: flipRows(
        readFramebuffer(gl, lastFrame.framebuffer, trail.width, trail.height),
        trail.width,
        trail.height
      ),
    },
  ];
  const glow = glowOf(painted);
  if (glow != null && gl.isTexture(glow)) {
    layers.push({
      label: 'glow',
      width,
      height,
      pixels: readTexture(gl, glow, width, height),
    });
  }
  for (const { place, bounds, margin, targets } of prepared) {
    const fresh = [
      ['cells', targets.cells, margin.cells],
      ['density', targets.density, margin.verticalBlur],
    ] as const;
    for (const [name, target, reach] of fresh) {
      const layer = {
        label: `colony ${place + 1} ${name}`,
        width,
        height,
        pixels: readFramebuffer(gl, target.framebuffer, width, height),
      };
      keepBox(layer, passBox(bounds, reach, arena, viewport.view));
      layers.push(layer);
    }
  }
  checkGl(gl, 'capture layers');
  return layers;
}

/** The GPU simulation's glow a frame's colonies are drawn with, if any. */
function glowOf(colonies: readonly PaintedColony[]): WebGLTexture | null {
  for (const layer of colonies) {
    if (layer.kind === 'state') {
      return layer.effects;
    }
  }
  return null;
}

/** Blacks out a layer of the arena grid outside a box of it. */
export function keepBox(layer: CapturedLayer, box: CellBox): void {
  const [x0, y0, x1, y1] = box;
  const { width, height, pixels } = layer;
  const row = width * 4;
  for (let y = 0; y < height; y++) {
    const start = y * row;
    if (y < y0 || y >= y1) {
      pixels.fill(0, start, start + row);
      continue;
    }
    pixels.fill(0, start, start + x0 * 4);
    pixels.fill(0, start + x1 * 4, start + row);
  }
}
