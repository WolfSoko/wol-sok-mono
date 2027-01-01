import { attachOrbitInput } from './orbit-input';

function pointer(type: string, id: number, x: number, y: number): MouseEvent {
  const event = new MouseEvent(type, { clientX: x, clientY: y });
  return Object.assign(event, { pointerId: id });
}

describe('attachOrbitInput', () => {
  const setUp = () => {
    const stage = document.createElement('div');
    stage.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 200, height: 100 }) as DOMRect;
    const target = {
      turn: jest.fn(),
      zoom: jest.fn(),
      point: jest.fn(),
      pick: jest.fn(),
    };
    return { stage, target, detach: attachOrbitInput(stage, target) };
  };

  it('turns while dragging and points while hovering', () => {
    const { stage, target } = setUp();
    stage.dispatchEvent(pointer('pointermove', 1, 110, 70));
    expect(target.point).toHaveBeenCalledWith({ x: 0.5, y: 0.5 });
    expect(target.turn).not.toHaveBeenCalled();

    stage.dispatchEvent(pointer('pointerdown', 1, 100, 50));
    stage.dispatchEvent(pointer('pointermove', 1, 120, 60));
    const [yaw, pitch] = target.turn.mock.calls[0];
    expect(yaw).toBeLessThan(0);
    expect(pitch).toBeGreaterThan(0);

    stage.dispatchEvent(pointer('pointerup', 1, 120, 60));
    stage.dispatchEvent(pointer('pointermove', 1, 140, 60));
    expect(target.turn).toHaveBeenCalledTimes(1);
  });

  it('keeps the place a finger tapped and forgets the one a mouse left', () => {
    const { stage, target } = setUp();
    const leave = (pointerType: string) =>
      stage.dispatchEvent(
        Object.assign(pointer('pointerleave', 1, 0, 0), { pointerType })
      );
    stage.dispatchEvent(pointer('pointerdown', 1, 110, 70));
    expect(target.point).toHaveBeenLastCalledWith({ x: 0.5, y: 0.5 });
    leave('touch');
    expect(target.point).toHaveBeenLastCalledWith({ x: 0.5, y: 0.5 });
    leave('mouse');
    expect(target.point).toHaveBeenLastCalledWith(null);
  });

  it('leaves presses on a button to the button', () => {
    const { stage, target } = setUp();
    const capture = jest.fn();
    stage.setPointerCapture = capture;
    const button = stage.appendChild(document.createElement('button'));
    button.dispatchEvent(
      Object.assign(new MouseEvent('pointerdown', { bubbles: true }), {
        pointerId: 1,
      })
    );
    stage.dispatchEvent(pointer('pointermove', 1, 90, 40));
    expect(capture).not.toHaveBeenCalled();
    expect(target.turn).not.toHaveBeenCalled();
  });

  describe('telling a click from a drag', () => {
    const press = (
      pointerType: 'mouse' | 'touch',
      moves: readonly (readonly [number, number])[],
      end = 'pointerup'
    ) => {
      const page = setUp();
      const fire = (type: string, x: number, y: number) =>
        page.stage.dispatchEvent(
          Object.assign(pointer(type, 1, x, y), { pointerType })
        );
      fire('pointerdown', 110, 70);
      moves.forEach(([x, y]) => fire('pointermove', x, y));
      const [x, y] = moves[moves.length - 1] ?? [110, 70];
      fire(end, x, y);
      return page.target;
    };

    it('picks the pixel that was pressed, and does not turn', () => {
      const target = press('mouse', [[113, 72]]);
      expect(target.pick).toHaveBeenCalledWith({ x: 0.5, y: 0.5 });
      expect(target.turn).not.toHaveBeenCalled();
    });

    it('allows a finger more than a mouse', () => {
      expect(press('touch', [[118, 74]]).pick).toHaveBeenCalledTimes(1);
      expect(press('mouse', [[118, 74]]).pick).not.toHaveBeenCalled();
    });

    it('is a drag for good once it went too far, even back at the start', () => {
      const target = press('mouse', [
        [150, 70],
        [110, 70],
      ]);
      expect(target.pick).not.toHaveBeenCalled();
      expect(target.turn).toHaveBeenCalled();
    });

    it.each([1, 2])('leaves mouse button %i to the browser', (button) => {
      const { stage, target } = setUp();
      const fire = (type: string, x: number) =>
        stage.dispatchEvent(
          Object.assign(
            new MouseEvent(type, { button, clientX: x, clientY: 50 }),
            { pointerId: 1 }
          )
        );
      fire('pointerdown', 50);
      fire('pointerup', 50);
      expect(target.pick).not.toHaveBeenCalled();
      fire('pointerdown', 50);
      fire('pointermove', 90);
      expect(target.turn).not.toHaveBeenCalled();
    });

    it('is nothing when the system takes the pointer away', () => {
      expect(press('touch', [], 'pointercancel').pick).not.toHaveBeenCalled();
    });

    it('is no click when a second finger was there', () => {
      const { stage, target } = setUp();
      stage.dispatchEvent(pointer('pointerdown', 1, 50, 50));
      stage.dispatchEvent(pointer('pointerdown', 2, 90, 50));
      stage.dispatchEvent(pointer('pointerup', 2, 90, 50));
      stage.dispatchEvent(pointer('pointerup', 1, 50, 50));
      expect(target.pick).not.toHaveBeenCalled();
    });
  });

  it('zooms in when two fingers part, without turning', () => {
    const { stage, target } = setUp();
    stage.dispatchEvent(pointer('pointerdown', 1, 0, 0));
    stage.dispatchEvent(pointer('pointerdown', 2, 50, 0));
    stage.dispatchEvent(pointer('pointermove', 2, 100, 0));
    expect(target.zoom).toHaveBeenCalledWith(0.5);
    expect(target.turn).not.toHaveBeenCalled();
  });

  it('zooms with the wheel and keeps the page from scrolling', () => {
    const { stage, target } = setUp();
    const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true });
    stage.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(target.zoom.mock.calls[0][0]).toBeGreaterThan(1);
  });

  it('turns with the arrow keys until it is detached', () => {
    const { stage, target, detach } = setUp();
    stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(target.turn).toHaveBeenCalledTimes(1);
    detach();
    stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(target.turn).toHaveBeenCalledTimes(1);
  });
});
