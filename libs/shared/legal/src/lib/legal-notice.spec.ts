import { joinSites } from './legal-notice';

describe('joinSites', () => {
  it('names a single site as it is', () => {
    expect(joinSites(['wolsok.de'], 'de')).toBe('wolsok.de');
    expect(joinSites(['wolsok.de'], 'en')).toBe('wolsok.de');
  });

  it('joins the last site with "und" in German and "and" in English, without a serial comma', () => {
    const sites = ['a.de', 'b.de', 'c.de'];

    expect(joinSites(sites, 'de')).toBe('a.de, b.de und c.de');
    expect(joinSites(sites, 'en')).toBe('a.de, b.de and c.de');
    expect(joinSites(['a.de', 'b.de'], 'en')).toBe('a.de and b.de');
  });

  it('gives nothing for no site', () => {
    expect(joinSites([], 'de')).toBe('');
  });
});
