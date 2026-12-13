/** A width and height in cells or pixels. */
export interface GridSize {
  readonly width: number;
  readonly height: number;
}

/**
 * A grid whose short side has `resolution` cells and whose long side keeps
 * the aspect of `width` × `height`.
 */
export function gridSize(
  resolution: number,
  width: number,
  height: number
): GridSize {
  if (width <= 0 || height <= 0) {
    return { width: resolution, height: resolution };
  }
  const longSide = Math.round(
    (resolution * Math.max(width, height)) / Math.min(width, height)
  );
  return width >= height
    ? { width: longSide, height: resolution }
    : { width: resolution, height: longSide };
}

/**
 * The drawing buffer of a canvas shown at `cssWidth` × `cssHeight`: the
 * device pixel ratio, capped at `maxPixelRatio`, and at least a pixel.
 */
export function canvasPixelSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  maxPixelRatio: number
): GridSize {
  const ratio = Math.min(devicePixelRatio, maxPixelRatio);
  return {
    width: Math.max(1, Math.floor(cssWidth * ratio)),
    height: Math.max(1, Math.floor(cssHeight * ratio)),
  };
}

export function sameSize(a: GridSize, b: GridSize): boolean {
  return a.width === b.width && a.height === b.height;
}
