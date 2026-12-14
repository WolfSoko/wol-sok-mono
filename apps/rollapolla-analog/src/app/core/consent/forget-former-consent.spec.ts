import {
  FORMER_CONSENT_KEYS,
  forgetFormerConsent,
} from './forget-former-consent';

describe('forgetFormerConsent', () => {
  beforeEach(() => localStorage.clear());

  it("names the keys of RollaPolla's own former consent banner", () => {
    expect(FORMER_CONSENT_KEYS).toEqual([
      'rap-analytics-consent',
      'rap-ads-consent',
    ]);
  });

  it('removes the choices the former banner stored, and nothing else', () => {
    localStorage.setItem('rap-analytics-consent', 'granted');
    localStorage.setItem('rap-ads-consent', 'denied');
    localStorage.setItem('rap-voted-polls', '{}');

    forgetFormerConsent();

    expect(localStorage.getItem('rap-analytics-consent')).toBeNull();
    expect(localStorage.getItem('rap-ads-consent')).toBeNull();
    expect(localStorage.getItem('rap-voted-polls')).toBe('{}');
  });

  it('does nothing where the browser withholds storage', () => {
    expect(() => forgetFormerConsent(undefined)).not.toThrow();
  });
});
