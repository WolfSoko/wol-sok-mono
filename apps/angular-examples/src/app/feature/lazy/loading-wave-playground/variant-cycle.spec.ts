import { EXAMPLE_SHADERS } from './example-shaders';
import { CUSTOM_PICK, SHADER_CHOICES } from './shader-choices';
import { nextVariant } from './variant-cycle';

describe('nextVariant', () => {
  const names = SHADER_CHOICES.map((choice) => choice.name);

  it('goes through every listed variant in the order the picker shows them', () => {
    const visited = [names[0]];
    for (let step = 1; step < names.length; step++) {
      visited.push(nextVariant(visited[step - 1]));
    }
    expect(visited).toEqual(names);
  });

  it('runs from the built-in shaders on into the examples', () => {
    expect(nextVariant('sparkFrontShader')).toBe(EXAMPLE_SHADERS[0].name);
  });

  it('starts over with the first shader after the last', () => {
    expect(nextVariant(names[names.length - 1])).toBe(names[0]);
  });

  it('moves from the custom fragment, which it never picks, to the first shader', () => {
    expect(nextVariant(CUSTOM_PICK)).toBe(names[0]);
    for (const name of names) {
      expect(nextVariant(name)).not.toBe(CUSTOM_PICK);
    }
  });

  it('moves from an unknown name to the first shader', () => {
    expect(nextVariant('noSuchShader')).toBe(names[0]);
  });
});
