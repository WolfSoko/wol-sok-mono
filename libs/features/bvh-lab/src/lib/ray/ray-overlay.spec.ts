import { drawRays, RAY_MARKS, RayScene } from './ray-overlay';
import { Box, WalkStep } from './ray-walk';

/** at the origin, looking along -z, in a square picture */
const camera = new Float32Array([0, 0, 0, 0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 1, 0]);
const SIZE = { width: 100, height: 100 };
const colorOf = (id: string) => RAY_MARKS.find((mark) => mark.id === id)?.color;

interface Stroke {
  readonly color: string;
  readonly dashed: boolean;
  readonly lines: number;
  readonly points: readonly (readonly [number, number])[];
}

/** Keeps what is drawn, in order. */
class FakeContext {
  public strokeStyle = '';
  public fillStyle = '';
  public lineWidth = 0;
  public readonly strokes: Stroke[] = [];
  public readonly clips: number[][] = [];
  public readonly dots: number[][] = [];
  private dash: number[] = [];
  private points: [number, number][] = [];
  private lines = 0;

  public setTransform = jest.fn();
  public clearRect = jest.fn();
  public save = jest.fn();
  public restore = jest.fn();
  public clip = jest.fn();
  public fill = jest.fn();
  public rect = (...area: number[]) => void this.clips.push(area);
  public arc = (...circle: number[]) => void this.dots.push(circle);
  public setLineDash = (dash: number[]) => void (this.dash = dash);
  public beginPath = () => {
    this.points = [];
    this.lines = 0;
  };
  public moveTo = (x: number, y: number) => void this.points.push([x, y]);
  public lineTo = (x: number, y: number) => {
    this.points.push([x, y]);
    this.lines++;
  };
  public stroke = () =>
    void this.strokes.push({
      color: this.strokeStyle,
      dashed: this.dash.length > 0,
      lines: this.lines,
      points: this.points,
    });
}

const box = (x: number): Box => ({ low: [x, -1, -6], high: [x + 1, 1, -4] });
const step: WalkStep = {
  node: box(-1),
  hit: [box(0)],
  missed: [box(1)],
  waiting: [box(2), box(3)],
  triangles: [
    {
      corners: [
        [0, 0, -5],
        [1, 0, -5],
        [0, 1, -5],
      ],
      distance: 5,
    },
  ],
  nearest: 5,
};
const sceneWith = (change: Partial<RayScene> = {}): RayScene => ({
  ray: { origin: [0, 0, -1], direction: [0, 0, -1], length: 4, hits: true },
  step,
  finished: false,
  from: 0,
  to: 1,
  ...change,
});
const draw = (...scenes: RayScene[]): FakeContext => {
  const context = new FakeContext();
  drawRays(
    context as unknown as CanvasRenderingContext2D,
    SIZE,
    1,
    camera,
    scenes
  );
  return context;
};

describe('drawRays', () => {
  it('draws each kind in its colour, with 12 edges a box', () => {
    const { strokes } = draw(sceneWith());
    const linesOf = (id: string) =>
      strokes.find(({ color }) => color === colorOf(id))?.lines;
    expect(linesOf('node')).toBe(12);
    expect(linesOf('hit')).toBe(12);
    expect(linesOf('missed')).toBe(12);
    expect(linesOf('waiting')).toBe(24);
    expect(linesOf('triangle')).toBe(3);
    expect(linesOf('ray')).toBe(1);
  });

  it('dashes what the ray does not enter now, and nothing else', () => {
    const dashed = draw(sceneWith())
      .strokes.filter((stroke) => stroke.dashed)
      .map(({ color }) => color);
    expect(new Set(dashed)).toEqual(
      new Set([colorOf('missed'), colorOf('waiting')])
    );
  });

  it('puts things where the camera sees them', () => {
    const { strokes } = draw(sceneWith());
    const hit = strokes.find(({ color }) => color === colorOf('hit'));
    const columns = hit?.points.map(([x]) => x) ?? [];
    // from the middle to a quarter of the way, for its near side 4 away
    expect(Math.min(...columns)).toBeCloseTo(50);
    expect(Math.max(...columns)).toBeCloseTo(62.5);
  });

  it('marks the hit only once the walk is over', () => {
    expect(draw(sceneWith()).dots).toHaveLength(0);
    expect(draw(sceneWith({ finished: true })).dots).toHaveLength(1);
    const miss = { ...sceneWith().ray, hits: false };
    expect(draw(sceneWith({ finished: true, ray: miss })).dots).toHaveLength(0);
  });

  it('keeps each variant on its side of the divider', () => {
    const { clips } = draw(
      sceneWith({ to: 0.3 }),
      sceneWith({ from: 0.3, to: 1 })
    );
    expect(clips.map((clip) => clip.map(Math.round))).toEqual([
      [0, 0, 30, 100],
      [30, 0, 70, 100],
    ]);
  });
});
