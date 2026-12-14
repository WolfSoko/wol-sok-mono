import { DefaultShader, SavedShader } from '../model/shader-code.model';
import { mergeShaders } from './merge-shaders';

describe('mergeShaders', () => {
  const defaults: DefaultShader[] = [
    { id: '10', code: 'ten', description: 'Ten' },
    { id: '2', code: 'two', description: 'Two' },
    { id: '0', code: 'zero', description: 'Zero' },
  ];

  function saved(shader: Partial<SavedShader>): SavedShader {
    return {
      id: 'x',
      description: 'X',
      steps: ['x'],
      step: 0,
      defaultId: null,
      createdAt: 0,
      updatedAt: 0,
      ...shader,
    };
  }

  it('shows the defaults in numeric id order, unchanged', () => {
    const shown = mergeShaders(defaults, []);

    expect(shown.map((shader) => shader.id)).toEqual(['0', '2', '10']);
    expect(shown[0]).toEqual({
      id: '0',
      description: 'Zero',
      code: 'zero',
      steps: ['zero'],
      step: 0,
      defaultId: '0',
      changed: false,
      createdAt: 0,
    });
  });

  it('shows a saved change of a default in its place, at its shown step', () => {
    const change = saved({
      id: 'default-2',
      description: 'Two',
      defaultId: '2',
      steps: ['two', 'two!', 'two!!'],
      step: 1,
      createdAt: 5,
    });

    const [, two] = mergeShaders(defaults, [change]);

    expect(two).toEqual({
      id: '2',
      description: 'Two',
      code: 'two!',
      steps: ['two', 'two!', 'two!!'],
      step: 1,
      defaultId: '2',
      changed: true,
      createdAt: 5,
    });
  });

  it('shows own shaders after the defaults, oldest first', () => {
    const shown = mergeShaders(defaults, [
      saved({ id: 'b', createdAt: 2 }),
      saved({ id: 'a', createdAt: 1 }),
    ]);

    expect(shown.map((shader) => shader.id)).toEqual([
      '0',
      '2',
      '10',
      'a',
      'b',
    ]);
    expect(shown[3].defaultId).toBeNull();
  });

  it('ignores a saved change whose default is gone', () => {
    const shown = mergeShaders(defaults, [
      saved({ id: 'default-99', defaultId: '99' }),
    ]);

    expect(shown).toHaveLength(3);
  });
});
