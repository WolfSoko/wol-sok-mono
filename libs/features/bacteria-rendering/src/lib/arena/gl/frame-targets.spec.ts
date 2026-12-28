import { fakeGl } from '../../gl/testing/fake-gl';
import { FrameTargets } from './frame-targets';

const SIZE = { width: 64, height: 32 };

describe('FrameTargets', () => {
  it('takes turns between two targets', () => {
    const frames = new FrameTargets(fakeGl().gl, SIZE);
    const { last, next } = frames;

    frames.swap();
    expect([frames.last, frames.next]).toEqual([next, last]);
    expect(frames.last).toBe(next);

    frames.swap();
    expect(frames.last).toBe(last);
  });

  it('is fresh until a frame was built, and again once cleared', () => {
    const fake = fakeGl();
    const frames = new FrameTargets(fake.gl, SIZE);
    expect(frames.fresh).toBe(true);

    frames.swap();
    expect(frames.fresh).toBe(false);

    const cleared = fake.callsOf('clear');
    frames.clear();
    expect(frames.fresh).toBe(true);
    expect(fake.callsOf('clear')).toBe(cleared + 1);
  });

  it('takes the last frame along to another size and frees the old targets', () => {
    const fake = fakeGl();
    const frames = new FrameTargets(fake.gl, SIZE);
    frames.swap();
    const { last, next } = frames;

    frames.resize({ width: 32, height: 16 });
    frames.resize({ width: 16, height: 8 });

    const sizes = fake.calls.get('blitFramebuffer')?.map((c) => c.slice(0, 8));
    expect(sizes).toEqual([
      [0, 0, 64, 32, 0, 0, 32, 16],
      [0, 0, 32, 16, 0, 0, 16, 8],
    ]);
    expect(frames.last).not.toBe(last);
    expect(frames.fresh).toBe(false);
    const freed = fake.calls.get('deleteTexture')?.map(([texture]) => texture);
    expect(freed?.[0]).toBe(last.texture);
    expect(freed?.[1]).toBe(next.texture);
    expect(freed).toHaveLength(4);
  });
});
