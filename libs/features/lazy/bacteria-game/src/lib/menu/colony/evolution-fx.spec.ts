import {
  type StubbedAnimations,
  stubAnimations,
} from '../../../testing/animation-stubs';
import { stubReducedMotion } from '../../../testing/media-stubs';
import { celebrate, type Landing } from './evolution-fx';

/** The strands that fly per purchase. */
const STRANDS = 14;

describe('celebrate', () => {
  let layer: HTMLElement;
  let stage: HTMLElement;
  let counter: HTMLElement;
  let bought: HTMLElement;

  /** Plays a purchase and tells how far it is. */
  function play(): { landed: () => Landing | null; faded: () => boolean } {
    let landing: Landing | null = null;
    let faded = false;
    void celebrate(layer, stage, {
      from: counter,
      to: bought,
      color: [255, 0, 0],
    }).then((landed) => {
      landing = landed;
      void landed.faded.then(() => {
        faded = true;
      });
    });
    return { landed: () => landing, faded: () => faded };
  }

  /** Lets what a resolved promise set off run. */
  function settled(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(() => {
    stage = document.createElement('div');
    layer = stage.appendChild(document.createElement('div'));
    counter = stage.appendChild(document.createElement('span'));
    bought = stage.appendChild(document.createElement('span'));
    document.body.append(stage);
  });

  afterEach(() => stage.remove());

  it('plays nothing where the page cannot animate: the purchase waits for nothing', async () => {
    const purchase = play();
    await settled();

    expect(purchase.landed()).not.toBeNull();
    expect(purchase.faded()).toBe(true);
    expect(layer.children).toHaveLength(0);
  });

  describe('on a page that animates', () => {
    let animations: StubbedAnimations;

    beforeEach(() => (animations = stubAnimations()));
    afterEach(() => animations.restore());

    it('flies its strands into what was bought and resolves as they land', async () => {
      const purchase = play();
      await settled();

      expect(animations.running()).toBe(STRANDS);
      expect(layer.children).toHaveLength(STRANDS);
      expect(purchase.landed()).toBeNull();

      await animations.finish();

      expect(purchase.landed()).not.toBeNull();
    });

    it('lets its light fade after that: the burst, the glow, the flash and shake', async () => {
      const purchase = play();
      await settled();
      await animations.finish();

      // Two rings, twelve sparks, the glow of what was bought, the stage.
      expect(animations.running()).toBe(2 + 12 + 1 + 1);
      expect(purchase.faded()).toBe(false);

      await animations.finish();

      expect(purchase.faded()).toBe(true);
      // Nothing of it stays in the page.
      expect(layer.children).toHaveLength(0);
    });

    it('plays nothing where the system asks for less motion', async () => {
      const restore = stubReducedMotion(true);

      const purchase = play();
      await settled();

      expect(animations.running()).toBe(0);
      expect(purchase.faded()).toBe(true);
      restore();
    });
  });
});
