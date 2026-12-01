import { isSkipKey, isSkipKeyName } from './skip-keys';

describe('the keys that skip', () => {
  it.each(['Escape', 'Enter', ' '])('counts %p pressed alone', (key) => {
    expect(isSkipKey(new KeyboardEvent('keydown', { key }))).toBe(true);
  });

  it('does not count another key', () => {
    expect(isSkipKey(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])(
    'does not count one pressed with %s: a shortcut',
    (modifier) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        [modifier]: true,
      });

      expect(isSkipKey(event)).toBe(false);
      expect(isSkipKeyName(event.key)).toBe(true);
    }
  );
});
