import { envOrDie } from './env-or-die';

describe('envOrDie', () => {
  const key = 'INFRA_CDK_APP_SPEC_VALUE';

  afterEach(() => {
    delete process.env[key];
    jest.restoreAllMocks();
  });

  it('returns the variable when it is set', () => {
    process.env[key] = 'value';
    expect(envOrDie(key)).toBe('value');
  });

  it.each([undefined, ''])('exits with 1 when the variable is %p', (value) => {
    if (value !== undefined) {
      process.env[key] = value;
    }
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    expect(() => envOrDie(key)).toThrow('exit');
    expect(exit).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledWith(
      `Environment variable ${key} is required`
    );
  });
});
