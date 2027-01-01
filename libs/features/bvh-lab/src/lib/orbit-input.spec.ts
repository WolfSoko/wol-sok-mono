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
    const target = { turn: jest.fn(), zoom: jest.fn(), point: jest.fn() };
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
