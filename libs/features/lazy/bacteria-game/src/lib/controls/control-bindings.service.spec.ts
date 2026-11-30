import { TestBed } from '@angular/core/testing';
import { DEFAULT_CONTROL_BINDINGS, rebind } from './control-bindings';
import { ControlBindings } from './control-bindings.service';

describe('ControlBindings', () => {
  let bindings: ControlBindings;

  beforeEach(() => {
    bindings = TestBed.inject(ControlBindings);
  });

  afterEach(() => {
    delete (navigator as { keyboard?: unknown }).keyboard;
  });

  function stubKeyboard(getLayoutMap: () => Promise<Map<string, string>>) {
    Object.defineProperty(navigator, 'keyboard', {
      value: { getLayoutMap: jest.fn(getLayoutMap) },
      configurable: true,
    });
    return (navigator as unknown as { keyboard: { getLayoutMap: jest.Mock } })
      .keyboard.getLayoutMap;
  }

  it('starts with the defaults', () => {
    expect(bindings.table()).toBe(DEFAULT_CONTROL_BINDINGS);
  });

  it('takes the bindings the settings hand on', () => {
    const result = rebind(
      DEFAULT_CONTROL_BINDINGS,
      { seat: 'left', action: 'boost' },
      'KeyQ'
    );
    const table = result.ok ? result.table : DEFAULT_CONTROL_BINDINGS;

    bindings.set(table);

    expect(bindings.table().left.boost).toBe('KeyQ');
  });

  it('keeps its table for the same bindings', () => {
    const before = bindings.table();

    bindings.set(JSON.parse(JSON.stringify(DEFAULT_CONTROL_BINDINGS)));

    expect(bindings.table()).toBe(before);
  });

  it("reads the keyboard's layout once", async () => {
    const layout = new Map([['KeyW', 'z']]);
    const getLayoutMap = stubKeyboard(() => Promise.resolve(layout));

    bindings.loadLayout();
    bindings.loadLayout();
    await Promise.resolve();

    expect(getLayoutMap).toHaveBeenCalledTimes(1);
    expect(bindings.layout()).toBe(layout);
  });

  it('leaves the labels as they are when the browser refuses the layout', async () => {
    stubKeyboard(() => Promise.reject(new Error('not allowed')));

    bindings.loadLayout();
    await Promise.resolve();

    expect(bindings.layout()).toBeUndefined();
  });

  it('does without the Keyboard API', () => {
    expect(() => bindings.loadLayout()).not.toThrow();
    expect(bindings.layout()).toBeUndefined();
  });
});
