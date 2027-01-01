import { FrameSize } from '../renderer';
import { Vec3 } from '../scene/vec3';
import { pointOn, projectLine, projectPoint, Ray } from './ray-view';
import { Box, TestedTriangle, WalkStep } from './ray-walk';

/** What the overlay draws, with the line that tells it apart without colour. */
export interface RayMark {
  readonly id: 'node' | 'hit' | 'missed' | 'waiting' | 'triangle' | 'ray';
  readonly label: string;
  readonly color: string;
  /** in CSS pixels */
  readonly width: number;
  /** line and gap in CSS pixels, empty for a solid line */
  readonly dash: readonly number[];
}

/** In the order of the legend. */
export const RAY_MARKS: readonly RayMark[] = [
  { id: 'ray', label: 'The ray', color: '#ffe14d', width: 3, dash: [] },
  { id: 'node', label: 'Node being read', color: '#fff', width: 2, dash: [] },
  { id: 'hit', label: 'Box hit', color: '#4be38a', width: 4, dash: [] },
  {
    id: 'missed',
    label: 'Box missed',
    color: '#ff7070',
    width: 2,
    dash: [9, 5],
  },
  {
    id: 'waiting',
    label: 'Waiting',
    color: '#6db4ff',
    width: 1.5,
    dash: [2, 5],
  },
  {
    id: 'triangle',
    label: 'Triangle tested',
    color: '#ffb020',
    width: 2,
    dash: [],
  },
];

const markOf = (id: RayMark['id']): RayMark =>
  RAY_MARKS.find((mark) => mark.id === id) ?? RAY_MARKS[0];

const HIT_RADIUS = 6;
const TRIANGLE_FILL_ALPHA = 0.55;

/** One side of the picture: which step it shows and where it is. */
export interface RayScene {
  readonly ray: Ray;
  readonly step: WalkStep;
  /** the walk is over: the hit is final */
  readonly finished: boolean;
  /** the columns it may draw in, 0–1 */
  readonly from: number;
  readonly to: number;
}

/** Draws the steps over the picture; `density` is device pixels per CSS pixel. */
export function drawRays(
  context: CanvasRenderingContext2D,
  size: FrameSize,
  density: number,
  camera: Float32Array,
  scenes: readonly RayScene[]
): void {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const scene of scenes) {
    context.save();
    context.beginPath();
    context.rect(
      scene.from * size.width,
      0,
      (scene.to - scene.from) * size.width,
      size.height
    );
    context.clip();
    new RayPen(context, size, density, camera).draw(scene);
    context.restore();
  }
}

class RayPen {
  public constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly size: FrameSize,
    private readonly density: number,
    private readonly camera: Float32Array
  ) {}

  /** What matters most comes last, on top. */
  public draw({ ray, step, finished }: RayScene): void {
    this.boxes('waiting', step.waiting);
    this.boxes('missed', step.missed);
    this.boxes('node', [step.node]);
    this.boxes('hit', step.hit);
    step.triangles.forEach((triangle) => this.triangle(triangle));
    this.ray(ray, finished);
  }

  private boxes(id: RayMark['id'], boxes: readonly Box[]): void {
    this.use(id);
    this.context.beginPath();
    for (const box of boxes) {
      for (const [from, to] of edgesOf(box)) {
        this.line(from, to);
      }
    }
    this.context.stroke();
  }

  private triangle({ corners }: TestedTriangle): void {
    this.use('triangle');
    const { context } = this;
    context.beginPath();
    corners.forEach((corner, index) =>
      this.line(corner, corners[(index + 1) % corners.length])
    );
    context.stroke();
    const places = corners.map((corner) => projectPoint(this.camera, corner));
    if (places.every((place) => place !== null)) {
      context.beginPath();
      places.forEach(({ x, y }) =>
        context.lineTo(x * this.size.width, y * this.size.height)
      );
      context.globalAlpha = TRIANGLE_FILL_ALPHA;
      context.fill();
      context.globalAlpha = 1;
    }
  }

  private ray(ray: Ray, finished: boolean): void {
    this.use('ray');
    const { context, size, density } = this;
    const end = pointOn(ray, ray.length);
    context.beginPath();
    this.line(ray.origin, end);
    context.stroke();
    const place = finished && ray.hits ? projectPoint(this.camera, end) : null;
    if (place) {
      context.beginPath();
      context.arc(
        place.x * size.width,
        place.y * size.height,
        HIT_RADIUS * density,
        0,
        2 * Math.PI
      );
      context.fill();
    }
  }

  private use(id: RayMark['id']): void {
    const { color, width, dash } = markOf(id);
    this.context.strokeStyle = color;
    this.context.fillStyle = color;
    this.context.lineWidth = width * this.density;
    this.context.setLineDash(dash.map((part) => part * this.density));
  }

  private line(from: Vec3, to: Vec3): void {
    const places = projectLine(this.camera, from, to);
    if (places) {
      const [a, b] = places;
      const { width, height } = this.size;
      this.context.moveTo(a.x * width, a.y * height);
      this.context.lineTo(b.x * width, b.y * height);
    }
  }
}

/** The 12 edges of a box. */
export function edgesOf({
  low,
  high,
}: Box): readonly (readonly [Vec3, Vec3])[] {
  const corner = (index: number): Vec3 => [
    (index & 1 ? high : low)[0],
    (index & 2 ? high : low)[1],
    (index & 4 ? high : low)[2],
  ];
  return [0, 1, 2, 3, 4, 5, 6, 7].flatMap((index) =>
    [1, 2, 4]
      .filter((bit) => (index & bit) === 0)
      .map((bit) => [corner(index), corner(index | bit)] as const)
  );
}
