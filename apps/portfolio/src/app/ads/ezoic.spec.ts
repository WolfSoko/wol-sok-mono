import { enqueueEzoic, openPrivacySettings } from './ezoic';

describe('enqueueEzoic', () => {
  afterEach(() => delete window.ezstandalone);

  it('creates the queue where the stub of index.html is missing', () => {
    const command = jest.fn();

    enqueueEzoic(window, command);
    window.ezstandalone?.cmd.forEach((queued) => queued());

    expect(command).toHaveBeenCalledWith(window.ezstandalone);
  });
});

describe('openPrivacySettings', () => {
  afterEach(() => delete window.ezCMP);

  it("opens Gatekeeper's privacy center where it is loaded", () => {
    const generateCMPFromPrivacyCenter = jest.fn();
    window.ezCMP = { generateCMPFromPrivacyCenter };

    expect(openPrivacySettings(window)).toBe(true);
    expect(generateCMPFromPrivacyCenter).toHaveBeenCalledTimes(1);
  });

  it('reports that it could not, without Gatekeeper or with a broken one', () => {
    expect(openPrivacySettings(window)).toBe(false);

    window.ezCMP = {};
    expect(openPrivacySettings(window)).toBe(false);

    window.ezCMP = {
      generateCMPFromPrivacyCenter: () => {
        throw new Error('not ready');
      },
    };
    expect(openPrivacySettings(window)).toBe(false);
  });
});
