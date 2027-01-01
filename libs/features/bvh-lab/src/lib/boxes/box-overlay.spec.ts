import { hashColor } from '../shade';
import { drawBoxes } from './box-overlay';
import { BOX_WORDS } from './level-boxes';

const camera = new Float32Array([0, 0, 0, 0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 1, 0]);
const SIZE = { width: 100, height: 100 };

function wordsOf(...boxes: { label: number; at: number }[]): Uint32Array {
  const words = new Uint32Array(boxes.length * BOX_WORDS);
  const floats = new Float32Array(words.buffer);
  boxes.forEach(({ label, at }, index) => {
    words[index * BOX_WORDS] = label;
    floats.set([-1, -1, at - 1, 1, 1, at], index * BOX_WORDS + 1);
  });
  return words;
}

class FakeContext {
  public strokeStyle = '';
  public lineWidth = 0;
  public globalAlpha = 1;
  public readonly strokes: { color: string; faint: boolean; width: number }[] =
    [];
  public readonly clips: number[][] = [];
  public setTransform = jest.fn();
  public clearRect = jest.fn();
  public save = jest.fn();
  public restore = () => void (this.globalAlpha = 1);
  public clip = jest.fn();
  public beginPath = jest.fn();
  public moveTo = jest.fn();
  public lineTo = jest.fn();
  public rect = (...area: number[]) => void this.clips.push(area);
  public stroke = () =>
    void this.strokes.push({
      color: this.strokeStyle,
      faint: this.globalAlpha < 1,
      width: this.lineWidth,
    });
}

const draw = (...scenes: Parameters<typeof drawBoxes>[4]) => {
  const context = new FakeContext();
  drawBoxes(
    context as unknown as CanvasRenderingContext2D,
    SIZE,
    2,
    camera,
    scenes
  );
  return context;
};

describe('drawBoxes', () => {
  it('draws what is hidden faint, and below everything else', () => {
    const { strokes } = draw({
      words: wordsOf({ label: 1, at: -3 }, { label: 2, at: -9 }),
      depthAt: () => 6,
      from: 0,
      to: 1,
    });
    expect(strokes.map(({ faint }) => faint)).toEqual([true, false]);
    expect(strokes[0].color).not.toBe(strokes[1].color);
  });

  it('gives a box the tone of its label in the level layer', () => {
    const [stroke] = draw({
      words: wordsOf({ label: 7, at: -3 }),
      depthAt: null,
      from: 0,
      to: 1,
    }).strokes;
    const drawn = (stroke.color.match(/\d+/g) ?? []).map(Number);
    hashColor(7).forEach((part, index) =>
      expect((drawn[index] / 255 - 0.35) / 0.65).toBeCloseTo(part, 1)
    );
  });

  it('keeps each tree on its side', () => {
    const side = { words: wordsOf({ label: 1, at: -3 }), depthAt: null };
    const { clips } = draw(
      { ...side, from: 0, to: 0.3 },
      { ...side, from: 0.3, to: 1 }
    );
    expect(clips).toEqual([
      [0, 0, 30, 100],
      [30, 0, 70, 100],
    ]);
  });

  it('draws many boxes with thinner lines', () => {
    const width = (count: number) =>
      draw({
        words: wordsOf(
          ...Array.from({ length: count }, (_, label) => ({ label, at: -3 }))
        ),
        depthAt: null,
        from: 0,
        to: 1,
      }).strokes[0].width;
    expect(width(1000)).toBeLessThan(width(10));
  });
});
