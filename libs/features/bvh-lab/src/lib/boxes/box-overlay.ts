import { edgesOf } from '../ray/ray-overlay';
import { FrameSize } from '../renderer';
import { hashColor } from '../shade';
import { DepthAt, Piece, piecesOf } from './box-lines';
import { LabelledBox, readBoxes } from './level-boxes';

/** The boxes of one side of the picture. */
export interface BoxScene {
  /** see `LevelBoxes` */
  readonly words: Uint32Array;
  /** null draws every line as if nothing were before it */
  readonly depthAt: DepthAt | null;
  /** the columns it may draw in, 0–1 */
  readonly from: number;
  readonly to: number;
}

/** What is behind the scene is only a hint. */
const HIDDEN_ALPHA = 0.14;
/** Between two looks at the depth, in CSS pixels. */
const STEP = 4;
/** The more boxes, the thinner the lines, in CSS pixels. */
const WIDTHS = [
  { upTo: 100, width: 2 },
  { upTo: 600, width: 1.5 },
  { upTo: Infinity, width: 1 },
];

/** Draws the boxes over the picture; `density` is device pixels per CSS pixel. */
export function drawBoxes(
  context: CanvasRenderingContext2D,
  size: FrameSize,
  density: number,
  camera: Float32Array,
  scenes: readonly BoxScene[]
): void {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  for (const { words, depthAt, from, to } of scenes) {
    const boxes = drawingOf(words).map(({ color, edges }) => ({
      color,
      pieces: edges.flatMap(([start, end]) =>
        piecesOf(camera, start, end, size, STEP * density, depthAt)
      ),
    }));
    context.save();
    context.beginPath();
    context.rect(from * size.width, 0, (to - from) * size.width, size.height);
    context.clip();
    const { width } =
      WIDTHS.find(({ upTo }) => boxes.length <= upTo) ?? WIDTHS[0];
    context.lineWidth = width * density;
    // all that is hidden first, so that it never lies over a visible line
    for (const hidden of [true, false]) {
      context.globalAlpha = hidden ? HIDDEN_ALPHA : 1;
      for (const { color, pieces } of boxes) {
        context.strokeStyle = color;
        strokePieces(
          context,
          size,
          pieces.filter((piece) => piece.hidden === hidden)
        );
      }
    }
    context.restore();
  }
}

function strokePieces(
  context: CanvasRenderingContext2D,
  { width, height }: FrameSize,
  pieces: readonly Piece[]
): void {
  if (pieces.length === 0) {
    return;
  }
  context.beginPath();
  for (const { from, to } of pieces) {
    context.moveTo(from.x * width, from.y * height);
    context.lineTo(to.x * width, to.y * height);
  }
  context.stroke();
}

interface DrawnBox {
  readonly color: string;
  readonly edges: ReturnType<typeof edgesOf>;
}

/** What stays the same while the camera moves. */
const drawings = new WeakMap<Uint32Array, readonly DrawnBox[]>();

function drawingOf(words: Uint32Array): readonly DrawnBox[] {
  const known = drawings.get(words);
  if (known) {
    return known;
  }
  const drawing = readBoxes(words).map((box) => ({
    color: colorOf(box),
    edges: edgesOf(box),
  }));
  drawings.set(words, drawing);
  return drawing;
}

/** A light tone of the colour the layer "BVH level" gives its triangles. */
const colorOf = ({ label }: LabelledBox): string =>
  `rgb(${hashColor(label)
    .map((part) => Math.round(255 * (0.35 + 0.65 * part)))
    .join(' ')})`;
